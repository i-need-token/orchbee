import { DrawingProgram } from './DrawingProgram';
import { isDark } from './isDark';
import {
	COVER_VERTEX,
	SHADOW_FRAGMENT,
	SHEET_FRAGMENT,
	SHEET_VERTEX,
	SOFTEN_FRAGMENT,
} from './sheet-shaders';
import type { SheetScene } from './sheet-types';
import { takesElements, type ElementDrawing } from './takesElements';

/** The units the textures stay bound to. */
const POINTS_UNIT = 0;
const PICTURE_UNIT = 1;
const SHADOW_UNIT = 2;
/** How many pieces the mesh has between two points of the sheet. */
const FINENESS = 3;
/** Above so many device pixels to a CSS pixel, edges need no further smoothing, which costs memory. */
const SMOOTHED_BELOW = 1.5;
/** How far off the viewer is, in heights of the sheet or that part of its width. */
const EYE = 1.9;
const EYE_WIDTH = 0.7;
/** Where the light comes from: the upper left, before the sheet. */
const LIGHT = [-0.34, -0.5, 0.8] as const;
/** How far the shadow falls for each pixel the sheet is off, and how far off it is when it hangs. */
const THROWN = [0.42, 0.55, 8] as const;
/** How large one pixel of the shadow is, which is soft anyway, and how far it is softened in them. */
const SHADOW_GRAIN = 6;
const SHADOW_REACH = 7;
/** How dark it is on a light ground, and on a dark one, where less of it would be lost. */
const SHADOW_STRENGTH = 0.3;
const SHADOW_STRENGTH_NIGHT = 0.6;

/** A small drawing of the shadow, which the next step takes up. */
interface Shadow {
	readonly buffer: WebGLFramebuffer;
	readonly height: number;
	readonly texture: WebGLTexture;
	readonly width: number;
}

/**
 * Draws a sheet of cloth that has a page's picture on it, with its folds and the shadow it throws, on
 * a canvas that shows everything behind. It holds the graphics memory of one picture and one drawing
 * until it is disposed.
 */
export class SheetPainter {
	/** What is drawn on; the page whose picture the sheet has stands in it. */
	readonly canvas: HTMLCanvasElement;
	readonly #gl: ElementDrawing;
	readonly #picture: WebGLTexture;
	readonly #points: WebGLTexture;
	readonly #shadow: DrawingProgram;
	#shadows: readonly [Shadow, Shadow] | null = null;
	#shadowStrength = 0;
	readonly #sheet: DrawingProgram;
	readonly #soften: DrawingProgram;

	private constructor(canvas: HTMLCanvasElement, gl: ElementDrawing) {
		this.canvas = canvas;
		this.#gl = gl;
		this.#sheet = new DrawingProgram(gl, SHEET_VERTEX, SHEET_FRAGMENT);
		this.#shadow = new DrawingProgram(gl, SHEET_VERTEX, SHADOW_FRAGMENT);
		this.#soften = new DrawingProgram(gl, COVER_VERTEX, SOFTEN_FRAGMENT);
		this.#picture = gl.createTexture();
		this.#points = gl.createTexture();
	}

	/**
	 * A painter whose programs are compiling, for `setScene` to go on with. Null where the browser
	 * draws no HTML, or only slowly, without a graphics card.
	 */
	static begin(document: Document, pixelRatio: number): SheetPainter | null {
		const canvas = document.createElement('canvas');
		// Has the browser lay out and paint what stands in the canvas, for its picture.
		canvas.setAttribute('content', 'drawable');
		const gl = canvas.getContext('webgl2', {
			antialias: pixelRatio < SMOOTHED_BELOW,
			failIfMajorPerformanceCaveat: true,
		});
		return gl === null || !takesElements(gl) ? null : new SheetPainter(canvas, gl);
	}

	/** Whether the programs have compiled, which `setScene` would wait for. */
	get settled(): boolean {
		return this.#sheet.settled && this.#shadow.settled && this.#soften.settled;
	}

