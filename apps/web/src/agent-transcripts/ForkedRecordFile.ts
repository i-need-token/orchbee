import { forkLine } from './fork-line';
import type { LiveRecordFile } from './LiveTranscript';

/** The start of another conversation's record, whole lines, that a forked conversation goes on from. */
export interface ForkedRecordPart {
	/** The other conversation, by the Agent's own ID. */
	readonly conversationId: string;
	readonly bytes: number;
	readonly file: LiveRecordFile;
}

/** Bytes of the record that lie together, and where in the whole they start. */
interface Segment {
	readonly bytes: number;
	readonly read: (start: number, end: number, signal: AbortSignal) => Promise<Uint8Array>;
	readonly start: number;
}

/**
 * The record of a conversation forked from another, as one file that grows: the parts of the others'
 * records it goes on from, the oldest first, each followed by a line of Orchbee's that says the
 * conversation left there, and then its own file, once the Agent writes one.
 */
export class ForkedRecordFile implements LiveRecordFile {
	/** How many bytes come before the conversation's own file. */
	readonly before: number;
	#own: LiveRecordFile | null = null;
	readonly #parts: readonly ForkedRecordPart[];
	readonly #segments: readonly Segment[];

	constructor(parts: readonly ForkedRecordPart[]) {
		this.#parts = parts;
		const segments: Segment[] = [];
		let start = 0;
		for (const { bytes, conversationId, file } of parts) {
			segments.push({
				bytes,
				read: (from, to, signal) => file.read(from, to, signal),
				start,
			});
			start += bytes;
			const line = new TextEncoder().encode(forkLine(conversationId));
			segments.push({
				bytes: line.length,
				read: (from, to) => Promise.resolve(line.subarray(from, to)),
				start,
			});
			start += line.length;
		}
		this.#segments = segments;
		this.before = start;
	}

	/** Goes on in the conversation's own file, which stays the same once there is one. */
	goOn(own: LiveRecordFile): void {
		this.#own ??= own;
	}

	async read(start: number, end: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
		const own = this.#own;
		const pieces = this.#segments.flatMap((segment) => {
			const from = Math.max(0, start - segment.start);
			const to = Math.min(segment.bytes, end - segment.start);
			return from < to ? [{ bytes: to - from, read: segment.read(from, to, signal) }] : [];
		});
		const owned =
			own === null || end <= this.before
				? null
				: own.read(Math.max(0, start - this.before), end - this.before, signal);
		const read = await Promise.all([
			...pieces.map((piece) => piece.read),
			...(owned === null ? [] : [owned]),
		]);
		// What came before the fork is there whole, or the record is not the one it was said to be.
		if (pieces.some(({ bytes }, index) => read[index]?.length !== bytes)) {
			throw new Error('A forked record holds less than came before the fork.');
		}
		const whole = new Uint8Array(read.reduce((sum, bytes) => sum + bytes.length, 0));
		let at = 0;
		for (const bytes of read) {
			whole.set(bytes, at);
			at += bytes.length;
		}
		return whole;
	}

	readPart(
		path: string,
		limit: number,
		signal: AbortSignal,
	): Promise<Uint8Array<ArrayBuffer> | null> {
		const file = this.#own ?? this.#parts[0]?.file;
		return file === undefined ? Promise.resolve(null) : file.readPart(path, limit, signal);
	}
}
