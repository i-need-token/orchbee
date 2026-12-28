import type { SheetColor } from '../sheet/sheet-types';

/** The color of the ground an element stands on: its own background over all those behind it. */
export function groundOf(element: Element): SheetColor {
	const canvas = element.ownerDocument.createElement('canvas');
	// Kept off the graphics card, which would take a frame's time to answer.
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (context === null) return [0, 0, 0];
	const grounds: string[] = [];
	for (let at: Element | null = element; at !== null; at = at.parentElement) {
		grounds.unshift(getComputedStyle(at).backgroundColor);
	}
	for (const ground of grounds) {
		context.fillStyle = ground;
		context.fillRect(0, 0, 1, 1);
	}
	const [red = 0, green = 0, blue = 0] = context.getImageData(0, 0, 1, 1).data;
	return [red / 255, green / 255, blue / 255];
}
