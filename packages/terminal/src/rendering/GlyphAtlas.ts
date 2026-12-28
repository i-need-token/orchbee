const INITIAL_WIDTH = 2_048;
const INITIAL_HEIGHT = 512;
const BAND_HEIGHT = 256;
/** An atlas this large starts over when it is full instead of growing further. */
const PIXEL_BOUND = 4 * 1_024 * 1_024;
/** The limit every WebGPU device grants without being asked for more. */
const DEFAULT_MAXIMUM_DIMENSION = 8_192;

/** One raster: its place in the atlas and from its cell's corner, all in whole device pixels. */
export interface GlyphAtlasEntry {
	readonly x: number;
	readonly y: number;
	readonly w: number;
	readonly h: number;
	readonly offsetX: number;
	readonly offsetY: number;
	readonly colored: boolean;
}

/** One reserved raster: its place in the atlas, and the row of the canvas it is drawn from. */
export interface GlyphAtlasSlot {
	readonly x: number;
	readonly y: number;
	readonly canvasY: number;
}

interface AtlasRectangle {
	readonly minX: number;
	readonly minY: number;
	readonly maxX: number;
	readonly maxY: number;
}

/**
 * The glyphs of one terminal, packed in shelves from the top of one texture.
 *
 * The page holds no copy of the texture. Glyphs are drawn on a canvas a few lines high that stands
 * over the open shelf, and its new part goes to the texture before the canvas moves on. A full atlas
 * is emptied and takes the visible frame again, so its size follows what is on screen rather than
 * everything that has been there.
 */
export class GlyphAtlas {
	/** Draws the rasters of reserved slots. Moving the canvas may reset its text settings. */
	readonly context: CanvasRenderingContext2D;
	readonly #canvas: HTMLCanvasElement;
	readonly #configureContext: (context: CanvasRenderingContext2D) => void;
	readonly #entries = new Map<string, GlyphAtlasEntry>();
	#canvasTop = 0;
	#device: GPUDevice | null = null;
	#generation = 0;
	#height = INITIAL_HEIGHT;
	#pending: AtlasRectangle | null = null;
	#pixelBound = PIXEL_BOUND;
	#shelfHeight = 0;
	#shelfTop = 0;
	#shelfX = 0;
	#texture: GPUTexture | null = null;
	#uploadedBytes = 0;
	#usedPixels = 0;
	#width = INITIAL_WIDTH;

	constructor(document: Document, configureContext: (context: CanvasRenderingContext2D) => void) {
		this.#canvas = document.createElement('canvas');
		this.#canvas.width = 0;
		this.#canvas.height = 0;
		const context = this.#canvas.getContext('2d');
		if (!context) throw new Error('Failed to create atlas canvas context');
		this.context = context;
		this.#configureContext = configureContext;
	}

	/** Changes whenever texture coordinates that were handed out stop being right. */
	get generation(): number {
		return this.#generation;
	}

	get height(): number {
		return this.#height;
	}

	/** The share of the texture its rasters cover. */
	get pressure(): number {
		return this.#usedPixels / (this.#width * this.#height);
	}

	get size(): number {
		return this.#entries.size;
	}

	get texture(): GPUTexture | null {
		return this.#texture;
	}

	get width(): number {
		return this.#width;
	}

	/** Create the texture on a device, empty. */
	attach(device: GPUDevice): void {
		this.release();
		this.#device = device;
		this.reset();
	}

	/** Give up the texture and the canvas. Every glyph has to be drawn again on the next device. */
	release(): void {
		this.#device = null;
		this.reset();
		this.#canvas.width = 0;
		this.#canvas.height = 0;
	}

	/** Forget every glyph and go back to the smallest texture. */
	reset(): void {
		this.#entries.clear();
		this.#usedPixels = 0;
		this.#shelfHeight = 0;
		this.#shelfTop = 0;
		this.#shelfX = 0;
		this.#pending = null;
		this.#canvasTop = 0;
		this.context.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
		this.#replaceTexture(Math.min(INITIAL_WIDTH, this.#maximumDimension()), INITIAL_HEIGHT);
	}

