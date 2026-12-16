/** One line of a JSON Lines file: its text and the bytes it spans, newline excluded. */
export interface JsonlLine {
	readonly start: number;
	readonly end: number;
	readonly text: string;
}

export interface ReadJsonlLinesOptions {
	/** The first byte to read; a line that starts before it is skipped. */
	readonly from?: number;
	/** The byte after the last one to read; a line that runs past it is read whole. */
	readonly to?: number;
	/** Called after each chunk with the bytes read so far, counted from `from`. */
	readonly onProgress?: (bytesRead: number) => void;
	/** Checked between chunks; reading stops when it answers true. */
	readonly cancelled?: () => boolean;
}

/**
 * How much of the file one read holds, which bounds the memory a read takes beyond one line. One
 * buffer of this size takes every read in turn, so no read leaves its bytes waiting for the collector.
 */
const CHUNK_BYTES = 2 * 1024 * 1024;
const NEWLINE = 0x0a;
const CARRIAGE_RETURN = 0x0d;

/** Splits bytes into lines as they come, a chunk at a time, holding none of the chunks. */
export interface JsonlLineSplitter {
	/** The offset of the next byte it takes. */
	readonly position: () => number;
	/** Whether the bytes after those it took still belong to a line it hands on. */
	readonly wanted: () => boolean;
	/** Takes the next chunk, which it does not keep. */
	readonly push: (chunk: Uint8Array) => void;
	/** Hands on the last line, where the bytes end without a newline. */
	readonly finish: () => void;
}

/**
 * Splits bytes that start at offset `from` into lines and hands each on with the range it spans, until
 * a line starts at or after `to`. Where `skipFirst` says the first bytes end a line that began
 * before them, that line is left out.
 */
export function jsonlLineSplitter(
	onLine: (line: JsonlLine) => void,
	from: number,
	to: number,
	skipFirst: boolean,
): JsonlLineSplitter {
	const decoder = new TextDecoder();
	/** Decodes the pieces of a line that crosses chunks, a character split between them included. */
	const pieceDecoder = new TextDecoder();
	/** The text of the line that earlier chunks began, piece by piece. */
	let carried: string[] = [];
	/** How many bytes the pieces in `carried` came from; none while no line is carried. */
	let carriedBytes = 0;
	/** The offset of the line `carried` holds. */
	let carriedStart = from;
	let skipping = skipFirst;
	let position = from;
	let stopped = false;
	/** The length of a line's last bytes without the carriage return that may end them. */
	const withoutReturn = (bytes: Uint8Array): number =>
		bytes.length > 0 && bytes[bytes.length - 1] === CARRIAGE_RETURN
			? bytes.length - 1
			: bytes.length;
	const emit = (bytes: Uint8Array, start: number): void => {
		const length = withoutReturn(bytes);
		if (length === 0) return;
		onLine({ end: start + length, start, text: decoder.decode(bytes.subarray(0, length)) });
	};
	/** Hands on the carried line, whose last bytes are `rest`. */
	const emitCarried = (rest: Uint8Array): void => {
		const length = withoutReturn(rest);
		carried.push(pieceDecoder.decode(rest.subarray(0, length)));
		let bytes = carriedBytes + length;
		let text = carried.join('');
		carried = [];
		carriedBytes = 0;
		// The carriage return before the newline can end the piece before.
		if (length === 0 && text.endsWith('\r')) {
			text = text.slice(0, -1);
			bytes -= 1;
		}
		if (text.length === 0) return;
		onLine({ end: carriedStart + bytes, start: carriedStart, text });
	};
	return {
		finish: () => {
			if (carriedBytes > 0) emitCarried(new Uint8Array(0));
		},
		position: () => position,
		push: (chunk) => {
			let lineStart = 0;
			let newline = chunk.indexOf(NEWLINE);
			while (newline >= 0) {
				if (skipping) skipping = false;
				else if (carriedBytes === 0) emit(chunk.subarray(lineStart, newline), position + lineStart);
				else emitCarried(chunk.subarray(0, newline));
				lineStart = newline + 1;
				// A line that starts at or after `to` is not wanted.
				if (position + lineStart >= to) {
					stopped = true;
					position += chunk.length;
					return;
				}
				newline = chunk.indexOf(NEWLINE, lineStart);
			}
			if (lineStart < chunk.length && !skipping) {
				if (carriedBytes === 0) carriedStart = position + lineStart;
				carried.push(pieceDecoder.decode(chunk.subarray(lineStart), { stream: true }));
				carriedBytes += chunk.length - lineStart;
			}
			position += chunk.length;
		},
		wanted: () => !stopped && (position < to || carriedBytes > 0),
	};
}

/**
 * Reads a file's lines in chunks, handing each line's text with the byte range it occupies, so that
 * the caller can read any line again later without holding the file. The file never becomes one
 * string, and its bytes are never copied: one buffer takes every chunk in turn, and a line that
 * crosses a chunk's end is decoded as its pieces come.
 */
export async function readJsonlLines(
	blob: Blob,
	onLine: (line: JsonlLine) => void,
	options: ReadJsonlLinesOptions = {},
): Promise<void> {
	const from = Math.max(0, options.from ?? 0);
	const to = Math.min(blob.size, options.to ?? blob.size);
	// A read that starts inside a line skips to the next one.
	const lines = jsonlLineSplitter(
		onLine,
		from,
		to,
		from > 0 && new Uint8Array(await blob.slice(from - 1, from).arrayBuffer())[0] !== NEWLINE,
	);
	const reader = blob.slice(from).stream().getReader({ mode: 'byob' });
	let buffer = new ArrayBuffer(CHUNK_BYTES);
	try {
		while (lines.position() < blob.size && lines.wanted()) {
			if (options.cancelled?.() === true) return;
			// Each read hands the buffer back, to be filled again.
			let filled = 0;
			while (filled < CHUNK_BYTES) {
				const { done, value } = await reader.read(
					new Uint8Array(buffer, filled, CHUNK_BYTES - filled),
				);
				if (value !== undefined) {
					buffer = value.buffer;
					filled += value.byteLength;
				}
				if (done) break;
			}
			if (filled === 0) break;
			lines.push(new Uint8Array(buffer, 0, filled));
			options.onProgress?.(Math.min(lines.position(), to) - from);
		}
	} finally {
		await reader.cancel().catch(() => undefined);
	}
	lines.finish();
}

/** Reads the bytes a line spans and decodes them. */
export async function readJsonlLine(blob: Blob, start: number, end: number): Promise<string> {
	return new TextDecoder().decode(await blob.slice(start, end).arrayBuffer());
}
