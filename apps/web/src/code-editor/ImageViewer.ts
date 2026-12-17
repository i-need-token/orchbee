import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';

import { imagePng } from '../image-png';

/** A zoom factor, `1` being the natural size, or `'fit'`: scaled down to fit the viewer. */
export type ImageViewerScale = number | 'fit';

export interface ImageViewerViewState {
	readonly scale: ImageViewerScale;
	readonly scrollLeft: number;
	readonly scrollTop: number;
}

/** A shown image: its own size, and the scale it shows at. */
export interface ImageViewerImage {
	/** The factor it shows at, which a fitted image has too. */
	readonly factor: number;
	readonly height: number;
	readonly scale: ImageViewerScale;
	readonly width: number;
	/** Whether it can show larger. */
	readonly zoomsIn: boolean;
	/** Whether it can show smaller. */
	readonly zoomsOut: boolean;
}

/** A place in the window. */
interface ImagePoint {
	readonly x: number;
	readonly y: number;
}

/** Only the larger dimension: the other follows from the aspect ratio. */
interface ImageSize {
	readonly height?: number;
	readonly width?: number;
}

/** A fitted image's view state. */
const FITTED: ImageViewerViewState = { scale: 'fit', scrollLeft: 0, scrollTop: 0 };

/** Images scaled by more than this show their pixels rather than a smoothed blur. */
const PIXELATION_THRESHOLD = 3;
/** How much a pixel of the wheel zooms, and one of a pinch, which comes in far smaller steps. */
const WHEEL_ZOOM = 0.002;
const PINCH_ZOOM = 0.01;
/** The most one turn of the wheel zooms. */
const LARGEST_TURN = 1.25;
const MAXIMUM_SCALE = 20;
const MINIMUM_SCALE = 0.1;
const ZOOM_LEVELS: readonly number[] = [
	0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.5, 2, 3, 5, 7, 10, 15, 20,
];

function nextZoomLevel(scale: number): number {
	return ZOOM_LEVELS.find((level) => level > scale) ?? MAXIMUM_SCALE;
}

function previousZoomLevel(scale: number): number {
	return ZOOM_LEVELS.filter((level) => level < scale).at(-1) ?? scale;
}

function largerDimension(width: number, height: number): ImageSize {
	return width >= height ? { width } : { height };
}

function clamp(value: number, minimum: number, maximum: number): number {
	return Math.min(Math.max(value, minimum), maximum);
}

/**
 * An image viewer over two elements React renders: a scroll container and its image. It fits the image
 * by default and zooms through VS Code's fixed levels. Where the systems' own viewers do it, the pointer
 * zooms at its place: by the wheel, which on Apple systems scrolls unless Option is held, by a pinch,
 * and by a double-click, which switches between the whole image and its own size. A press moves an image
 * larger than the viewer. Copying while it has the keys copies the image. State shows through attributes
 * for the stylesheet: `data-zoomed`, `data-movable` and `data-moving` on the container, `data-fit` and
 * `data-pixelated` on the image.
 */
export class ImageViewer {
	/** While compact, the zoom and scroll to give back as it stops being; null while it is not. */
	private compacted: ImageViewerViewState | null = null;
	private readonly element: HTMLElement;
	private hasImage = false;
	private readonly image: HTMLImageElement;
	/** The image's size when it was last fitted, for an image without a natural size. */
	private lastFitSize: ImageSize | undefined;
	private readonly changeListeners = new Set<() => void>();
	private readonly listeners = new AbortController();
	/** The shown image's size as it decoded, which the element learns only once it has loaded too. */
	private naturalSize = { height: 0, width: 0 };
	/** Whether fitting enlarges it: an image without a width of its own, as an SVG with only a viewBox. */
	private enlarges = false;
	private readonly platform: KeyboardShortcutPlatform;
	private requestId = 0;
	private scale: ImageViewerScale = 'fit';

	public constructor(
		element: HTMLElement,
		image: HTMLImageElement,
		platform: KeyboardShortcutPlatform,
	) {
		this.element = element;
		this.image = image;
		this.platform = platform;
		this.applyScale('fit');
		this.listenForZoom();
		this.listenForMoves();
		this.listenForChanges();
	}

