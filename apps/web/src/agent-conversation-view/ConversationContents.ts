import {
	contentLength,
	type ConversationContent,
	type ConversationContentReference,
} from '../agent-conversation-model';

/** How the content a reference names stands in the view. */
export type ConversationContentState =
	| ConversationContent
	| { readonly kind: 'idle' }
	| { readonly kind: 'loading' };

const IDLE: ConversationContentState = { kind: 'idle' };
const LOADING: ConversationContentState = { kind: 'loading' };
const UNREADABLE: ConversationContentState = { kind: 'unreadable' };

/**
 * How much it read the view keeps, by `contentLength`, before it lets go of what showed least
 * recently and shows nowhere now: a few screenshots, or many long outputs.
 */
const BUDGET = 8 * 1024 * 1024;

function lengthOf(state: ConversationContentState | undefined): number {
	if (state === undefined || state.kind === 'idle' || state.kind === 'loading') return 0;
	return contentLength(state);
}

/**
 * The content a conversation's references name, read once when a row asks and kept for the rows that
 * show it again, as an image scrolled back into sight or an output someone opened in full. It starts
 * with what the view before had in sight.
 */
export class ConversationContents {
	readonly #read: (reference: ConversationContentReference) => Promise<ConversationContent>;
	/** In the order they were last asked for, the least recent first. */
	readonly #states = new Map<string, ConversationContentState>();
	readonly #listeners = new Map<string, Set<() => void>>();
	#size = 0;

	constructor(
		read: (reference: ConversationContentReference) => Promise<ConversationContent>,
		before?: ReadonlyMap<string, ConversationContent>,
	) {
		this.#read = read;
		for (const [token, content] of before ?? []) this.#set(token, content);
	}

	state(token: string): ConversationContentState {
		return this.#states.get(token) ?? IDLE;
	}

	/** Reads the content unless it is read or being read; content that could not be read is tried again. */
	load(reference: ConversationContentReference): void {
		const { token } = reference;
		const state = this.#states.get(token);
		if (state !== undefined && state.kind !== 'unreadable') {
			this.#states.delete(token);
			this.#states.set(token, state);
			return;
		}
		this.#set(token, LOADING);
		this.#read(reference).then(
			(content) => this.#set(token, content),
			() => this.#set(token, UNREADABLE),
		);
	}

	subscribe(token: string, listener: () => void): () => void {
		let listeners = this.#listeners.get(token);
		if (listeners === undefined) {
			listeners = new Set();
			this.#listeners.set(token, listeners);
		}
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
			if (listeners.size === 0 && this.#listeners.get(token) === listeners) {
				this.#listeners.delete(token);
			}
		};
	}

	/** What shows now of the content, as far as it is read. */
	inSight(): ReadonlyMap<string, ConversationContent> {
		const shown = new Map<string, ConversationContent>();
		for (const token of this.#listeners.keys()) {
			const state = this.#states.get(token);
			if (state?.kind === 'picture' || state?.kind === 'read') shown.set(token, state);
		}
		return shown;
	}

	#set(token: string, state: ConversationContentState): void {
		this.#size += lengthOf(state) - lengthOf(this.#states.get(token));
		this.#states.delete(token);
		this.#states.set(token, state);
		this.#release();
		for (const listener of this.#listeners.get(token) ?? []) listener();
	}

	/** Lets go of the least recent content that shows nowhere, until what is kept fits the budget. */
	#release(): void {
		for (const [token, state] of this.#states) {
			if (this.#size <= BUDGET) return;
			const length = lengthOf(state);
			if (length === 0 || this.#listeners.has(token)) continue;
			this.#states.delete(token);
			this.#size -= length;
		}
	}
}
