import type {
	AgentConversation,
	AgentConversationSource,
	ConversationContent,
} from '../agent-conversation-model';
import { contentTokenBytes, contentTokenPart, type ContentPart } from './transcript-content';
import type { TranscriptOpenContext } from './transcript-protocol';
import type { TranscriptEnd } from './transcript-reader';
import type { TranscriptLiveHandle, TranscriptWorkerClient } from './TranscriptWorkerClient';

/**
 * The file of a record that grows, read by byte range wherever it is, as on the machine an Agent
 * runs on. Nothing it reads is kept once the conversation is read from it.
 */
export interface LiveRecordFile {
	/** Bytes `[start, end)`, fewer where the file ends first; rejects once it cannot be read. */
	read(start: number, end: number, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>>;
	/**
	 * All of a file the Agent keeps beside the record, such as an image the person gave it, by its
	 * path on the record's machine; null where the Session does not count it among the record's
	 * parts, it holds nothing or more than `limit` bytes, or it cannot be read.
	 */
	readPart(
		path: string,
		limit: number,
		signal: AbortSignal,
	): Promise<Uint8Array<ArrayBuffer> | null>;
}

/** The worker that reads the record, which may read others beside it. */
export type LiveTranscriptClient = Pick<TranscriptWorkerClient, 'live' | 'readContent'>;

export interface LiveTranscriptListener {
	/**
	 * The conversation as read so far, again each time more is read; `unread` bytes at the record's
	 * start are still to read, none once all of it is.
	 */
	conversation(conversation: AgentConversation, unread: number): void;
	/** The record could not be read; the next file starts over. */
	failed(): void;
}

/** A record larger than this shows its end first, while the rest is read. */
const PROVISIONAL_FILE_BYTES = 8 * 1024 * 1024;
/** How much of the end of a large record the first view holds. */
const PROVISIONAL_TAIL_BYTES = 4 * 1024 * 1024;
/** How much of the record one read fetches. */
const PIECE_BYTES = 4 * 1024 * 1024;
/** How far the reads may run ahead of the worker, which holds what it has not read yet. */
const UNREAD_BYTES = 16 * 1024 * 1024;

const UNREADABLE: ConversationContent = { kind: 'unreadable' };

/** The most of a file beside the record one read takes, far more than any image an Agent keeps. */
const PART_BYTES = 32 * 1024 * 1024;

/**
 * An image as an address the window's policy lets an image show, which allows `data:` but not
 * `blob:`.
 */
function imageSource(bytes: Uint8Array<ArrayBuffer>, mediaType: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.addEventListener('load', () => {
			if (typeof reader.result === 'string') resolve(reader.result);
			else reject(new Error('An image did not read as an address.'));
		});
		reader.addEventListener('error', () => reject(new Error('An image did not read.')));
		reader.readAsDataURL(new Blob([bytes], { type: mediaType }));
	});
}

/** A file the Agent keeps beside the record, read whole as an image's address. */
async function readPart(
	file: LiveRecordFile,
	{ mediaType, path }: ContentPart,
	signal: AbortSignal,
): Promise<ConversationContent> {
	try {
		const bytes = await file.readPart(path, PART_BYTES, signal);
		return bytes === null
			? UNREADABLE
			: { kind: 'read', text: await imageSource(bytes, mediaType) };
	} catch {
		return UNREADABLE;
	}
}

/** One file of the record, read from its start and then as it grows, until it is replaced. */
class LiveFileRead {
	readonly file: LiveRecordFile;
	readonly #abort = new AbortController();
	/** Where the conversation ends, while the record does not tell so itself. */
	#endsAt: TranscriptEnd | null;
	readonly #handle: TranscriptLiveHandle;
	readonly #listener: LiveTranscriptListener;
	/** How far the worker has read the bytes it was sent. */
	#read = 0;
	/** How far bytes were sent. */
	#sent = 0;
	#size: number;
	/** Where the end shown first starts, which the whole record replaces. */
	#tailStart = 0;
	#wake: (() => void) | null = null;

	constructor(
		client: LiveTranscriptClient,
		file: LiveRecordFile,
		size: number,
		endsAt: TranscriptEnd | null,
		source: AgentConversationSource,
		context: TranscriptOpenContext,
		listener: LiveTranscriptListener,
	) {
		this.file = file;
		this.#endsAt = endsAt;
		this.#size = size;
		this.#listener = listener;
		this.#handle = client.live(source, context, {
			conversation: (conversation, stage) => {
				if (this.#abort.signal.aborted) return;
				listener.conversation(conversation, stage === 'final' ? 0 : this.#tailStart);
			},
			failed: () => this.#fail(),
			read: (offset) => {
				this.#read = offset;
				this.#wakeUp();
			},
		});
		void this.#run();
	}

