import type {
	AgentConversation,
	AgentConversationSource,
	ConversationContent,
	ConversationText,
	ConversationTurn,
} from '../agent-conversation-model';
import { lastTurnStart, readOn } from './read-on';
import type { ReadConversation } from './read-conversation';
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

/**
 * How much of a record's end shows first, while the rest is read: as little as holds the last turn and
 * fills a Panel in most, and more where that turn is longer or the last ones say little.
 */
const END_BYTES = [512 * 1024, 2 * 1024 * 1024, 4 * 1024 * 1024] as const;
/** About how many lines of text a Panel shows, and how many characters a line holds. */
const PANEL_LINES = 40;
const LINE_LENGTH = 90;
/** The most of a record its end may be to be read on its own first; all of it is there as soon else. */
const END_SHARE = 0.5;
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

function sameEnd(one: TranscriptEnd | null, other: TranscriptEnd | null): boolean {
	return one?.size === other?.size && one?.step === other?.step;
}

function linesOf(text: ConversationText | undefined): number {
	if (text === undefined) return 0;
	const said = text.kind === 'inline' ? text.text : text.preview;
	return said.split('\n').length + said.length / LINE_LENGTH;
}

/** About how many lines a turn shows, whose steps fold: what started it and the Agent's last words. */
function turnLines({ items, prompt }: ConversationTurn): number {
	let answer: ConversationText | undefined;
	for (const item of items) if (item.kind === 'assistant-message') answer = item.text;
	return linesOf(prompt?.text) + linesOf(answer);
}

/** Whether a record's end holds its last turn from that one's start, and as much as a Panel shows. */
function fillsPanel({ entries }: AgentConversation): boolean {
	const [first] = entries;
	if (first?.kind !== 'turn' || first.prompt === null) return false;
	let lines = 0;
	for (const entry of entries) if (entry.kind === 'turn') lines += turnLines(entry);
	return lines >= PANEL_LINES;
}

/**
 * One file of the record, read from its start and then as it grows, until it is replaced. What can
 * show before all of it is read shows first: the conversation as it was `known` before with what came
 * since, or else a large record's end. A known one to which nothing came is read again only once
 * something does.
 */
class LiveFileRead {
	readonly file: LiveRecordFile;
	readonly #abort = new AbortController();
	readonly #client: LiveTranscriptClient;
	readonly #context: TranscriptOpenContext;
	/** Takes the conversation of the record's end once that is read; null while none is awaited. */
	#endRead: ((end: ReadConversation | null) => void) | null = null;
	/** Where the conversation ends, while the record does not tell so itself. */
	#endsAt: TranscriptEnd | null;
	/** The worker's reading of the record; null while there is nothing to read. */
	#handle: TranscriptLiveHandle | null = null;
	readonly #known: ReadConversation | null;
	readonly #listener: LiveTranscriptListener;
	/** How far the worker has read the bytes it was sent. */
	#read = 0;
	/** How far bytes were sent. */
	#sent = 0;
	#size: number;
	readonly #source: AgentConversationSource;
	/** The conversation told last; null before any was. */
	#told: ReadConversation | null = null;
	#wake: (() => void) | null = null;

	constructor(
		client: LiveTranscriptClient,
		file: LiveRecordFile,
		size: number,
		endsAt: TranscriptEnd | null,
		source: AgentConversationSource,
		context: TranscriptOpenContext,
		known: ReadConversation | null,
		listener: LiveTranscriptListener,
	) {
		this.file = file;
		this.#client = client;
		this.#context = context;
		this.#endsAt = endsAt;
		this.#known = known;
		this.#size = size;
		this.#source = source;
		this.#listener = listener;
		// The worker starts while the first bytes are on their way, unless there is nothing to read.
		if (known === null || known.unread > 0 || !this.#standsAs(known)) this.#reader();
		void this.#run();
	}

	/** The conversation told last, or as it was known before; null for neither. */
	get told(): ReadConversation | null {
		return this.#told ?? this.#known;
	}

	update(size: number, endsAt: TranscriptEnd | null): void {
		const ends = !sameEnd(endsAt, this.#endsAt);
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
		this.#handle?.cancel();
		this.#endReadAs(null);
		this.#wakeUp();
	}

	/** Whether nothing came to the record since `known` was read from it. */
	#standsAs(known: ReadConversation): boolean {
		return known.size === this.#size && sameEnd(known.endsAt, this.#endsAt);
	}

	#tell(read: ReadConversation): void {
		this.#told = read;
		this.#listener.conversation(read.conversation, read.unread);
	}

