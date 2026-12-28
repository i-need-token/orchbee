import type { CensusEntry } from '../agent-conversation-coverage';
import type {
	AgentConversation,
	ConversationLink,
	ConversationTurn,
} from '../agent-conversation-model';
import type {
	ConversationForm,
	ConversationFormCount,
	SubagentSibling,
} from '../agent-conversation-policy';
import type {
	AgentConversationViewPorts,
	ConversationOrigin,
	ConversationRevealRequest,
	ConversationRevealTarget,
	ConversationTrail,
} from '../agent-conversation-view';
import type {
	TranscriptRequestHandle,
	TranscriptSummary,
	TranscriptWorkerClient,
} from '../agent-transcripts';
import type { PreviewReadings, PreviewRecordReading } from './PreviewReadings';
import { RecordFeed } from './RecordFeed';
import type { TranscriptLibrary } from './TranscriptLibrary';

/**
 * What the page asks of the application for a message's code and links, and how it writes keys,
 * whichever conversation shows.
 */
export type PreviewMessagePorts = Pick<
	AgentConversationViewPorts,
	| 'copyAddress'
	| 'copyPath'
	| 'highlight'
	| 'openFile'
	| 'openInBrowser'
	| 'openLink'
	| 'revealFile'
	| 'shortcutPlatform'
>;

export type OpenedTranscriptState =
	| { readonly kind: 'none' }
	| { readonly kind: 'failed'; readonly summary: TranscriptSummary }
	| { readonly kind: 'opening'; readonly summary: TranscriptSummary }
	| {
			readonly kind: 'shown';
			readonly summary: TranscriptSummary;
			/** The conversation as read so far, which the same feed gives each time more is read. */
			readonly feed: RecordFeed;
			/** Whether all of the record is read. */
			readonly complete: boolean;
			/** What the whole record holds by type, once all of it is read. */
			readonly census: readonly CensusEntry[] | null;
			/** The forms the view shows of the whole conversation, once they are counted. */
			readonly forms: readonly ConversationFormCount[] | null;
			readonly ports: AgentConversationViewPorts;
			/** Tells one opening from the next, each of which shows in a view of its own. */
			readonly opening: number;
			/** The way back, for a subagent's conversation opened from its card. */
			readonly trail: ConversationTrail | null;
			readonly revealRequest: ConversationRevealRequest | null;
	  };

/**
 * A conversation on the way to the one that shows: the main one first, then each subagent's opened
 * from a card in the one before, which `origin` names until the next one closes.
 */
interface TrailLevel {
	readonly summary: TranscriptSummary;
	readonly name: string | null;
	readonly origin: ConversationOrigin | null;
}

/** Where to go once a conversation shows: an item, or the first example of a form. */
type PendingReveal =
	| { readonly kind: 'form'; readonly form: ConversationForm }
	| { readonly kind: 'target'; readonly target: ConversationRevealTarget };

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
 * record first and then all of it, and read again on request where reading failed. A subagent's
 * conversation opened from its card shows with the way back to the conversations before it.
 */
export class OpenedTranscript {
	readonly #client: TranscriptWorkerClient;
	readonly #library: TranscriptLibrary;
	readonly #readings: PreviewReadings;
	readonly #messagePorts: PreviewMessagePorts;
	readonly #listeners = new Set<() => void>();
	#request: TranscriptRequestHandle | null = null;
	#openings = 0;
	#reveals = 0;
	#levels: readonly TrailLevel[] = [];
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

	/** Shows a conversation from the list, and once it shows, the first example of `form`. */
	open(summary: TranscriptSummary, form: ConversationForm | null = null): void {
		this.#levels = [{ name: null, origin: null, summary }];
		this.#show(summary, form === null ? null : { form, kind: 'form' });
	}

	retry(): void {
		const state = this.#state;
		if (state.kind === 'failed') this.#show(state.summary, null);
	}

	/** Brings a place of the conversation that shows into sight. */
	reveal(target: ConversationRevealTarget): void {
		const state = this.#state;
		if (state.kind !== 'shown') return;
		this.#reveals += 1;
		this.#set({ ...state, revealRequest: { serial: this.#reveals, target } });
	}

