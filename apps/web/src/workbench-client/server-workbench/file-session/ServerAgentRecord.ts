import type { LiveRecordFile } from '../../../agent-transcripts';
import type { ServerAgentRecordState } from '../ServerAgentConversations';
import { fetchServerChunk } from './fetchServerChunk';
import { FILES_FOLLOW_STREAM, FILES_OPERATIONS, type FilesFollowState } from './files-contract';
import { ServerFileChannel } from './ServerFileChannel';
import { ServerFileEvents } from './ServerFileEvents';
import type { ServerFileConnection } from './server-file-exchange';

export interface ServerAgentRecordOptions {
	readonly connection: ServerFileConnection;
	/** The record's path on the machine of the Presentation's terminal, as the Session named it. */
	readonly path: string;
	/** The Presentation whose terminal runs the Agent, which the files process knows it by. */
	readonly presentationId: string;
	/** Whether the Session's Server runs on another computer, which reads in smaller chunks. */
	readonly remote: boolean;
	readonly changed: (state: ServerAgentRecordState) => void;
}

/** A read the record's file refused or could not finish. */
class RecordReadError extends Error {}

/** The largest read a growing record's reads ask for, as `fs.read` admits any limit. */
const NO_LIMIT = Number.MAX_SAFE_INTEGER;

/**
 * One file the record's path held, read in place by byte range: each read opens a transfer of its
 * own, which the files process admits only while it follows the record, so reads stop with it. A
 * file beside the record is followed of its own while it is read.
 */
class ServerAgentRecordFile implements LiveRecordFile {
	readonly #channel: ServerFileChannel;
	readonly #options: ServerAgentRecordOptions;

	constructor(channel: ServerFileChannel, options: ServerAgentRecordOptions) {
		this.#channel = channel;
		this.#options = options;
	}

	async read(start: number, end: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
		if (end <= start) return new Uint8Array(0);
		const channel = this.#channel;
		const workspaceId = this.#options.presentationId;
		const transfer = channel.nextTransfer();
		const opening = FILES_OPERATIONS['fs.read'].encode({
			limit: NO_LIMIT,
			mode: 'bytes',
			op: 'fs.read',
			path: this.#options.path,
			transfer: transfer.toString(),
			workspaceId,
		});
		if (opening === null) throw new RecordReadError('invalid-request');
		const release = await channel.budget.enter('transfer', signal);
		if (release === null) throw new RecordReadError('cancelled');
		// Chunks still waiting for room give up once the read ends, whichever way it ends.
		const ending = new AbortController();
		let laneId: bigint;
		try {
			laneId = channel.connection.openLane();
		} catch {
			release();
			throw new RecordReadError('remote-disconnected');
		}
		try {
			const source = {
				channel,
				laneId,
				signal: AbortSignal.any([signal, ending.signal]),
				transfer,
				workspaceId,
			};
			const facts = channel.request(
				opening,
				(record) => FILES_OPERATIONS['fs.read'].decode(record),
				{
					laneId,
					signal,
				},
			);
			const answers = [fetchServerChunk(source, start)];
			const opened = await facts;
			if (opened.kind === 'error') throw new RecordReadError(opened.error.code);
			const length = channel.chunkLength;
			for (let offset = start + length; offset < end; offset += length) {
				answers.push(fetchServerChunk(source, offset));
			}
			const bytes = new Uint8Array(end - start);
			let read = end - start;
			for (const [index, pending] of answers.entries()) {
				const answer = await pending;
				const offset = start + index * length;
				if (answer.kind === 'error') throw new RecordReadError(answer.error.code);
				if (answer.chunk.offset !== BigInt(offset)) throw new RecordReadError('failed');
				const { data } = answer.chunk;
				bytes.set(data.subarray(0, Math.min(data.length, end - offset)), offset - start);
				// A chunk shorter than asked for ends the file as it stood.
				if (data.length < length && offset + data.length < end) {
					read = offset + data.length - start;
					break;
				}
			}
			return read === bytes.length ? bytes : bytes.slice(0, read);
		} finally {
			ending.abort();
			channel.connection.closeLane(laneId);
			release();
		}
	}

