/** A color as shares of red, green and blue from 0 to 1. */
export type DustColor = readonly [red: number, green: number, blue: number];

/** A rectangle in CSS pixels from the drawing's upper left. */
export interface DustBox {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

/** What a change is drawn over. */
export interface DustScene {
	/** The window's theme color, which the front and the dust glow in. */
	readonly accent: DustColor;
	/** The size of the drawing in device pixels, and how many of them make a CSS pixel. */
	readonly deviceHeight: number;
	readonly deviceWidth: number;
	readonly pixelRatio: number;
	/** Where the front sets out, which may lie outside the drawing. */
	readonly origin: { readonly left: number; readonly top: number };
	/** Whether the conversation comes in the terminal's place, or the terminal in the conversation's. */
	readonly to: 'conversation' | 'terminal';
}
