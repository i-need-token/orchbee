import type { DustColor } from '../dust/dust-types';

/** What shows of CSS colors laid over one another, the last on top. */
export function shownShares(document: Document, colors: readonly string[]): DustColor {
	const canvas = document.createElement('canvas');
	// Kept off the graphics card, which would take a frame's time to answer.
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (context === null) return [0, 0, 0];
	for (const color of colors) {
		context.fillStyle = color;
		context.fillRect(0, 0, 1, 1);
	}
	const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
	return [red / 255, green / 255, blue / 255];
}

/** The color of the ground an element stands on: its own background over all those behind it. */
export function groundOf(element: Element): DustColor {
	const grounds: string[] = [];
	for (let at: Element | null = element; at !== null; at = at.parentElement) {
		grounds.unshift(getComputedStyle(at).backgroundColor);
	}
	return shownShares(element.ownerDocument, grounds);
}
