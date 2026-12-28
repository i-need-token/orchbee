import type {
	ConversationStatusLineLook,
	ConversationStatusLineShown,
} from './agent-conversation-view-ports';

/**
 * How the person has the status line under one view's input box shown, open at first, where the view
 * is given no look to share. It lasts while the view shows; nothing stores it.
 */
export class StatusLineLook implements ConversationStatusLineLook {
	readonly #listeners = new Set<() => void>();
	#shown: ConversationStatusLineShown = { folded: false, hidden: false };

	readonly current = (): ConversationStatusLineShown => this.#shown;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly show = (shown: ConversationStatusLineShown): void => {
		this.#shown = shown;
		for (const listener of this.#listeners) listener();
	};
}
