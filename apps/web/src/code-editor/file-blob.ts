/** A file's bytes as a blob of its media type, without a copy where they sit in a plain `ArrayBuffer`. */
export function fileBlob(bytes: Uint8Array, type: string): Blob {
	const part =
		bytes.buffer instanceof ArrayBuffer
			? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
			: bytes.slice();
	return new Blob([part], { type });
}

/** A file's bytes as a `data:` address of its media type. */
export function fileDataUrl(bytes: Uint8Array, type: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.addEventListener('load', () => {
			if (typeof reader.result === 'string') resolve(reader.result);
			else reject(new Error('The file did not read as a data URL.'));
		});
		reader.addEventListener('error', () => {
			reject(reader.error ?? new Error('The file could not be read.'));
		});
		reader.readAsDataURL(fileBlob(bytes, type));
	});
}
