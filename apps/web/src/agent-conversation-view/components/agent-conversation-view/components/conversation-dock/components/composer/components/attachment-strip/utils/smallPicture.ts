/** The short side of the small picture, in pixels, which stays sharp on a dense screen. */
const SHORT_SIDE = 96;

/**
 * An image drawn small, in its own proportions, as a `data:` URL, since the page's policy shows an
 * image from no `blob:` address; null for one the browser cannot draw.
 */
export async function smallPicture(file: File): Promise<string | null> {
	const image = await createImageBitmap(file);
	try {
		const scale = Math.min(1, SHORT_SIDE / Math.min(image.width, image.height));
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(image.width * scale));
		canvas.height = Math.max(1, Math.round(image.height * scale));
		const context = canvas.getContext('2d');
		if (context === null) return null;
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		return canvas.toDataURL('image/png');
	} finally {
		image.close();
	}
}
