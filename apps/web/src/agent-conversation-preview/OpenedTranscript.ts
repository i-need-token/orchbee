import type { CensusEntry } from '../agent-conversation-coverage';
import type { AgentConversation, ConversationTurn } from '../agent-conversation-model';
import type { AgentConversationViewPorts } from '../agent-conversation-view';
import type {
	TranscriptRequestHandle,
	TranscriptSummary,
	TranscriptWorkerClient,
} from '../agent-transcripts';
import type { PreviewReadings, PreviewRecordReading } from './PreviewReadings';
import type { TranscriptLibrary } from './TranscriptLibrary';

/** What the page asks of the application for a message's code and links, whichever conversation shows. */
export type PreviewMessagePorts = Pick<AgentConversationViewPorts, 'highlight' | 'openLink'>;

export type OpenedTranscriptState =
	| { readonly kind: 'none' }
	| { readonly kind: 'failed'; readonly summary: TranscriptSummary }
	| { readonly kind: 'opening'; readonly summary: TranscriptSummary }
	| {
			readonly kind: 'shown';
			readonly summary: TranscriptSummary;
			readonly conversation: AgentConversation;
			/** What the whole record holds by type, once all of it is read. */
			readonly census: readonly CensusEntry[] | null;
			/** How tall the start still being read is guessed to be; null once all of it is read. */
			readonly placeholderHeight: number | null;
			readonly ports: AgentConversationViewPorts;
			/** Tells one opening from the next, each of which shows in a view of its own. */
			readonly opening: number;
	  };

const MEGABYTE = 1024 * 1024;
/** How tall the part of a record still being read is guessed to be, for each megabyte of it. */
const PLACEHOLDER_PIXELS_PER_MEGABYTE = 400;

function recordReading(conversation: AgentConversation, size: number): PreviewRecordReading {
	let turns = 0;
	let entries = 0;
	const count = (turn: ConversationTurn): void => {
		turns += 1;
		entries += turn.items.length + (turn.prompt === null ? 0 : 1);
	};
	for (const entry of conversation.entries) {
		if (entry.kind === 'turn') count(entry);
		else for (const turn of entry.turns) count(turn);
	}
	return { entries, size, turns };
}

/**
 * The conversation the page shows: read from its record on the reader's thread, the end of a large
 * record first and then all of it, and read again on request where reading failed.
 */
export class OpenedTranscript {
	readonly #client: TranscriptWorkerClient;
	readonly #library: TranscriptLibrary;
	readonly #readings: PreviewReadings;
	readonly #messagePorts: PreviewMessagePorts;
	readonly #listeners = new Set<() => void>();
	#request: TranscriptRequestHandle | null = null;
	#openings = 0;
	#state: OpenedTranscriptState = { kind: 'none' };

	constructor(
		client: TranscriptWorkerClient,
		library: TranscriptLibrary,
		readings: PreviewReadings,
		messagePorts: PreviewMessagePorts,
	) {
		this.#client = client;
		this.#library = library;
		this.#readings = readings;
		this.#messagePorts = messagePorts;
	}

	readonly state = (): OpenedTranscriptState => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	open(summary: TranscriptSummary): void {
		const file = this.#library.fileOf(summary.fileId);
		if (file === undefined) return;
		this.#request?.cancel();
		this.#openings += 1;
		const opening = this.#openings;
		const ports: AgentConversationViewPorts = {
			canOpenConversation: () => false,
			highlight: this.#messagePorts.highlight,
			openConversation: () => undefined,
			openLink: this.#messagePorts.openLink,
			readContent: (reference) => this.#client.readContent(file, reference.token),
		};
		this.#set({ kind: 'opening', summary });
		this.#readings.opening();
		const context = {
			id: summary.conversationId,
			title: summary.title,
			workspace: summary.workspace,
		};
		this.#request = this.#client.open(file, summary.source, context, {
			conversation: (conversation, stage, census) => {
				if (stage === 'final') this.#readings.read(recordReading(conversation, file.size));
				this.#set({
					census,
					conversation,
					kind: 'shown',
					opening,
					placeholderHeight:
						stage === 'final'
							? null
							: Math.round((file.size / MEGABYTE) * PLACEHOLDER_PIXELS_PER_MEGABYTE),
					ports,
					summary,
				});
			},
			failed: () => {
				this.#readings.failed();
				this.#set({ kind: 'failed', summary });
			},
			progress: () => undefined,
		});
	}

	retry(): void {
		const state = this.#state;
		if (state.kind === 'failed') this.open(state.summary);
	}

	#set(state: OpenedTranscriptState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
