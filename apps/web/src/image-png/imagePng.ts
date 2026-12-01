/** An image's shown frame as the PNG the clipboard takes, at its own size where it has one. */
export function imagePng(image: HTMLImageElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		const canvas = document.createElement('canvas');
		canvas.width = image.naturalWidth || image.clientWidth;
		canvas.height = image.naturalHeight || image.clientHeight;
		canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
		canvas.toBlob((blob) => {
			if (blob === null) reject(new Error('The image has no pixels.'));
			else resolve(blob);
		}, 'image/png');
	});
}