	/**
	 * Start over with a frame that did not fit. Only such a frame may exceed the bound, and the atlas
	 * then keeps room for twice what it needed, so the next few words do not empty it again.
	 */
	restart(drawFrame: () => void): void {
		this.reset();
		this.#pixelBound = Number.POSITIVE_INFINITY;
		drawFrame();
		this.#pixelBound = Math.max(
			PIXEL_BOUND,
			this.#width * (this.#shelfTop + this.#shelfHeight) * 2,
		);
	}

	get(key: string): GlyphAtlasEntry | undefined {
		return this.#entries.get(key);
	}

	set(key: string, entry: GlyphAtlasEntry): void {
		this.#entries.set(key, entry);
		this.#usedPixels += entry.w * entry.h;
	}

	/** Reserve room for one raster, or return null when the atlas is full. */
	reserve(width: number, height: number, padding: number): GlyphAtlasSlot | null {
		const paddedWidth = width + padding;
		const paddedHeight = height + padding;
		const canvasBottom = this.#canvasTop + this.#canvas.height;
		// A shelf never continues on a canvas that was cleared: what lies left of the next raster would
		// go to the texture as empty.
		if (
			this.#shelfX > 0 &&
			(this.#shelfX + paddedWidth > this.#width || this.#shelfTop + paddedHeight > canvasBottom)
		) {
			this.#shelfTop += this.#shelfHeight;
			this.#shelfHeight = 0;
			this.#shelfX = 0;
		}
		const bottom = this.#shelfTop + paddedHeight;
		if ((paddedWidth > this.#width || bottom > this.#height) && !this.#grow(paddedWidth, bottom)) {
			return null;
		}
		if (this.#canvas.width !== this.#width || bottom > canvasBottom) this.#moveCanvas(paddedHeight);

		const slot = {
			x: this.#shelfX,
			y: this.#shelfTop,
			canvasY: this.#shelfTop - this.#canvasTop,
		};
		this.#shelfX += paddedWidth;
		this.#shelfHeight = Math.max(this.#shelfHeight, paddedHeight);
		const pending = this.#pending;
		this.#pending = {
			minX: Math.min(pending?.minX ?? slot.x, slot.x),
			minY: Math.min(pending?.minY ?? slot.y, slot.y),
			maxX: Math.max(pending?.maxX ?? 0, slot.x + paddedWidth),
			maxY: Math.max(pending?.maxY ?? 0, slot.y + paddedHeight),
		};
		return slot;
	}

	/** Send what was drawn since the last time to the texture. */
	flush(): void {
		const pending = this.#pending;
		if (pending === null || this.#device === null || this.#texture === null) return;
		const width = pending.maxX - pending.minX;
		const height = pending.maxY - pending.minY;
		this.#device.queue.copyExternalImageToTexture(
			{
				source: this.#canvas,
				origin: { x: pending.minX, y: pending.minY - this.#canvasTop },
			},
			{ texture: this.#texture, origin: { x: pending.minX, y: pending.minY } },
			{ width, height },
		);
		this.#uploadedBytes += width * height * 4;
		this.#pending = null;
	}

	/** The bytes sent to the texture since this was last asked. */
	takeUploadedBytes(): number {
		const bytes = this.#uploadedBytes;
		this.#uploadedBytes = 0;
		return bytes;
	}

	#moveCanvas(paddedHeight: number): void {
		this.flush();
		if (this.#canvas.width !== this.#width || this.#canvas.height < paddedHeight) {
			this.#canvas.width = this.#width;
			this.#canvas.height = Math.max(BAND_HEIGHT, paddedHeight);
			this.#configureContext(this.context);
		} else {
			this.context.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
		}
		this.#canvasTop = this.#shelfTop;
	}

	#grow(requiredWidth: number, requiredHeight: number): boolean {
		const maximum = this.#maximumDimension();
		if (requiredWidth > maximum || requiredHeight > maximum) return false;
		if (this.#width * this.#height >= this.#pixelBound) return false;
		let width = this.#width;
		let height = this.#height;
		while (width < requiredWidth) width = Math.min(width * 2, maximum);
		while (height < requiredHeight) height = Math.min(height * 2, maximum);
		this.flush();
		this.#replaceTexture(width, height, true);
		return true;
	}

	#maximumDimension(): number {
		return this.#device?.limits.maxTextureDimension2D ?? DEFAULT_MAXIMUM_DIMENSION;
	}

	#replaceTexture(width: number, height: number, keepContents = false): void {
		const device = this.#device;
		const previous = this.#texture;
		const previousSize = [this.#width, this.#height];
		this.#generation += 1;
		this.#width = width;
		this.#height = height;
		this.#texture =
			device?.createTexture({
				size: [width, height],
				format: 'rgba8unorm',
				usage:
					GPUTextureUsage.TEXTURE_BINDING |
					GPUTextureUsage.COPY_SRC |
					GPUTextureUsage.COPY_DST |
					GPUTextureUsage.RENDER_ATTACHMENT,
			}) ?? null;
		if (keepContents && device !== null && previous !== null && this.#texture !== null) {
			const encoder = device.createCommandEncoder();
			encoder.copyTextureToTexture({ texture: previous }, { texture: this.#texture }, previousSize);
			device.queue.submit([encoder.finish()]);
		}
		previous?.destroy();
	}
}
