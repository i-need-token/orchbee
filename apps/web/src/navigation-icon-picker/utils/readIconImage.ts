/** The side of a kept picture in pixels: the chooser's large picture on a dense screen. */
const SIDE = 128;

function dataAddress(file: Blob): Promise<string | null> {
	return new Promise((resolve) => {
		const reader = new FileReader();
		reader.addEventListener('load', () => {
			resolve(typeof reader.result === 'string' ? reader.result : null);
		});
		reader.addEventListener('error', () => {
			resolve(null);
		});
		reader.readAsDataURL(file);
	});
}

/**
 * Reads a file a person chose as an icon's picture: drawn whole into a square of at most 128 px
 * with nothing around it, and kept as the address of its data, so an icon carries no more than a
 * small picture however large the file was. A drawing made of lines, as an SVG file is, is drawn at
 * the full size; a picture of pixels never larger than it is. Null where the file is no picture the
 * browser can draw.
 */
export async function readIconImage(file: Blob): Promise<string | null> {
	const source = await dataAddress(file);
	if (source === null) return null;
	const image = new Image();
	image.src = source;
	try {
		await image.decode();
	} catch {
		return null;
	}
	const lines = file.type === 'image/svg+xml';
	// A drawing without a size of its own is taken as square.
	const width = image.naturalWidth > 0 ? image.naturalWidth : SIDE;
	const height = image.naturalHeight > 0 ? image.naturalHeight : SIDE;
	const side = lines ? SIDE : Math.min(SIDE, Math.max(width, height));
	const scale = side / Math.max(width, height);
	const canvas = document.createElement('canvas');
	canvas.width = side;
	canvas.height = side;
	const context = canvas.getContext('2d');
	if (context === null) return null;
	context.drawImage(
		image,
		(side - width * scale) / 2,
		(side - height * scale) / 2,
		width * scale,
		height * scale,
	);
	try {
		return canvas.toDataURL('image/webp', 0.9);
	} catch {
		return null;
	}
}