	/** Makes the canvas ready for one sheet that covers it; false where the computer cannot draw it. */
	setScene({ deviceHeight, deviceWidth, ground, pixelRatio }: SheetScene): boolean {
		if (!this.#sheet.linked || !this.#shadow.linked || !this.#soften.linked) return false;
		const gl = this.#gl;
		this.canvas.width = deviceWidth;
		this.canvas.height = deviceHeight;
		const width = deviceWidth / pixelRatio;
		const height = deviceHeight / pixelRatio;
		const bright = Math.hypot(...LIGHT);
		const night = isDark(ground);
		for (const program of [this.#sheet, this.#shadow]) {
			program.use();
			program.setWhole('points', POINTS_UNIT);
			program.setWhole('onWall', program === this.#shadow ? 1 : 0);
			program.set('size', width, height);
			program.set('eye', EYE * Math.max(height, width * EYE_WIDTH));
			program.set('thrown', ...THROWN);
		}
		this.#sheet.use();
		this.#sheet.setWhole('picture', PICTURE_UNIT);
		this.#sheet.set('ground', ...ground);
		this.#sheet.set('light', ...LIGHT.map((way) => way / bright));
		this.#sheet.set('night', night ? 1 : 0);
		this.#soften.use();
		this.#soften.setWhole('shadow', SHADOW_UNIT);
		this.#shadowStrength = night ? SHADOW_STRENGTH_NIGHT : SHADOW_STRENGTH;
		const small = [width, height].map((side) => Math.max(1, Math.round(side / SHADOW_GRAIN)));
		this.#shadows = [this.#shadowOf(small), this.#shadowOf(small)];
		gl.activeTexture(gl.TEXTURE0 + POINTS_UNIT);
		gl.bindTexture(gl.TEXTURE_2D, this.#points);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.activeTexture(gl.TEXTURE0 + PICTURE_UNIT);
		gl.bindTexture(gl.TEXTURE_2D, this.#picture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.clearColor(0, 0, 0, 0);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.depthFunc(gl.LEQUAL);
		return true;
	}

	/** Puts a page that stands in the canvas on the sheet, as the browser has just painted it. */
	takePicture(page: Element): void {
		const gl = this.#gl;
		const { height, width } = this.canvas;
		gl.activeTexture(gl.TEXTURE0 + PICTURE_UNIT);
		gl.bindTexture(gl.TEXTURE_2D, this.#picture);
		const kind = [gl.RGBA, gl.UNSIGNED_BYTE] as const;
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, ...kind, null);
		gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, page, { height, width });
		gl.generateMipmap(gl.TEXTURE_2D);
	}

	/** Draws the sheet with its points where `points` says, `columns` of them in each of its rows. */
	draw(points: Float32Array, columns: number, rows: number): void {
		if (this.#shadows === null) return;
		const gl = this.#gl;
		const mesh = [(columns - 1) * FINENESS, (rows - 1) * FINENESS] as const;
		const corners = mesh[0] * mesh[1] * 6;
		gl.activeTexture(gl.TEXTURE0 + POINTS_UNIT);
		gl.bindTexture(gl.TEXTURE_2D, this.#points);
		const kind = [gl.RGB, gl.FLOAT] as const;
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB32F, columns, rows, 0, ...kind, points);
		for (const program of [this.#sheet, this.#shadow]) {
			program.use();
			program.setWhole('grid', columns, rows);
			program.setWhole('mesh', ...mesh);
		}
		gl.disable(gl.BLEND);
		gl.disable(gl.DEPTH_TEST);
		// The shadow, softened across and then down, and laid over what is behind.
		const [fallen, softened] = this.#shadows;
		this.#drawOn(fallen);
		gl.drawArrays(gl.TRIANGLES, 0, corners);
		this.#soften.use();
		this.#soften.setWhole('reach', SHADOW_REACH);
		this.#soften.set('strength', 1);
		this.#softenOnto(softened, fallen, 1 / fallen.width, 0);
		this.#softenOnto(fallen, softened, 0, 1 / fallen.height);
		this.#soften.setWhole('reach', 0);
		this.#soften.set('strength', this.#shadowStrength);
		this.#softenOnto(null, fallen, 0, 0);
		gl.enable(gl.BLEND);
		gl.enable(gl.DEPTH_TEST);
		this.#sheet.use();
		gl.drawArrays(gl.TRIANGLES, 0, corners);
	}

	dispose(): void {
		this.canvas.remove();
		// Given back at once, while the context still answers, rather than when it is collected.
		for (const { buffer, texture } of this.#shadows ?? []) {
			this.#gl.deleteFramebuffer(buffer);
			this.#gl.deleteTexture(texture);
		}
		this.#gl.deleteTexture(this.#picture);
		this.#gl.deleteTexture(this.#points);
		this.canvas.width = 1;
		this.canvas.height = 1;
		this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
	}

	/** Draws from now on what comes next: on a shadow, or on the canvas itself. */
	#drawOn(target: Shadow | null): void {
		const gl = this.#gl;
		const { height, width } = target ?? this.canvas;
		gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null);
		gl.viewport(0, 0, width, height);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
	}

	#shadowOf([width = 1, height = 1]: readonly number[]): Shadow {
		const gl = this.#gl;
		const texture = gl.createTexture();
		const buffer = gl.createFramebuffer();
		const kind = [gl.RGBA, gl.UNSIGNED_BYTE] as const;
		gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, ...kind, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		return { buffer, height, texture, width };
	}

	#softenOnto(target: Shadow | null, shadow: Shadow, across: number, down: number): void {
		const gl = this.#gl;
		this.#drawOn(target);
		gl.activeTexture(gl.TEXTURE0 + SHADOW_UNIT);
		gl.bindTexture(gl.TEXTURE_2D, shadow.texture);
		this.#soften.set('way', across, down);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	}
}
