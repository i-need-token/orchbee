import type { AgentConversation } from '../agent-conversation-model';
import {
	recordedSnapshot,
	type ConversationActions,
	type ConversationFeed,
	type ConversationSnapshot,
} from '../agent-conversation-view';

/**
 * A record's conversation as its view takes it: the end of a large record first, then all of it. A
 * record tells nothing of what its Agent does now, so its time is the clock's.
 */
export class RecordFeed implements ConversationFeed {
	readonly #listeners = new Set<() => void>();
	#snapshot: ConversationSnapshot;

	constructor(conversation: AgentConversation, placeholderHeight: number | null) {
		this.#snapshot = recordedSnapshot(conversation, null, placeholderHeight);
	}

	/** A record takes nothing from the person. */
	readonly actions: Partial<ConversationActions> = {};

	readonly current = (): ConversationSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly now = (): number => Date.now();

	/** More of the record is read: `placeholderHeight` stands for what is still to read, null for none. */
	show(conversation: AgentConversation, placeholderHeight: number | null): void {
		this.#snapshot = recordedSnapshot(conversation, null, placeholderHeight);
		for (const listener of this.#listeners) listener();
	}
}
