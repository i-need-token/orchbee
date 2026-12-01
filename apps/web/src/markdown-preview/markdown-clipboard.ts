/** Copies the selected part of the page as both the text it reads as and what it shows as. */
export function copySelection(): void {
	const selection = getSelection();
	if (selection === null || selection.isCollapsed) return;
	const holder = document.createElement('div');
	for (let index = 0; index < selection.rangeCount; index += 1) {
		holder.append(selection.getRangeAt(index).cloneContents());
	}
	const item = new ClipboardItem({
		'text/html': new Blob([holder.innerHTML], { type: 'text/html' }),
		'text/plain': new Blob([selection.toString()], { type: 'text/plain' }),
	});
	// A refused clipboard leaves the selection to copy another way.
	navigator.clipboard.write([item]).catch(() => undefined);
}

/** An image's pixels as the PNG the clipboard takes. */
function imagePng(image: HTMLImageElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		const canvas = document.createElement('canvas');
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		canvas.getContext('2d')?.drawImage(image, 0, 0);
		canvas.toBlob((blob) => {
			if (blob === null) reject(new Error('An image of the preview has no pixels.'));
			else resolve(blob);
		}, 'image/png');
	});
}

/** An image on the web as the element that shows it, and as its address. */
function imageOnWeb({ alt, src }: HTMLImageElement): ClipboardItem {
	// An element of a document that loads nothing.
	const copied = document.implementation.createHTMLDocument('').createElement('img');
	copied.src = src;
	copied.alt = alt;
	return new ClipboardItem({
		'text/html': new Blob([copied.outerHTML], { type: 'text/html' }),
		'text/plain': new Blob([src], { type: 'text/plain' }),
	});
}

/** Copies an image the preview shows, without its pixels where the page may not read them. */
export function copyImage(image: HTMLImageElement): void {
	const { clipboard } = navigator;
	const onWeb = image.src.startsWith('https:');
	clipboard
		.write([new ClipboardItem({ 'image/png': imagePng(image) })])
		.catch(() => (onWeb ? clipboard.write([imageOnWeb(image)]) : undefined))
		.catch(() => undefined);
}
