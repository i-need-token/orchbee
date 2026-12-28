import { DustProgram } from './DustProgram';
import { dustTimes } from './dustTimes';
import { DUST_FRAGMENT, DUST_VERTEX, FIELD_FRAGMENT, FIELD_VERTEX } from './dust-shaders';
import type { DustBox, DustColor, DustScene } from './dust-types';
import { isDark } from './isDark';

/** The most lines of text the pieces land on; a window full of text has fewer. */
const LINES = 512;
/** The most pieces the terminal's picture breaks into, however large it is. */
const PIECES = 260_000;
/** One in so many pieces glows. */
const GLOWING = 10;

/**
 * Draws one change on a canvas of its own: the terminal's picture breaking into pieces that become the
 * conversation's lines, or the other way round, at whatever moment it is asked for. It holds the
 * graphics memory of one picture and one drawing until it is disposed.
 */
export class DustPainter {
	readonly canvas: HTMLCanvasElement;
	#count = 0;
	readonly #dust: DustProgram;
	readonly #field: DustProgram;
	readonly #gl: WebGL2RenderingContext;
	readonly #lines: WebGLTexture;
	readonly #picture: WebGLTexture;

	private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
		this.canvas = canvas;
		this.#gl = gl;
		this.#field = new DustProgram(gl, FIELD_VERTEX, FIELD_FRAGMENT);
		this.#dust = new DustProgram(gl, DUST_VERTEX, DUST_FRAGMENT);
		this.#picture = gl.createTexture();
		this.#lines = gl.createTexture();
	}

	/**
	 * A painter whose programs are compiling, for `setScene` to go on with. Null where the computer
	 * draws no such thing, or only slowly, without its graphics card.
	 */
	static begin(document: Document): DustPainter | null {
		const canvas = document.createElement('canvas');
		const gl = canvas.getContext('webgl2', {
			antialias: false,
			depth: false,
			failIfMajorPerformanceCaveat: true,
		});
		return gl === null ? null : new DustPainter(canvas, gl);
	}

	/** Whether the programs have compiled, which `setScene` would wait for. */
	get settled(): boolean {
		return this.#field.settled && this.#dust.settled;
	}

	/** Makes the canvas ready for one change; false where the computer cannot draw it. */
	setScene({ accent, deviceHeight, deviceWidth, origin, pixelRatio, to }: DustScene): boolean {
		if (!this.#field.linked || !this.#dust.linked) return false;
		const gl = this.#gl;
		this.canvas.width = deviceWidth;
		this.canvas.height = deviceHeight;
		const width = deviceWidth / pixelRatio;
		const height = deviceHeight / pixelRatio;
		const { flight, reach, sweep } = dustTimes(width, height, origin);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
		for (const program of [this.#field, this.#dust]) {
			program.use();
			program.readPairs('corner');
			program.setWhole('picture', 0);
			program.set('size', width, height);
			program.set('frame', 0, 0, width, height);
			program.set('cell', 8, 16);
			program.set('origin', origin.left, origin.top);
			program.set('accent', ...accent);
			program.set('spark', ...sparkOf(accent));
			program.set('reach', reach);
			program.set('sweep', sweep);
			program.set('flight', flight);
			program.set('back', to === 'terminal' ? 1 : 0);
		}
		this.#dust.setWhole('lines', 1);
		gl.viewport(0, 0, deviceWidth, deviceHeight);
		gl.clearColor(0, 0, 0, 0);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.#picture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return true;
	}

	/** The grounds the two views have, the terminal's and the conversation's. */
	setGrounds(paper: DustColor, sheet: DustColor): void {
		for (const program of [this.#field, this.#dust]) {
			program.use();
			program.set('paper', ...paper);
			program.set('sheet', ...sheet);
			program.set('nights', isDark(paper) ? 1 : 0, isDark(sheet) ? 1 : 0);
		}
	}

	/** Takes the terminal's picture, which stands at `frame`, while its canvas holds it. */
	setPicture(
		source: HTMLCanvasElement,
		frame: DustBox,
		cell: Pick<DustBox, 'height' | 'width'>,
	): void {
		const gl = this.#gl;
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_2D, this.#picture);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
		gl.generateMipmap(gl.TEXTURE_2D);
		// A letter breaks into as many pieces as stay small, fewer where the terminal is very large.
		const grain = Math.max(2, Math.sqrt((frame.width * frame.height) / PIECES));
		const width = cell.width / Math.max(1, Math.round(cell.width / grain));
		const height = cell.height / Math.max(1, Math.round(cell.height / grain));
		const across = Math.max(1, Math.floor(frame.width / width));
		this.#count = across * Math.floor(frame.height / height);
		const scale = source.width / Math.max(1, frame.width);
		for (const program of [this.#field, this.#dust]) {
			program.use();
			program.set('frame', frame.left, frame.top, frame.width, frame.height);
			program.set('cell', cell.width, cell.height);
		}
		this.#dust.set('piece', width, height);
		this.#dust.set('blur', Math.max(0, Math.log2(Math.max(width, height) * scale)));
		this.#dust.setWhole('across', across);
	}

	/** The conversation's lines of text, in the order they are read. */
	setLines(lines: readonly DustBox[]): void {
		const gl = this.#gl;
		const count = Math.min(lines.length, LINES);
		// Each line's box, and below it how far the text runs up to its end.
		const texels = new Float32Array(count * 8);
		let length = 0;
		for (const [index, { height, left, top, width }] of lines.slice(0, count).entries()) {
			length += width;
			texels.set([left, top, width, height], index * 4);
			texels.set([length], (count + index) * 4);
		}
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, this.#lines);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, count, 2, 0, gl.RGBA, gl.FLOAT, texels);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		this.#dust.use();
		this.#dust.set('lineLength', length);
		this.#dust.setWhole('lineCount', count);
	}

	/** Draws the change as it stands `now` milliseconds after the front set out. */
	draw(now: number): void {
		const gl = this.#gl;
		gl.clear(gl.COLOR_BUFFER_BIT);
		this.#field.use();
		this.#field.set('now', now);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		this.#dust.use();
		this.#dust.set('now', now);
		for (const stride of [GLOWING, 1]) {
			this.#dust.set('halo', stride === 1 ? 0 : 1);
			this.#dust.setWhole('stride', stride);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.floor(this.#count / stride));
		}
	}

	dispose(): void {
		this.canvas.remove();
		// Given back at once, while the context still answers, rather than when it is collected.
		this.#gl.deleteTexture(this.#picture);
		this.#gl.deleteTexture(this.#lines);
		this.canvas.width = 1;
		this.canvas.height = 1;
		this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
	}
}

/** The theme color at its most vivid, which the brightest of the dust shows. */
function sparkOf([red, green, blue]: DustColor): DustColor {
	const strongest = Math.max(red, green, blue, 0.2);
	const vivid = (share: number): number => Math.min(1, (share * 0.78) / strongest + 0.06);
	return [vivid(red), vivid(green), vivid(blue)];
}