	readPart(
		path: string,
		limit: number,
		signal: AbortSignal,
	): Promise<Uint8Array<ArrayBuffer> | null> {
		const { connection, presentationId, remote } = this.#options;
		return readRecordPart({ connection, path, presentationId, remote }, limit, signal);
	}
}

/**
 * Follows an Agent's record with `fs.follow` while a conversation view shows it: each file its path
 * holds, and how many bytes it holds, until `close`. The files process admits reads of the record
 * only while it follows it, and the Session ends the follow once no view shows the record.
 */
export class ServerAgentRecord {
	readonly #channel: ServerFileChannel;
	#epoch: number | null = null;
	readonly #events: ServerFileEvents;
	#file: LiveRecordFile | null = null;
	/** Whether the follow ended last with a failure. */
	#failed = false;
	/** Whether the path ever held a file here. */
	#found = false;
	readonly #options: ServerAgentRecordOptions;

	constructor(options: ServerAgentRecordOptions) {
		this.#options = options;
		this.#channel = ServerFileChannel.of(options.connection, options.remote);
		this.#events = new ServerFileEvents(this.#channel, {
			failure: (record) => {
				this.#failed = true;
				return FILES_FOLLOW_STREAM.decodeFailure(record);
			},
			lose: (ended, reopens) => {
				if (!ended) return;
				// A follow that opens again starts with whatever file the path holds then.
				this.#epoch = null;
				this.#file = null;
				// It fails for a moment too while a machine's Worker is replaced, and a record that was
				// read until then is still the one.
				const readable = !this.#failed || (reopens && this.#found);
				options.changed({ kind: readable ? 'lost' : 'unreadable' });
			},
			notice: (kind, record) => {
				const notice = FILES_FOLLOW_STREAM.decodeNotice(kind, record);
				if (notice === null) return false;
				this.#take(notice.kind === 'snapshot' ? notice.snapshot : notice.update);
				return true;
			},
			request: () =>
				FILES_FOLLOW_STREAM.encode({
					op: 'fs.follow',
					path: options.path,
					workspaceId: options.presentationId,
				}),
		});
		this.#events.open();
	}

	close(): void {
		this.#events.close();
	}

	/** Follows it again at once where it was lost, whatever it failed with last. */
	retry(): void {
		this.#failed = false;
		this.#events.retry();
	}

	#take(state: FilesFollowState): void {
		this.#failed = false;
		this.#found = true;
		if (this.#file === null || state.epoch !== this.#epoch) {
			this.#epoch = state.epoch;
			this.#file = new ServerAgentRecordFile(this.#channel, this.#options);
		}
		this.#options.changed({ before: 0, file: this.#file, kind: 'file', size: state.size });
	}
}

/**
 * All of a file beside a record, followed only while it is read: the Session admits a follow of a
 * file in the folder it names with the conversation, and the files process serves a file's bytes
 * only while it follows it. Null where the follow is refused or ends first, or the file holds
 * nothing or more than `limit` bytes.
 */
function readRecordPart(
	options: Omit<ServerAgentRecordOptions, 'changed'>,
	limit: number,
	signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer> | null> {
	if (signal.aborted) return Promise.resolve(null);
	return new Promise((resolve) => {
		const follow: { record: ServerAgentRecord | null } = { record: null };
		let reading = false;
		let settled = false;
		const settle = (bytes: Uint8Array<ArrayBuffer> | null): void => {
			if (settled) return;
			settled = true;
			signal.removeEventListener('abort', abort);
			follow.record?.close();
			resolve(bytes);
		};
		const abort = (): void => settle(null);
		signal.addEventListener('abort', abort, { once: true });
		follow.record = new ServerAgentRecord({
			...options,
			changed: (state) => {
				if (settled || reading) return;
				if (state.kind !== 'file' || state.size === 0 || state.size > limit) {
					settle(null);
					return;
				}
				reading = true;
				const { size } = state;
				state.file.read(0, size, signal).then(
					(bytes) => settle(bytes.length === size ? bytes : null),
					() => settle(null),
				);
			},
		});
		// A follow that answered while it opened has nothing left to read.
		if (settled) follow.record.close();
	});
}
