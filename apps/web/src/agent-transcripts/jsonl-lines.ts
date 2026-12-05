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
 * How much of the file one read holds, which bounds the memory a read takes beyond one line. Each
 * chunk is a new buffer that lives until its lines are read, long enough for the collector to keep
 * it a while, so a small one leaves little waiting for the collector.
 */
const CHUNK_BYTES = 2 * 1024 * 1024;
const NEWLINE = 0x0a;
const CARRIAGE_RETURN = 0x0d;

/** The bytes of a line that crosses chunks, in one array. */
function joined(pieces: readonly Uint8Array[]): Uint8Array {
	let length = 0;
	for (const piece of pieces) length += piece.length;
	const bytes = new Uint8Array(length);
	let offset = 0;
	for (const piece of pieces) {
		bytes.set(piece, offset);
		offset += piece.length;
	}
	return bytes;
}

/**
 * Reads a file's lines in chunks, handing each line's text with the byte range it occupies, so that
 * the caller can read any line again later without holding the file. The file never becomes one
 * string: only the chunk at hand and a line that crosses its end are held at once, and only such a
 * line's bytes are copied.
 */
export async function readJsonlLines(
	blob: Blob,
	onLine: (line: JsonlLine) => void,
	options: ReadJsonlLinesOptions = {},
): Promise<void> {
	const from = Math.max(0, options.from ?? 0);
	const to = Math.min(blob.size, options.to ?? blob.size);
	const decoder = new TextDecoder();
	/** The parts of a line that earlier chunks began. */
	let carried: Uint8Array[] = [];
	/** The file offset of the line `carried` holds. */
	let carriedStart = from;
	/** A read that starts inside a line skips to the next one. */
	let skipping =
		from > 0 && new Uint8Array(await blob.slice(from - 1, from).arrayBuffer())[0] !== NEWLINE;
	let position = from;
	const emit = (bytes: Uint8Array, fileStart: number): void => {
		let length = bytes.length;
		if (length > 0 && bytes[length - 1] === CARRIAGE_RETURN) length -= 1;
		if (length === 0) return;
		onLine({
			end: fileStart + length,
			start: fileStart,
			text: decoder.decode(bytes.subarray(0, length)),
		});
	};
	while (position < blob.size && (position < to || carried.length > 0)) {
		if (options.cancelled?.() === true) return;
		const chunkEnd = Math.min(blob.size, position + CHUNK_BYTES);
		const chunk = new Uint8Array(await blob.slice(position, chunkEnd).arrayBuffer());
		let lineStart = 0;
		let newline = chunk.indexOf(NEWLINE);
		while (newline >= 0) {
			if (skipping) skipping = false;
			else if (carried.length === 0) emit(chunk.subarray(lineStart, newline), position + lineStart);
			else emit(joined([...carried, chunk.subarray(0, newline)]), carriedStart);
			carried = [];
			lineStart = newline + 1;
			// A line that starts at or after `to` belongs to the next read.
			if (position + lineStart >= to) {
				options.onProgress?.(to - from);
				return;
			}
			newline = chunk.indexOf(NEWLINE, lineStart);
		}
		if (lineStart < chunk.length) {
			if (carried.length === 0) carriedStart = position + lineStart;
			carried.push(chunk.subarray(lineStart));
		}
		position = chunkEnd;
		options.onProgress?.(Math.min(position, to) - from);
	}
	if (carried.length > 0 && !skipping) emit(joined(carried), carriedStart);
}

/** Reads the bytes a line spans and decodes them. */
export async function readJsonlLine(blob: Blob, start: number, end: number): Promise<string> {
	return new TextDecoder().decode(await blob.slice(start, end).arrayBuffer());
}
