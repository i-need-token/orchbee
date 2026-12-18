import type { ConversationSnapshot } from '../../../../../../../../../../agent-conversation-view';

/**
 * What the view of a new conversation's page reads: the snapshot the page built last, which the view
 * hears of as it changes.
 */
export class StartFeed {
	readonly #listeners = new Set<() => void>();
	#snapshot: ConversationSnapshot;

	constructor(snapshot: ConversationSnapshot) {
		this.#snapshot = snapshot;
	}

	readonly current = (): ConversationSnapshot => this.#snapshot;

	readonly now = (): number => Date.now();

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	show(snapshot: ConversationSnapshot): void {
		if (snapshot === this.#snapshot) return;
		this.#snapshot = snapshot;
		for (const listener of this.#listeners) listener();
	}
}
