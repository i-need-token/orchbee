import type { ConversationViewKeep, ConversationViewMemory } from '../agent-conversation-view';

/**
 * Where the views of a subagent's conversation keep where the person reads it, for as long as it
 * shows in the place of the conversation it was opened from.
 */
export class SubagentViewKeep implements ConversationViewKeep {
	#memory: ConversationViewMemory | null = null;

	remembered(make: () => ConversationViewMemory): ConversationViewMemory {
		this.#memory ??= make();
		return this.#memory;
	}

	/** The entry the person reads further up in the conversation; null where they read at its end. */
	reads(): string | null {
		return this.#memory?.reads() ?? null;
	}
}
