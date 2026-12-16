import type { agentConversationPreviewMessages } from '@orchbee/i18n';

/** How long a word on a press stays, as long as the Workbench keeps its own. */
const SHOWN_MILLISECONDS = 4_000;

type PreviewNoticeMessage =
	(typeof agentConversationPreviewMessages)[keyof typeof agentConversationPreviewMessages];

/**
 * What the page says for a few seconds about a press it cannot carry out, such as choosing a link to
 * a file, so the press never reads as nothing happened. A new word takes the place of the one shown
 * and starts its time again.
 */
export class PreviewNotice {
	readonly #view: Window;
	readonly #listeners = new Set<() => void>();
	#message: PreviewNoticeMessage | null = null;
	#timer: number | null = null;

	constructor(view: Window) {
		this.#view = view;
	}

	readonly message = (): PreviewNoticeMessage | null => this.#message;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	say(message: PreviewNoticeMessage): void {
		this.stop();
		this.#timer = this.#view.setTimeout(() => {
			this.#timer = null;
			this.#show(null);
		}, SHOWN_MILLISECONDS);
		this.#show(message);
	}

	/** Lets the word shown go without taking it away, as the page does when it leaves. */
	stop(): void {
		if (this.#timer !== null) this.#view.clearTimeout(this.#timer);
		this.#timer = null;
	}

	#show(message: PreviewNoticeMessage | null): void {
		if (message === this.#message) return;
		this.#message = message;
		for (const listener of this.#listeners) listener();
	}
}