	update(size: number, endsAt: TranscriptEnd | null): void {
		const ends = endsAt?.size !== this.#endsAt?.size || endsAt?.step !== this.#endsAt?.step;
		if (size === this.#size && !ends) return;
		this.#endsAt = endsAt;
		this.#size = size;
		// The bytes still to be sent take it with them.
		if (ends && size === this.#sent) this.#send(new Uint8Array(0));
		this.#wakeUp();
	}

	stop(): void {
		if (this.#abort.signal.aborted) return;
		this.#abort.abort();
		this.#handle.cancel();
		this.#wakeUp();
	}

	/** Sends the worker the next bytes of the record. */
	#send(bytes: Uint8Array): void {
		const offset = this.#sent;
		this.#sent += bytes.length;
		this.#handle.bytes(offset, bytes, this.#sent >= this.#size, this.#endsAt);
	}

	async #run(): Promise<void> {
		const { signal } = this.#abort;
		try {
			const size = this.#size;
			if (size > PROVISIONAL_FILE_BYTES) {
				this.#tailStart = size - PROVISIONAL_TAIL_BYTES;
				const tail = await this.file.read(this.#tailStart, size, signal);
				if (signal.aborted) return;
				this.#handle.tail(this.#tailStart, tail, this.#endsAt);
			}
			// An empty record still has a conversation to show, which has nothing in it yet.
			if (size === 0) this.#send(new Uint8Array(0));
			while (!signal.aborted) {
				if (this.#sent >= this.#size || this.#sent - this.#read >= UNREAD_BYTES) {
					await this.#nextChange();
					continue;
				}
				const end = Math.min(this.#size, this.#sent + PIECE_BYTES);
				const bytes = await this.file.read(this.#sent, end, signal);
				if (signal.aborted) return;
				if (bytes.length === 0) {
					// The file holds less than it was said to: wait until it says again.
					this.#size = this.#sent;
					continue;
				}
				this.#send(bytes);
			}
		} catch {
			this.#fail();
		}
	}

	#nextChange(): Promise<void> {
		return new Promise((resolve) => {
			this.#wake = resolve;
		});
	}

	#wakeUp(): void {
		const wake = this.#wake;
		this.#wake = null;
		wake?.();
	}

	#fail(): void {
		if (this.#abort.signal.aborted) return;
		this.stop();
		this.#listener.failed();
	}
}

/**
 * The conversation of an Agent's record that grows, read on the worker from bytes fetched where the
 * record is: a large record's end first, then all of it, then each change, until another file takes
 * its place and the reading starts over.
 */
export class LiveTranscript {
	readonly #client: LiveTranscriptClient;
	readonly #context: Omit<TranscriptOpenContext, 'id'>;
	readonly #listener: LiveTranscriptListener;
	/** Ends the reads of files beside the record once the conversation is no longer read. */
	readonly #parts = new AbortController();
	#reading: LiveFileRead | null = null;
	readonly #source: AgentConversationSource;

	constructor(
		client: LiveTranscriptClient,
		source: AgentConversationSource,
		context: Omit<TranscriptOpenContext, 'id'>,
		listener: LiveTranscriptListener,
	) {
		this.#client = client;
		this.#context = context;
		this.#listener = listener;
		this.#source = source;
	}

	/**
	 * The conversation's ID, its record's file, the bytes that holds now, and where the conversation
	 * ends while the file does not tell so itself; another file than before starts over.
	 */
	update(id: string, file: LiveRecordFile, size: number, endsAt: TranscriptEnd | null): void {
		if (this.#reading?.file === file) {
			this.#reading.update(size, endsAt);
			return;
		}
		this.#reading?.stop();
		this.#reading = new LiveFileRead(
			this.#client,
			file,
			size,
			endsAt,
			this.#source,
			{ ...this.#context, id },
			this.#listener,
		);
	}

	/** Reads content the conversation names by token, from the file it was read from or beside it. */
	async readContent(token: string): Promise<ConversationContent> {
		const file = this.#reading?.file;
		if (file === undefined) return UNREADABLE;
		const part = contentTokenPart(token);
		if (part !== null) return readPart(file, part, this.#parts.signal);
		const range = contentTokenBytes(token);
		if (range === null) return UNREADABLE;
		let bytes: Uint8Array<ArrayBuffer>;
		try {
			bytes = await file.read(range.start, range.end, new AbortController().signal);
		} catch {
			return UNREADABLE;
		}
		if (bytes.length !== range.end - range.start) return UNREADABLE;
		return this.#client.readContent(new Blob([bytes]), range.token);
	}

	dispose(): void {
		this.#parts.abort();
		this.#reading?.stop();
		this.#reading = null;
	}
}
