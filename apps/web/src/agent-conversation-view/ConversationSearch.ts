import type {
	AgentConversation,
	ConversationItem,
	ConversationText,
	ConversationTurn,
} from '../agent-conversation-model';
import { foldFindText } from '../markdown-preview';

/** One place find found: in an item of a turn, which of the item's texts, and where in it. */
export interface ConversationHit {
	readonly turnId: string;
	readonly itemId: string;
	/** Which of the item's searched texts holds it, in the order its row shows them. */
	readonly field: number;
	/** Where it starts in that text, in UTF-16 code units. */
	readonly offset: number;
}

/** What find found so far of one query in one conversation. */
export interface ConversationSearchState {
	readonly query: string;
	/** Whether it also searches what commands printed and the Agent's thinking. */
	readonly outputs: boolean;
	/** In the conversation's order. */
	readonly hits: readonly ConversationHit[];
	/** The first hit in or after the turn the search started from; `hits.length` for none. */
	readonly ahead: number;
	/** Whether all of the conversation is searched. */
	readonly done: boolean;
}

/** Where a search starts, and whether it says how far it got as it goes. */
interface SearchOptions {
	/** The index among the conversation's turns of the one to search first, as the one in sight. */
	readonly from: number;
	/** Keeps what the search before found until this one is done, as when the conversation grew. */
	readonly quiet: boolean;
}

/** How long one slice of searching holds up the page, in milliseconds. */
const SLICE_MS = 6;
/** How often a search under way says how far it got, in milliseconds. */
const PROGRESS_MS = 150;
/** Keys of a request's or a question's record that name no text a person reads. */
const UNREAD_KEYS: ReadonlySet<string> = new Set([
	'id',
	'kind',
	'mediaType',
	'reference',
	'stepId',
	'token',
]);

const IDLE: ConversationSearchState = {
	ahead: 0,
	done: true,
	hits: [],
	outputs: false,
	query: '',
};

/** The text a source holds at hand: all of it, or its start and end where the rest is read later. */
function textOf(text: ConversationText | null): string | null {
	if (text === null) return null;
	if (text.kind === 'inline') return text.text;
	return text.tail === null ? text.preview : `${text.preview}\n${text.tail}`;
}

/** Every string a record holds that a person reads, in order. */
function readStrings(value: unknown, into: string[]): void {
	if (typeof value === 'string') {
		into.push(value);
		return;
	}
	if (typeof value !== 'object' || value === null) return;
	if (Array.isArray(value)) {
		for (const entry of value) readStrings(entry, into);
		return;
	}
	for (const [key, entry] of Object.entries(value)) {
		if (!UNREAD_KEYS.has(key)) readStrings(entry, into);
	}
}

/**
 * The texts of an item find searches, in the order its row shows them: what the person and the
 * Agent wrote, the objects of a step, questions and their answers, and plans; with `outputs`, also
 * what a step gave back and the Agent's thinking.
 */
function searchedTexts(item: ConversationItem, outputs: boolean): (string | null)[] {
	switch (item.kind) {
		case 'user-message':
		case 'assistant-message':
		case 'notice':
		case 'error':
		case 'plan':
			return [textOf(item.text)];
		case 'thinking':
			return outputs ? [textOf(item.text)] : [];
		case 'tool': {
			// A command the Agent described is named by its description, and shows only in its box.
			const texts: (string | null)[] = [
				item.command?.description ?? item.subject,
				item.command?.commandLine ?? null,
			];
			for (const change of item.changes) texts.push(change.path);
			texts.push(item.message === null ? null : textOf(item.message.text));
			if (outputs) texts.push(textOf(item.output));
			return texts;
		}
		case 'asked':
		case 'request': {
			const strings: string[] = [];
			readStrings(item, strings);
			return strings;
		}
	}
}

/** Runs `work` soon, after the page has had its turn; returns what cancels it. */
function soon(work: () => void): () => void {
	const handle = setTimeout(work, 0);
	return () => clearTimeout(handle);
}

/**
 * Finds a text in a conversation's data rather than on screen, since most of a long conversation is
 * never drawn: whatever the case and the accents, as find in a Markdown preview compares, in the
 * person's messages, the Agent's answers and what it said on the way, the objects of its steps,
 * questions and answers, and plans, and with `outputs` in what steps gave back and the Agent's
 * thinking. A long conversation is searched a slice at a time, so typing in the find box never
 * waits, and listeners hear how far it got as it goes.
 */
export class ConversationSearch {
	readonly #listeners = new Set<() => void>();
	#state: ConversationSearchState = IDLE;
	#cancel: (() => void) | null = null;

	readonly state = (): ConversationSearchState => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/**
	 * Searches `conversation` for `query` afresh, in place of the search before: from the turn
	 * `options.from` to the end first, then from the start, so what is near shows first.
	 */
	search(
		conversation: AgentConversation,
		query: string,
		outputs: boolean,
		{ from, quiet }: SearchOptions,
	): void {
		this.stop();
		const needle = foldFindText(query);
		if (needle === '') {
			this.#set({ ahead: 0, done: true, hits: [], outputs, query });
			return;
		}
		const turns: ConversationTurn[] = [];
		for (const entry of conversation.entries) if (entry.kind === 'turn') turns.push(entry);
		const start = Math.max(0, Math.min(from, turns.length));
		const before: ConversationHit[] = [];
		const ahead: ConversationHit[] = [];
		// Where the search is: how many turns it went through, from `start` on and around, and the
		// turn's prompt (-1) or one of its items.
		let passed = 0;
		let itemAt = -1;
		let told = performance.now();
		const slice = (): void => {
			this.#cancel = null;
			const end = performance.now() + SLICE_MS;
			while (passed < turns.length && performance.now() < end) {
				const index = (start + passed) % turns.length;
				const turn = turns[index];
				const item = itemAt < 0 ? turn?.prompt : turn?.items[itemAt];
				if (turn === undefined || (itemAt >= 0 && item === undefined)) {
					passed += 1;
					itemAt = -1;
					continue;
				}
				itemAt += 1;
				if (item !== undefined && item !== null) {
					searchItem(turn.id, item, needle, outputs, index < start ? before : ahead);
				}
			}
			const done = passed >= turns.length;
			const now = performance.now();
			if (done || (!quiet && now - told >= PROGRESS_MS)) {
				told = now;
				this.#set({ ahead: before.length, done, hits: [...before, ...ahead], outputs, query });
			}
			if (!done) this.#cancel = soon(slice);
		};
		if (!quiet) this.#set({ ahead: 0, done: false, hits: [], outputs, query });
		this.#cancel = soon(slice);
	}

	/** Stops the search under way, which keeps what it found so far. */
	stop(): void {
		this.#cancel?.();
		this.#cancel = null;
	}

	/** Forgets the search, as when find closes. */
	clear(): void {
		this.stop();
		this.#set(IDLE);
	}

	#set(state: ConversationSearchState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}

function searchItem(
	turnId: string,
	item: ConversationItem,
	needle: string,
	outputs: boolean,
	hits: ConversationHit[],
): void {
	searchedTexts(item, outputs).forEach((text, field) => {
		if (text === null || text.length < needle.length) return;
		const folded = foldFindText(text);
		for (
			let at = folded.indexOf(needle);
			at >= 0;
			at = folded.indexOf(needle, at + needle.length)
		) {
			hits.push({ field, itemId: item.id, offset: at, turnId });
		}
	});
}
