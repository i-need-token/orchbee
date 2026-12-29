const TYPE = 'image/png';

function pictureBlob(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob === null) reject(new Error('The picture has no pixels.'));
			else resolve(blob);
		}, TYPE);
	});
}

/** Puts the picture on the clipboard. The write starts while the press that asked for it counts. */
export async function copyPicture(canvas: HTMLCanvasElement): Promise<void> {
	await navigator.clipboard.write([new ClipboardItem({ [TYPE]: pictureBlob(canvas) })]);
}

/** Hands the picture to the window's own download, which asks where it goes. */
export async function savePicture(canvas: HTMLCanvasElement, name: string): Promise<void> {
	const address = URL.createObjectURL(await pictureBlob(canvas));
	const link = document.createElement('a');
	link.href = address;
	link.download = name;
	link.click();
	// The download has read the address once the event loop comes round.
	setTimeout(() => URL.revokeObjectURL(address), 0);
}
