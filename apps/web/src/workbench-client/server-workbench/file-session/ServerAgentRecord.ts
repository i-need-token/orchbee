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
 * own, which the files process admits only while it follows the record, so reads stop with it.
 */
class ServerAgentRecordFile implements LiveRecordFile {
	readonly #channel: ServerFileChannel;
	readonly #path: string;
	readonly #workspaceId: string;

	constructor(channel: ServerFileChannel, path: string, workspaceId: string) {
		this.#channel = channel;
		this.#path = path;
		this.#workspaceId = workspaceId;
	}

	async read(start: number, end: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
		if (end <= start) return new Uint8Array(0);
		const channel = this.#channel;
		const transfer = channel.nextTransfer();
		const opening = FILES_OPERATIONS['fs.read'].encode({
			limit: NO_LIMIT,
			mode: 'bytes',
			op: 'fs.read',
			path: this.#path,
			transfer: transfer.toString(),
			workspaceId: this.#workspaceId,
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
				workspaceId: this.#workspaceId,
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
	/** The failure that stopped the follow last, which says whether it opens again. */
	#failed = false;
	readonly #options: ServerAgentRecordOptions;

	constructor(options: ServerAgentRecordOptions) {
		this.#options = options;
		this.#channel = ServerFileChannel.of(options.connection, options.remote);
		this.#events = new ServerFileEvents(this.#channel, {
			failure: (record) => {
				this.#failed = true;
				return FILES_FOLLOW_STREAM.decodeFailure(record);
			},
			lose: (ended) => {
				if (!ended) return;
				// A follow that opens again starts with whatever file the path holds then.
				this.#epoch = null;
				this.#file = null;
				options.changed({ kind: this.#failed ? 'unreadable' : 'lost' });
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

	#take(state: FilesFollowState): void {
		this.#failed = false;
		if (this.#file === null || state.epoch !== this.#epoch) {
			this.#epoch = state.epoch;
			this.#file = new ServerAgentRecordFile(
				this.#channel,
				this.#options.path,
				this.#options.presentationId,
			);
		}
		this.#options.changed({ file: this.#file, kind: 'file', size: state.size });
	}
}
