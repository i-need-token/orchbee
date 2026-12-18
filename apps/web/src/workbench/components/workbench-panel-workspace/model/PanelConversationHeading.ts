import type { ConversationHeading } from '../../../../agent-conversation-view';

/**
 * What names the conversation one Panel shows in its main terminal's place and the ways from it, as
 * the conversation view tells them, for the Panel's header to show; null while no view shows. It is
 * this window's alone and lasts only as long as the view: nothing stores it or sends it on.
 */
export class PanelConversationHeading {
	readonly #listeners = new Set<() => void>();
	#heading: ConversationHeading | null = null;

	readonly current = (): ConversationHeading | null => this.#heading;

	readonly show = (heading: ConversationHeading | null): void => {
		if (heading === this.#heading) return;
		this.#heading = heading;
		for (const listener of this.#listeners) listener();
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};
}
