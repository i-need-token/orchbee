import type { CensusEntry } from '../agent-conversation-coverage';
import type { ConversationFormCount } from '../agent-conversation-policy';
import type {
	AgentConversation,
	AgentConversationSource,
	ConversationContent,
	ConversationEntry,
} from '../agent-conversation-model';
import { ConversationPieceAssembler } from './conversation-pieces';
import type {
	ConversationStage,
	PickedTranscriptFile,
	TranscriptOpenContext,
	TranscriptRead,
	TranscriptRequest,
	TranscriptResponse,
} from './transcript-protocol';
import type { TranscriptEnd } from './transcript-reader';
import type { TranscriptSummary } from './transcript-summaries';

/** A request in progress, which its caller can give up. */
export interface TranscriptRequestHandle {
	cancel(): void;
}

export interface TranscriptSummaryListener {
	summaries(summaries: readonly TranscriptSummary[], done: number, total: number): void;
	failed(message: string): void;
}

export interface TranscriptOpenListener {
	/** `census` counts what the whole record holds, once the final stage read all of it. */
	conversation(
		conversation: AgentConversation,
		stage: ConversationStage,
		census: readonly CensusEntry[] | null,
	): void;
	progress(read: number, total: number): void;
	failed(message: string): void;
	/** The forms the view shows of the whole conversation, after its final stage; only where asked for. */
	forms?(forms: readonly ConversationFormCount[]): void;
	/**
	 * A compressed record's content, unpacked before the conversation arrives, which reads of the
	 * conversation's content take in the record's place.
	 */
	unpacked?(file: File): void;
}

/** A conversation read from a record that grows, and how far, with the digest of each of its entries. */
export interface LiveReadConversation extends TranscriptRead {
	readonly conversation: AgentConversation;
	readonly digests: readonly string[];
}

export interface TranscriptLiveListener {
	/** The conversation as read so far: `provisional` from the record's end only, else all of it. */
	conversation(read: LiveReadConversation, stage: ConversationStage): void;
	/** How far into the record the reader has read the bytes it was sent. */
	read(offset: number): void;
	failed(message: string): void;
}

/**
 * A growing record a worker reads as its bytes arrive, until it is cancelled. Each time it takes where
 * the conversation ends too, while the record does not tell so itself.
 */
export interface TranscriptLiveHandle extends TranscriptRequestHandle {
	/** The end of a large record, which shows first while the rest is read. */
	tail(offset: number, bytes: Uint8Array, endsAt: TranscriptEnd | null): void;
	/** The next bytes from the record's start; `caughtUp` once they reach its end as it stands. */
	bytes(offset: number, bytes: Uint8Array, caughtUp: boolean, endsAt: TranscriptEnd | null): void;
}

/** What a whole record holds by type, and the forms the view shows of it. */
interface RecordCount {
	readonly census: readonly CensusEntry[];
	readonly forms: readonly ConversationFormCount[];
}

/**
 * Reads transcripts on a worker thread, so that a file of hundreds of megabytes never holds up the
 * page: lists summarize their first and last lines, and an opened conversation arrives in pieces.
 */
export class TranscriptWorkerClient {
	readonly #worker: Worker;
	readonly #handlers = new Map<number, (response: TranscriptResponse) => void>();
	#nextRequest = 1;

