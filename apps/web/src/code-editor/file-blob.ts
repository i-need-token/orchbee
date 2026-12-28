/** A file's bytes as a blob of its media type, without a copy where they sit in a plain `ArrayBuffer`. */
export function fileBlob(bytes: Uint8Array, type: string): Blob {
	const part =
		bytes.buffer instanceof ArrayBuffer
			? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
			: bytes.slice();
	return new Blob([part], { type });
}

/**
 * A blob as a `data:` address, for a text that carries it along, as a copied part of a document does.
 * A page shows a picture from a `blob:` address instead, which it gives back: the browser keeps the
 * whole of a `data:` one in memory long after its picture shows no more.
 */
export function blobDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.addEventListener('load', () => {
			if (typeof reader.result === 'string') resolve(reader.result);
			else reject(new Error('The file did not read as a data URL.'));
		});
		reader.addEventListener('error', () => {
			reject(reader.error ?? new Error('The file could not be read.'));
		});
		reader.readAsDataURL(blob);
	});
}

/** A file's bytes as a `data:` address of its media type. */
export function fileDataUrl(bytes: Uint8Array, type: string): Promise<string> {
	return blobDataUrl(fileBlob(bytes, type));
}