	/** Forgets a pending source, so it does not replace the shown image when it decodes. */
	public cancelPendingSource(): void {
		this.requestId += 1;
	}

	/** Copies the shown image as a PNG. */
	public copyImage(): void {
		if (!this.hasImage) return;
		// The write starts while the gesture that asked for it still counts, and a refused clipboard
		// leaves what it held.
		navigator.clipboard
			.write([new ClipboardItem({ 'image/png': imagePng(this.image) })])
			.catch(() => undefined);
	}

	public dispose(): void {
		this.cancelPendingSource();
		this.changeListeners.clear();
		this.listeners.abort();
	}

	/** The shown image, or `undefined` without one. */
	public getImage(): ImageViewerImage | undefined {
		if (!this.hasImage) return undefined;
		const factor = this.factor();
		return {
			...this.naturalSize,
			factor,
			scale: this.scale,
			zoomsIn: factor < MAXIMUM_SCALE,
			zoomsOut: previousZoomLevel(factor) < factor,
		};
	}

	/** The shown image's view state, or `undefined` without one; while compact, the one it gives back. */
	public getViewState(): ImageViewerViewState | undefined {
		if (!this.hasImage) return undefined;
		if (this.compacted !== null) return this.compacted;
		return {
			scale: this.scale,
			scrollLeft: this.element.scrollLeft,
			scrollTop: this.element.scrollTop,
		};
	}

	/**
	 * Shows the image at `source`, decoded before it replaces the shown one so switching does not
	 * flash, and restores `viewState` or fits it. Resolves whether it decoded and still shows; a
	 * newer source supersedes it.
	 */
	public async setSource(
		source: string,
		viewState: ImageViewerViewState | undefined,
	): Promise<boolean> {
		this.requestId += 1;
		const requestId = this.requestId;
		const loader = this.element.ownerDocument.createElement('img');
		loader.src = source;
		let decoded = true;
		try {
			await loader.decode();
		} catch {
			decoded = false;
		}
		if (requestId !== this.requestId) return false;

		this.image.src = source;
		this.hasImage = decoded;
		if (!decoded) {
			this.applyScale('fit');
			return false;
		}
		this.naturalSize = { height: loader.naturalHeight, width: loader.naturalWidth };
		this.enlarges = !this.hasIntrinsicWidth(loader);
		this.lastFitSize = undefined;
		this.applyScale('fit');
		if (this.compacted !== null) this.compacted = viewState ?? FITTED;
		else if (viewState !== undefined) this.restore(viewState);
		return true;
	}

	/**
	 * Fits the image while the viewer is compact, as while it shows small, and gives it back the zoom
	 * and scroll it had as it stops being compact.
	 */
	public setCompact(compact: boolean): void {
		if (compact === (this.compacted !== null)) return;
		if (compact) {
			this.compacted = this.getViewState() ?? FITTED;
			this.applyScale('fit');
			return;
		}
		const kept = this.compacted;
		this.compacted = null;
		if (kept !== null) this.restore(kept);
	}

	public setScale(scale: ImageViewerScale): void {
		this.applyScale(scale);
	}

	/** Tells `listener` whenever the shown image or its scale may have changed. */
	public subscribe(listener: () => void): () => void {
		this.changeListeners.add(listener);
		return () => {
			this.changeListeners.delete(listener);
		};
	}

	/** Shows the image at `viewState`, from fitted. */
	private restore({ scale, scrollLeft, scrollTop }: ImageViewerViewState): void {
		if (scale === 'fit') return;
		this.applyScale(scale);
		this.element.scrollTo(scrollLeft, scrollTop);
	}

	/** Whether the image is larger than the viewer that way, so that it moves there. */
	public movesAlong(axis: 'x' | 'y'): boolean {
		const { clientHeight, clientWidth, scrollHeight, scrollWidth } = this.element;
		if (this.scale === 'fit') return false;
		return axis === 'x' ? scrollWidth > clientWidth : scrollHeight > clientHeight;
	}

	public zoomIn(): void {
		if (this.hasImage) this.applyScale(nextZoomLevel(this.factor()));
	}

