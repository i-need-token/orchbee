import { Decompress } from 'fzstd';

import { jsonlLineSplitter, type JsonlLine } from './jsonl-lines';

/**
 * The bytes a Zstandard frame starts with. Codex compresses the records it keeps of older
 * conversations so, which no file of JSON Lines can start with.
 */
const FRAME_MAGIC = [0x28, 0xb5, 0x2f, 0xfd];
/** How much of a compressed file one step of unpacking its start reads. */
const START_SLICE_BYTES = 16 * 1024;
/** How much of a compressed file one step of unpacking all of it reads: larger steps unpack faster. */
const RECORD_SLICE_BYTES = 4 * 1024 * 1024;
/**
 * How much unpacked content gathers before it moves into a part of the unpacked file, which keeps it
 * outside the worker's memory.
 */
const PART_BYTES = 16 * 1024 * 1024;
const COMPRESSED_SUFFIX = /\.zst$/u;

/** The bytes as a `BlobPart`, without a copy when they already sit in a plain `ArrayBuffer`. */
function blobPart(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
	return bytes.buffer instanceof ArrayBuffer
		? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
		: bytes.slice();
}

/**
 * Unpacks a compressed file into the stream a slice at a time, until it ends or `stop` says to;
 * whether it reached the end.
 */
async function pushSlices(
	file: Blob,
	sliceBytes: number,
	stream: Decompress,
	stop: () => boolean,
): Promise<boolean> {
	for (let offset = 0; offset < file.size; offset += sliceBytes) {
		if (stop()) return false;
		const end = Math.min(file.size, offset + sliceBytes);
		stream.push(new Uint8Array(await file.slice(offset, end).arrayBuffer()), end === file.size);
	}
	return true;
}

/** Whether a record is compressed with Zstandard rather than plain JSON Lines. */
export async function isCompressedRecord(file: Blob): Promise<boolean> {
	if (file.size < FRAME_MAGIC.length) return false;
	const start = new Uint8Array(await file.slice(0, FRAME_MAGIC.length).arrayBuffer());
	return FRAME_MAGIC.every((byte, index) => start[index] === byte);
}

/**
 * The start of a compressed record's content: more than `bytes` of it, or all of it where it holds no
 * more. Only as much of the file is unpacked as that takes.
 */
export async function unpackStart(file: Blob, bytes: number): Promise<Blob> {
	const unpacked: Uint8Array<ArrayBuffer>[] = [];
	let size = 0;
	const stream = new Decompress((data) => {
		unpacked.push(blobPart(data));
		size += data.length;
	});
	await pushSlices(file, START_SLICE_BYTES, stream, () => size > bytes);
	return new Blob(unpacked);
}

/**
 * Hands on a compressed record's lines as it unpacks them, with the range each spans in the content,
 * keeping none of the content; whether it reached the end.
 */
export async function unpackLines(
	file: Blob,
	onLine: (line: JsonlLine) => void,
	cancelled: () => boolean,
): Promise<boolean> {
	const lines = jsonlLineSplitter(onLine, 0, Number.POSITIVE_INFINITY, false);
	const stream = new Decompress((data) => {
		lines.push(data);
	});
	if (!(await pushSlices(file, RECORD_SLICE_BYTES, stream, cancelled))) return false;
	lines.finish();
	return true;
}

/**
 * A compressed record's content as a file of its own, which every later read of it takes in the
 * record's place: unpacked as the record is read, a part at a time, so that the worker never holds
 * more than a part of it. Null where reading it was given up. The browser keeps the parts, so this
 * is for one record at a time: reading many in turn takes `unpackLines`.
 */
export async function unpackRecord(file: File, cancelled: () => boolean): Promise<File | null> {
	const parts: Blob[] = [];
	let gathered: Uint8Array<ArrayBuffer>[] = [];
	let gatheredBytes = 0;
	const settle = (): void => {
		parts.push(new Blob(gathered));
		gathered = [];
		gatheredBytes = 0;
	};
	// Each piece the stream hands on is an array of its own, which nothing writes to again.
	const stream = new Decompress((data) => {
		if (data.length === 0) return;
		gathered.push(blobPart(data));
		gatheredBytes += data.length;
		if (gatheredBytes >= PART_BYTES) settle();
	});
	if (!(await pushSlices(file, RECORD_SLICE_BYTES, stream, cancelled))) return null;
	settle();
	return new File(parts, file.name.replace(COMPRESSED_SUFFIX, ''), {
		lastModified: file.lastModified,
	});
}