	#summaryOf(link: ConversationLink): TranscriptSummary | undefined {
		return this.#library.state().summaries.find(({ conversationId }) => conversationId === link.id);
	}

	#openConversation(link: ConversationLink, origin: ConversationOrigin): void {
		const summary = this.#summaryOf(link);
		const levels = this.#levels;
		const current = levels.at(-1);
		if (summary === undefined || current === undefined) return;
		this.#levels = [
			...levels.slice(0, -1),
			{ ...current, origin },
			{ name: origin.name, origin: null, summary },
		];
		this.#show(summary, null);
	}

	/** Goes back to a conversation on the way here: to `itemId`, else to the card it was left by. */
	#back(index: number, itemId: string | null = null): void {
		const level = this.#levels[index];
		if (level === undefined) return;
		this.#levels = [...this.#levels.slice(0, index), { ...level, origin: null }];
		const shown = itemId ?? level.origin?.itemId ?? null;
		this.#show(
			level.summary,
			shown === null ? null : { kind: 'target', target: { itemId: shown, kind: 'item' } },
		);
	}

	#switchTo(sibling: SubagentSibling): void {
		const levels = this.#levels;
		const parent = levels.at(-2);
		const origin = parent?.origin ?? null;
		const summary = sibling.link === null ? undefined : this.#summaryOf(sibling.link);
		if (parent === undefined || origin === null || summary === undefined) return;
		this.#levels = [
			...levels.slice(0, -2),
			{ ...parent, origin: { ...origin, itemId: sibling.stepId, name: sibling.name } },
			{ name: sibling.name, origin: null, summary },
		];
		this.#show(summary, null);
	}

	#trail(): ConversationTrail | null {
		const levels = this.#levels;
		const current = levels.at(-1);
		const origin = levels.at(-2)?.origin;
		if (current === undefined || origin === undefined || origin === null) return null;
		return {
			ancestors: levels.slice(0, -1).map((level, index) => ({
				back: () => this.#back(index),
				name: level.name,
			})),
			name: current.name,
			reveal: (itemId) => this.#back(0, itemId),
			siblings: origin.siblings,
			stepId: origin.itemId,
			switchTo: (sibling) => this.#switchTo(sibling),
		};
	}

	/** Reads a conversation a card links to, all of it, for what the card shows of it. */
	#followConversation(
		link: ConversationLink,
		read: (conversation: AgentConversation | null) => void,
	): () => void {
		const summary = this.#summaryOf(link);
		const file = summary === undefined ? undefined : this.#library.fileOf(summary.fileId);
		if (summary === undefined || file === undefined) {
			read(null);
			return () => undefined;
		}
		const context = {
			id: summary.conversationId,
			title: summary.title,
			workspace: summary.workspace,
		};
		// A picked file does not grow, so what it holds is read once.
		const request = this.#client.open(file, summary.source, context, {
			conversation: (conversation, stage) => {
				if (stage === 'final') read(conversation);
			},
			failed: () => read(null),
			progress: () => undefined,
		});
		return () => request.cancel();
	}

	#show(summary: TranscriptSummary, pending: PendingReveal | null): void {
		const file = this.#library.fileOf(summary.fileId);
		if (file === undefined) return;
		this.#request?.cancel();
		this.#openings += 1;
		const opening = this.#openings;
		/** What the record's lines are read from: the record, or its content where it is compressed. */
		let lines = file;
		const ports: AgentConversationViewPorts = {
			canOpenConversation: (link) => this.#summaryOf(link) !== undefined,
			copyAddress: this.#messagePorts.copyAddress,
			copyPath: this.#messagePorts.copyPath,
			highlight: this.#messagePorts.highlight,
			followConversation: (link, read) => this.#followConversation(link, read),
			openConversation: (link, origin) => this.#openConversation(link, origin),
			openFile: this.#messagePorts.openFile,
			openInBrowser: this.#messagePorts.openInBrowser,
			openLink: this.#messagePorts.openLink,
			readContent: (reference) => this.#client.readContent(lines, reference.token),
			revealFile: this.#messagePorts.revealFile,
			shortcutPlatform: this.#messagePorts.shortcutPlatform,
		};
		const trail = this.#trail();
		let revealRequest: ConversationRevealRequest | null = null;
		const request = (target: ConversationRevealTarget): ConversationRevealRequest => {
			this.#reveals += 1;
			return { serial: this.#reveals, target };
		};
		if (pending?.kind === 'target') revealRequest = request(pending.target);
		this.#set({ kind: 'opening', summary });
		this.#readings.opening();
		const context = {
			id: summary.conversationId,
			title: summary.title,
			workspace: summary.workspace,
		};
		let feed: RecordFeed | null = null;
		this.#request = this.#client.open(file, summary.source, context, {
			conversation: (conversation, stage, census) => {
				const complete = stage === 'final';
				if (complete) this.#readings.read(recordReading(conversation, lines.size));
				const placeholderHeight = complete
					? null
					: Math.round((lines.size / MEGABYTE) * PLACEHOLDER_PIXELS_PER_MEGABYTE);
				if (feed === null) feed = new RecordFeed(conversation, placeholderHeight);
				else feed.show(conversation, placeholderHeight);
				this.#set({
					census,
					complete,
					feed,
					forms: null,
					kind: 'shown',
					opening,
					ports,
					revealRequest,
					summary,
					trail,
				});
			},
			failed: () => {
				this.#readings.failed();
				this.#set({ kind: 'failed', summary });
			},
			forms: (forms) => {
				const state = this.#state;
				if (state.kind !== 'shown' || state.opening !== opening) return;
				const place =
					pending?.kind === 'form'
						? forms.find(({ form }) => form === pending.form)?.examples[0]
						: undefined;
				if (place !== undefined) revealRequest = request({ kind: 'place', place });
				this.#set({ ...state, forms, revealRequest });
			},
			progress: () => undefined,
			unpacked: (unpacked) => {
				lines = unpacked;
			},
		});
	}

	#set(state: OpenedTranscriptState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