	public zoomOut(): void {
		if (this.hasImage) this.applyScale(previousZoomLevel(this.factor()));
	}

	private listenForZoom(): void {
		const { element } = this;
		const { signal } = this.listeners;
		element.addEventListener(
			'wheel',
			(event) => {
				// A pinch arrives as a wheel with Ctrl, which must never zoom the whole window.
				if (event.ctrlKey) event.preventDefault();
				if (!this.hasImage || !this.wheelZooms(event)) return;
				event.preventDefault();
				const turned = Math.exp(-event.deltaY * (event.ctrlKey ? PINCH_ZOOM : WHEEL_ZOOM));
				this.turn(clamp(turned, 1 / LARGEST_TURN, LARGEST_TURN), {
					x: event.clientX,
					y: event.clientY,
				});
			},
			{ passive: false, signal },
		);
		element.addEventListener(
			'dblclick',
			(event) => {
				if (event.button !== 0 || !this.hasImage) return;
				if (this.scale !== 'fit') this.applyScale('fit');
				else this.applyScale(this.closerFactor(), { x: event.clientX, y: event.clientY });
			},
			{ signal },
		);
	}

	private listenForMoves(): void {
		const { element } = this;
		const { signal } = this.listeners;
		/** Where the press started, and how far the image was scrolled then. */
		let held: (ImagePoint & { readonly left: number; readonly top: number }) | null = null;
		element.addEventListener(
			'pointerdown',
			(event) => {
				const { left, top } = element.getBoundingClientRect();
				// A press on a scrollbar is the scrollbar's.
				const inside =
					event.clientX - left < element.clientWidth && event.clientY - top < element.clientHeight;
				if (event.button !== 0 || !inside) return;
				if (!this.movesAlong('x') && !this.movesAlong('y')) return;
				held = {
					left: element.scrollLeft,
					top: element.scrollTop,
					x: event.clientX,
					y: event.clientY,
				};
				element.setPointerCapture(event.pointerId);
				element.toggleAttribute('data-moving', true);
			},
			{ signal },
		);
		element.addEventListener(
			'pointermove',
			(event) => {
				if (held === null) return;
				element.scrollTo(held.left + held.x - event.clientX, held.top + held.y - event.clientY);
			},
			{ signal },
		);
		element.addEventListener(
			'lostpointercapture',
			() => {
				held = null;
				element.toggleAttribute('data-moving', false);
			},
			{ signal },
		);
	}

	private listenForChanges(): void {
		const { element, image } = this;
		const { signal } = this.listeners;
		element.addEventListener(
			'copy',
			(event) => {
				if (!this.hasImage) return;
				event.preventDefault();
				this.copyImage();
			},
			{ signal },
		);
		// A fitted image's factor follows the viewer's size.
		image.addEventListener('load', () => this.changed(), { signal });
		const sizes = new ResizeObserver(() => this.changed());
		sizes.observe(element);
		signal.addEventListener('abort', () => sizes.disconnect());
	}

	/** Whether a turn of the wheel zooms, as each system's own viewers have it, rather than scrolls. */
	private wheelZooms(event: WheelEvent): boolean {
		if (event.deltaY === 0) return false;
		if (event.ctrlKey) return true;
		if (this.platform === 'apple') return event.altKey;
		return !event.shiftKey && Math.abs(event.deltaY) >= Math.abs(event.deltaX);
	}

	/** Zooms by a turn of the wheel, and out no further than the whole image. */
	private turn(by: number, at: ImagePoint): void {
		const factor = this.factor();
		const whole = this.wholeFactor();
		if (by > 1 || factor * by > whole) this.applyScale(factor * by, at);
		else if (factor > whole) this.applyScale('fit');
	}

	/**
	 * The factor a double-click shows a fitted image at: its own size, or for one that fits at that size
	 * already, as large as the viewer shows it whole.
	 */
	private closerFactor(): number {
		if (Math.abs(this.factor() - 1) > 0.01) return 1;
		const { clientHeight, clientWidth } = this.element;
		return Math.min(clientWidth / this.naturalSize.width, clientHeight / this.naturalSize.height);
	}

