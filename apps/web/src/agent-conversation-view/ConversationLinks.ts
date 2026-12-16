import type { AgentConversation, ConversationLink } from '../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	latestSteps,
	startedSubagents,
	type StepPresentation,
} from '../agent-conversation-policy';

/** What a subagent's card shows of its own conversation: its last steps, and the subagents it started. */
interface LinkedConversationSummary {
	readonly latest: readonly StepPresentation[];
	readonly started: number;
}

/** How what a card shows of a linked conversation stands. */
export type LinkedConversationState =
	| { readonly kind: 'idle' }
	| { readonly kind: 'reading' }
	| { readonly kind: 'read'; readonly summary: LinkedConversationSummary }
	| { readonly kind: 'unreadable' };

const IDLE: LinkedConversationState = { kind: 'idle' };
const READING: LinkedConversationState = { kind: 'reading' };
const UNREADABLE: LinkedConversationState = { kind: 'unreadable' };

/**
 * The conversations a view's cards link to, as subagents' are, read once a card that shows them
 * opens. Only what the card shows of each is kept, not the conversation, so that a view of many
 * subagents holds little; one that could not be read is tried again when a card asks again.
 */
export class ConversationLinks {
	readonly #read: (link: ConversationLink) => Promise<AgentConversation | null>;
	readonly #states = new Map<string, LinkedConversationState>();
	readonly #listeners = new Map<string, Set<() => void>>();

	constructor(read: (link: ConversationLink) => Promise<AgentConversation | null>) {
		this.#read = read;
	}

	state(id: string): LinkedConversationState {
		return this.#states.get(id) ?? IDLE;
	}

	load(link: ConversationLink): void {
		const state = this.#states.get(link.id);
		if (state !== undefined && state.kind !== 'unreadable') return;
		this.#set(link.id, READING);
		this.#read(link).then(
			(conversation) => {
				this.#set(
					link.id,
					conversation === null
						? UNREADABLE
						: {
								kind: 'read',
								summary: {
									latest: latestSteps(conversation, CONVERSATION_LIMITS.subagentSteps),
									started: startedSubagents(conversation),
								},
							},
				);
			},
			() => this.#set(link.id, UNREADABLE),
		);
	}

	subscribe(id: string, listener: () => void): () => void {
		let listeners = this.#listeners.get(id);
		if (listeners === undefined) {
			listeners = new Set();
			this.#listeners.set(id, listeners);
		}
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
			if (listeners.size === 0 && this.#listeners.get(id) === listeners) this.#listeners.delete(id);
		};
	}

	#set(id: string, state: LinkedConversationState): void {
		this.#states.set(id, state);
		for (const listener of this.#listeners.get(id) ?? []) listener();
	}
}
