/** A color as shares of red, green and blue from 0 to 1. */
export type SheetColor = readonly [red: number, green: number, blue: number];

/** What a sheet is drawn over, and what it is made of. */
export interface SheetScene {
	/** The size of the drawing in device pixels, and how many of them make a CSS pixel. */
	readonly deviceHeight: number;
	readonly deviceWidth: number;
	readonly pixelRatio: number;
	/** The color of the page on the sheet, which its back shows too. */
	readonly ground: SheetColor;
}