	constructor() {
		this.#worker = new Worker(new URL('./transcript-worker.ts', import.meta.url), {
			name: 'agent-transcripts',
			type: 'module',
		});
		this.#worker.addEventListener('message', this.#receive);
	}

	summarize(
		files: readonly PickedTranscriptFile[],
		listener: TranscriptSummaryListener,
	): TranscriptRequestHandle {
		const requestId = this.#nextRequest++;
		this.#handlers.set(requestId, (response) => {
			if (response.kind === 'summaries') {
				listener.summaries(response.summaries, response.done, response.total);
				if (response.done >= response.total) this.#handlers.delete(requestId);
			} else if (response.kind === 'failed') {
				this.#handlers.delete(requestId);
				listener.failed(response.message);
			}
		});
		this.#send({ files, kind: 'summarize', requestId });
		return { cancel: () => this.#cancel(requestId) };
	}

	open(
		file: File,
		source: AgentConversationSource,
		context: TranscriptOpenContext,
		listener: TranscriptOpenListener,
	): TranscriptRequestHandle {
		const requestId = this.#nextRequest++;
		let assembler: ConversationPieceAssembler | null = null;
		const forms = listener.forms !== undefined;
		this.#handlers.set(requestId, (response) => {
			switch (response.kind) {
				case 'conversation-start':
					assembler = new ConversationPieceAssembler(response.header);
					return;
				case 'conversation-pieces':
					assembler?.add(response.pieces);
					return;
				case 'conversation-end': {
					const finished = assembler?.finish();
					assembler = null;
					if (response.stage === 'final' && !forms) this.#handlers.delete(requestId);
					if (finished !== undefined) {
						listener.conversation(finished, response.stage, response.census);
					}
					return;
				}
				case 'forms':
					this.#handlers.delete(requestId);
					listener.forms?.(response.forms);
					return;
				case 'progress':
					listener.progress(response.read, response.total);
					return;
				case 'unpacked':
					listener.unpacked?.(response.file);
					return;
				case 'failed':
					this.#handlers.delete(requestId);
					listener.failed(response.message);
					return;
				default:
			}
		});
		this.#send({ context, file, forms, kind: 'open', requestId, source });
		return { cancel: () => this.#cancel(requestId) };
	}

	/**
	 * Reads a record that grows, from bytes its caller fetches wherever the record is: the
	 * conversation goes out again as more arrive, with only the entries that changed. Those the page
	 * holds of it already, as `known` from before, stay the same objects where they still stand.
	 */
	live(
		source: AgentConversationSource,
		context: TranscriptOpenContext,
		listener: TranscriptLiveListener,
		known: Pick<LiveReadConversation, 'conversation' | 'digests'> | null = null,
	): TranscriptLiveHandle {
		const requestId = this.#nextRequest++;
		let assembler: ConversationPieceAssembler | null = null;
		let held: readonly ConversationEntry[] = known?.conversation.entries ?? [];
		this.#handlers.set(requestId, (response) => {
			switch (response.kind) {
				case 'conversation-start':
					assembler = new ConversationPieceAssembler(response.header, held);
					return;
				case 'conversation-pieces':
					assembler?.add(response.pieces);
					return;
				case 'conversation-end': {
					const finished = assembler?.finish();
					assembler = null;
					const { digests, read, stage } = response;
					if (finished === undefined || read === null) return;
					// The whole of a record may hold what its end alone showed, and what was known before.
					held = stage === 'final' ? finished.entries : [...held, ...finished.entries];
					listener.conversation({ ...read, conversation: finished, digests }, stage);
					return;
				}
				case 'live-read':
					listener.read(response.offset);
					return;
				case 'failed':
					this.#handlers.delete(requestId);
					listener.failed(response.message);
					return;
				default:
			}
		});
		this.#send({
			context,
			held: known?.digests ?? [],
			kind: 'live-open',
			requestId,
			source,
		});
		return {
			bytes: (offset, bytes, caughtUp, endsAt) => {
				this.#sendBytes({ bytes, caughtUp, endsAt, kind: 'live-bytes', offset, requestId });
			},
			cancel: () => this.#cancel(requestId),
			tail: (offset, bytes, endsAt) => {
				this.#sendBytes({ bytes, endsAt, kind: 'live-tail', offset, requestId });
			},
		};
	}

	/** Counts what a whole record holds, without sending its conversation; null where it failed. */
	census(
		file: File,
		source: AgentConversationSource,
		done: (count: RecordCount | null) => void,
	): TranscriptRequestHandle {
		const requestId = this.#nextRequest++;
		this.#handlers.set(requestId, (response) => {
			if (response.kind === 'census') done({ census: response.census, forms: response.forms });
			else if (response.kind === 'failed') done(null);
			else return;
			this.#handlers.delete(requestId);
		});
		this.#send({ file, kind: 'census', requestId, source });
		return { cancel: () => this.#cancel(requestId) };
	}

	/** Reads content a conversation of `file` names by token. */
	readContent(file: Blob, token: string): Promise<ConversationContent> {
		const requestId = this.#nextRequest++;
		return new Promise((resolve) => {
			this.#handlers.set(requestId, (response) => {
				if (response.kind === 'content') resolve(response.result);
				else if (response.kind === 'failed') resolve({ kind: 'unreadable' });
				else return;
				this.#handlers.delete(requestId);
			});
			this.#send({ file, kind: 'read-content', requestId, token });
		});
	}

	dispose(): void {
		this.#handlers.clear();
		this.#worker.removeEventListener('message', this.#receive);
		this.#worker.terminate();
	}

	#send(request: TranscriptRequest): void {
		this.#worker.postMessage(request);
	}

	/** Passes a piece of a record to the worker, which takes its buffer over where it holds only that. */
	#sendBytes(request: Extract<TranscriptRequest, { readonly bytes: Uint8Array }>): void {
		const { buffer, byteLength, byteOffset } = request.bytes;
		if (buffer instanceof ArrayBuffer && byteOffset === 0 && byteLength === buffer.byteLength) {
			this.#worker.postMessage(request, [buffer]);
		} else {
			this.#worker.postMessage(request);
		}
	}

	#cancel(requestId: number): void {
		if (!this.#handlers.delete(requestId)) return;
		this.#send({ kind: 'cancel', requestId });
	}

	// The worker is this module's own, so its messages carry the protocol's shape.
	readonly #receive = (event: MessageEvent<TranscriptResponse>): void => {
		this.#handlers.get(event.data.requestId)?.(event.data);
	};
}
