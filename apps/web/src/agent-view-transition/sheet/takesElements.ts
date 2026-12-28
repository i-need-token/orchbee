/** A drawing that takes HTML, too, into its textures. */
export interface ElementDrawing extends WebGL2RenderingContext {
	/** Puts an element that stands in the drawing's canvas into a texture, as painted last, that large. */
	readonly texElementSubImage2D: (
		target: number,
		level: number,
		left: number,
		top: number,
		element: Element,
		into: { readonly height: number; readonly width: number },
	) => void;
}

/**
 * Whether the browser draws HTML into this canvas: Chrome does from version 157 on, and the Desktop
 * window, whose Chromium is older, has it switched on. TypeScript's DOM types do not know it yet.
 */
export function takesElements(gl: WebGL2RenderingContext): gl is ElementDrawing {
	return 'texElementSubImage2D' in gl;
}