	/** The worker's reading of the record, which starts the first time it is asked for. */
	#reader(): TranscriptLiveHandle {
		this.#handle ??= this.#client.live(
			this.#source,
			this.#context,
			{
				conversation: (read, stage) => {
					if (this.#abort.signal.aborted) return;
					if (stage === 'final') this.#tell({ ...read, unread: 0 });
					else this.#endReadAs({ ...read, unread: 0 });
				},
				failed: () => this.#fail(),
				read: (offset) => {
					this.#read = offset;
					this.#wakeUp();
				},
			},
			this.#known,
		);
		return this.#handle;
	}

	/** Sends the worker the next bytes of the record. */
	#send(bytes: Uint8Array): void {
		const offset = this.#sent;
		this.#sent += bytes.length;
		this.#reader().bytes(offset, bytes, this.#sent >= this.#size, this.#endsAt);
	}

	async #run(): Promise<void> {
		try {
			if (this.#known === null) await this.#showEnd();
			else await this.#showKnown(this.#known);
			await this.#readAll();
		} catch {
			this.#fail();
		}
	}

	/** Shows the `known` conversation, with what came to it since read from where its last turn starts. */
	async #showKnown(known: ReadConversation): Promise<void> {
		if (this.#standsAs(known)) {
			this.#tell(known);
			if (known.unread > 0) return;
			await this.#nextChange();
		}
		const turn = lastTurnStart(known);
		if (turn === null || turn >= this.#size) return;
		// The reader leaves out the line a part starts in, which is the one before.
		const end = await this.#readFrom(Math.max(0, turn - 1));
		const now = end === null ? null : readOn(known, end);
		if (now !== null) this.#tell(now);
	}

	/** Shows the end of a large record, more of it where a part holds too little to show. */
	async #showEnd(): Promise<void> {
		for (const bytes of END_BYTES) {
			const start = this.#size - bytes;
			const end = await this.#readFrom(start);
			if (end === null) return;
			if (!fillsPanel(end.conversation) && bytes !== END_BYTES.at(-1)) continue;
			this.#tell({ ...end, unread: start });
			return;
		}
	}

	/**
	 * Reads the record from `start` to its end as it stands, on its own; null where that is most of it,
	 * and once it is given up.
	 */
	async #readFrom(start: number): Promise<ReadConversation | null> {
		const { signal } = this.#abort;
		if (signal.aborted || this.#size - start > this.#size * END_SHARE) return null;
		const bytes = await this.file.read(start, this.#size, signal);
		if (signal.aborted) return null;
		const end = new Promise<ReadConversation | null>((resolve) => {
			this.#endRead = resolve;
		});
		this.#reader().tail(start, bytes, this.#endsAt);
		return end;
	}

	#endReadAs(end: ReadConversation | null): void {
		const take = this.#endRead;
		this.#endRead = null;
		take?.(end);
	}

	/** Reads all of the record, and what is written to it for as long as it is read. */
	async #readAll(): Promise<void> {
		const { signal } = this.#abort;
		// An empty record still has a conversation to show, which has nothing in it yet.
		if (this.#size === 0 && !signal.aborted) this.#send(new Uint8Array(0));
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
	}

	#nextChange(): Promise<void> {
		if (this.#abort.signal.aborted) return Promise.resolve();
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
 * record is: a large record's end first, or the conversation as it was known before with what came
 * since, then all of it, then each change, until another file takes its place and the reading starts
 * over from what is known by then.
 */
export class LiveTranscript {
	readonly #client: LiveTranscriptClient;
	readonly #context: Omit<TranscriptOpenContext, 'id'>;
	/** The conversation as the window read it before this began; null where it read none. */
	readonly #known: ReadConversation | null;
	readonly #listener: LiveTranscriptListener;
	/** Ends the reads of files beside the record once the conversation is no longer read. */
	readonly #parts = new AbortController();
	#reading: LiveFileRead | null = null;
	readonly #source: AgentConversationSource;
	/** What waits to hear which file holds a `known` conversation's record; null where nothing will. */
	readonly #waiting = new Set<(file: LiveRecordFile | null) => void>();

	constructor(
		client: LiveTranscriptClient,
		source: AgentConversationSource,
		context: Omit<TranscriptOpenContext, 'id'>,
		listener: LiveTranscriptListener,
		known: ReadConversation | null = null,
	) {
		this.#client = client;
		this.#context = context;
		this.#known = known;
		this.#listener = listener;
		this.#source = source;
	}

	/** The conversation as it was read last, for a later reading to go on from; null before any was. */
	read(): ReadConversation | null {
		return this.#reading?.told ?? this.#known;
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
		const known = this.read();
		this.#reading?.stop();
		this.#reading = new LiveFileRead(
			this.#client,
			file,
			size,
			endsAt,
			this.#source,
			{ ...this.#context, id },
			known,
			this.#listener,
		);
		this.#fileIs(file);
	}

	/** Reads content the conversation names by token, from the file it was read from or beside it. */
	async readContent(token: string): Promise<ConversationContent> {
		const file = await this.#file();
		if (file === null) return UNREADABLE;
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
		this.#fileIs(null);
	}

	/** The file the record is in, once it is found where the conversation shows from before already. */
	#file(): Promise<LiveRecordFile | null> {
		if (this.#reading !== null) return Promise.resolve(this.#reading.file);
		if (this.#known === null || this.#parts.signal.aborted) return Promise.resolve(null);
		return new Promise((resolve) => {
			this.#waiting.add(resolve);
		});
	}

	#fileIs(file: LiveRecordFile | null): void {
		for (const resolve of this.#waiting) resolve(file);
		this.#waiting.clear();
	}
}
