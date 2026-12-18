import type { MermaidImage } from './mermaid-drawings';

/** The room left around a diagram in its picture, in CSS pixels, as its frame leaves it. */
const MARGIN = 16;
/** Pixels per CSS pixel in a picture, at the least: as sharp as a high-density screen shows it. */
const LEAST_SCALE = 2;
/** The longest side of a picture, in pixels, which every browser's canvas holds. */
const LONGEST_SIDE = 8192;

/**
 * A diagram as a PNG picture on the color it was drawn on, with a margin around it, at twice its
 * size or the screen's density where that is more, and never larger than a canvas holds.
 */
export async function mermaidPng(image: MermaidImage): Promise<Blob> {
	const picture = new Image();
	picture.src = image.url;
	await picture.decode();
	const width = image.width + 2 * MARGIN;
	const height = image.height + 2 * MARGIN;
	const scale = Math.min(
		Math.max(LEAST_SCALE, globalThis.devicePixelRatio),
		LONGEST_SIDE / Math.max(width, height),
	);
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(width * scale);
	canvas.height = Math.round(height * scale);
	const context = canvas.getContext('2d');
	if (context === null) throw new Error('The page has no canvas to draw the diagram on.');
	context.fillStyle = image.background;
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(
		picture,
		MARGIN * scale,
		MARGIN * scale,
		image.width * scale,
		image.height * scale,
	);
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob === null) reject(new Error('The diagram has no pixels.'));
			else resolve(blob);
		}, 'image/png');
	});
}
