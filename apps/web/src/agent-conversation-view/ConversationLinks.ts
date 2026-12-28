import type { ConversationLink } from '../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	latestSteps,
	startedSubagents,
	type StepPresentation,
} from '../agent-conversation-policy';
import type { AgentConversationViewPorts } from './agent-conversation-view-ports';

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

const READING: LinkedConversationState = { kind: 'reading' };
const UNREADABLE: LinkedConversationState = { kind: 'unreadable' };

/** One conversation some open card shows: what those cards are told by, and what ends its follow. */
interface LinkedFollow {
	readonly listeners: Set<() => void>;
	readonly stop: () => void;
}

/**
 * The conversations a view's cards link to, as subagents' are, each followed while a card that shows
 * it is open. Only what the card shows of each is kept, not the conversation, so that a view of many
 * subagents holds little: a card opened again shows that until more is read, as does one that was
 * open as the view before went, and one whose conversation could not be read tries again.
 */
export class ConversationLinks {
	readonly #follow: AgentConversationViewPorts['followConversation'];
	readonly #follows = new Map<string, LinkedFollow>();
	readonly #states: Map<string, LinkedConversationState>;

	constructor(
		follow: AgentConversationViewPorts['followConversation'],
		before?: ReadonlyMap<string, LinkedConversationState>,
	) {
		this.#follow = follow;
		this.#states = new Map(before);
	}

	state(id: string): LinkedConversationState {
		return this.#states.get(id) ?? READING;
	}

	/** Follows the conversation for a card that shows it, until what this returns is called. */
	subscribe(link: ConversationLink, listener: () => void): () => void {
		const { id } = link;
		const follow = this.#follows.get(id) ?? this.#start(link);
		follow.listeners.add(listener);
		return () => {
			follow.listeners.delete(listener);
			if (follow.listeners.size > 0 || this.#follows.get(id) !== follow) return;
			this.#follows.delete(id);
			follow.stop();
		};
	}

	/** What the cards that are open now show, as far as it is read. */
	inSight(): ReadonlyMap<string, LinkedConversationState> {
		const shown = new Map<string, LinkedConversationState>();
		for (const id of this.#follows.keys()) {
			const state = this.state(id);
			if (state.kind === 'read') shown.set(id, state);
		}
		return shown;
	}

	#start(link: ConversationLink): LinkedFollow {
		const { id } = link;
		if (this.state(id).kind === 'unreadable') this.#states.delete(id);
		const listeners = new Set<() => void>();
		const stop = this.#follow(link, (conversation) => {
			this.#states.set(
				id,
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
			for (const listener of listeners) listener();
		});
		const follow = { listeners, stop };
		this.#follows.set(id, follow);
		return follow;
	}
}