	/** The factor the image shows at. */
	private factor(): number {
		if (this.scale !== 'fit') return this.scale;
		const size = this.baseSize();
		const { clientHeight, clientWidth } = this.image;
		const factor = size?.width ? clientWidth / size.width : clientHeight / (size?.height ?? 0);
		// An image that is not laid out yet has no size.
		return Number.isFinite(factor) && factor > 0 ? factor : 1;
	}

	/** About the factor a fitted image shows at, also while it does not. */
	private wholeFactor(): number {
		const { clientHeight, clientWidth } = this.element;
		const { height, width } = this.naturalSize;
		const whole = Math.min(clientWidth / width, clientHeight / height);
		return this.enlarges ? whole : Math.min(whole, 1);
	}

	/** The middle of the viewer. */
	private center(): ImagePoint {
		const { left, top } = this.element.getBoundingClientRect();
		return { x: left + this.element.clientWidth / 2, y: top + this.element.clientHeight / 2 };
	}

	/** Fits the image, or zooms it to a factor while what it shows at `anchor` stays there. */
	private applyScale(next: ImageViewerScale, anchor: ImagePoint = this.center()): void {
		const { element, image } = this;
		if (next === 'fit') {
			this.scale = 'fit';
			image.toggleAttribute('data-fit', true);
			image.toggleAttribute('data-pixelated', false);
			image.style.removeProperty('width');
			image.style.removeProperty('height');
			// Dropping the overflow before scrolling avoids a costly synchronous scroll update.
			const wasZoomed = element.hasAttribute('data-zoomed');
			element.toggleAttribute('data-zoomed', false);
			if (wasZoomed) element.scrollTo(0, 0);
			this.changed();
			return;
		}
		if (!this.hasImage) return;

		// Read while still fitted: the size of an image without one is the fitted one, and a large image
		// may be smaller than the smallest factor then.
		const size = this.baseSize();
		const factor = clamp(next, Math.min(MINIMUM_SCALE, this.factor()), MAXIMUM_SCALE);
		const before = image.getBoundingClientRect();
		const x = before.width > 0 ? clamp((anchor.x - before.left) / before.width, 0, 1) : 0.5;
		const y = before.height > 0 ? clamp((anchor.y - before.top) / before.height, 0, 1) : 0.5;

		this.scale = factor;
		image.toggleAttribute('data-fit', false);
		image.toggleAttribute('data-pixelated', factor >= PIXELATION_THRESHOLD);
		image.style.width = size?.width ? `${size.width * factor}px` : '';
		image.style.height = size?.height ? `${size.height * factor}px` : '';
		element.toggleAttribute('data-zoomed', true);
		// Reading the image's place lays it out at its new size.
		const after = image.getBoundingClientRect();
		element.scrollBy(
			after.left + after.width * x - anchor.x,
			after.top + after.height * y - anchor.y,
		);
		this.changed();
	}

	/** Marks whether the image moves, and tells who follows it. */
	private changed(): void {
		this.element.toggleAttribute('data-movable', this.movesAlong('x') || this.movesAlong('y'));
		for (const listener of this.changeListeners) listener();
	}

	/** The image's size at a zoom of 1: natural sizes round, so only the larger dimension. */
	private baseSize(): ImageSize | undefined {
		const { image } = this;
		const { height, width } = this.naturalSize;
		if (this.scale === 'fit' && (image.clientWidth || image.clientHeight)) {
			this.lastFitSize = largerDimension(image.clientWidth, image.clientHeight);
		}
		return width || height ? largerDimension(width, height) : this.lastFitSize;
	}

	/** Whether the image keeps its natural width inside a container much wider than it. */
	private hasIntrinsicWidth(image: HTMLImageElement): boolean {
		const document = this.element.ownerDocument;
		const probe = document.createElement('div');
		probe.style.position = 'absolute';
		probe.style.visibility = 'hidden';
		probe.style.width = '100000px';
		probe.append(image);
		document.body.append(probe);
		const intrinsic = Math.abs(image.clientWidth - image.naturalWidth) <= 1;
		probe.remove();
		return intrinsic;
	}
}
