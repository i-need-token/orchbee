import type { ConversationFeed, ConversationSnapshot } from './agent-conversation-view-ports';

/** Whether a view and what it shows are on screen, and what of its feed it shows. */
export interface ShownFeedState {
	readonly snapshot: ConversationSnapshot;
	readonly onScreen: boolean;
}

/**
 * A feed as a view shows it: taken as it changes while the view is on screen, and held while it is
 * not, as in another Tab or a minimized window, so that a hidden view neither draws nor lays out.
 * Coming back on screen takes the feed as it then stands, all at once.
 *
 * The view gives it its list with `attach`, and reads it through `subscribe` and `state`.
 */
export class ShownFeed {
	readonly #feed: ConversationFeed;
	readonly #listeners = new Set<() => void>();
	#state: ShownFeedState;
	#intersecting = true;
	#document: Document | null = null;
	/** Whether the feed changed while the view was off screen. */
	#stale = false;
	#unsubscribe: (() => void) | null = null;

	constructor(feed: ConversationFeed) {
		this.#feed = feed;
		this.#state = { onScreen: true, snapshot: feed.current() };
	}

	readonly state = (): ShownFeedState => this.#state;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		this.#unsubscribe ??= this.#feed.subscribe(() => this.#changed());
		// What changed before the view listened shows now.
		this.#changed();
		return () => {
			this.#listeners.delete(listener);
			if (this.#listeners.size > 0) return;
			this.#unsubscribe?.();
			this.#unsubscribe = null;
		};
	};

	/** Follows whether the list is on screen, until the returned function is called. */
	attach(list: HTMLElement): () => void {
		const document = list.ownerDocument;
		this.#document = document;
		const observer =
			typeof IntersectionObserver === 'function'
				? new IntersectionObserver((entries) => {
						const entry = entries.at(-1);
						if (entry === undefined) return;
						this.#intersecting = entry.isIntersecting;
						this.#update();
					})
				: null;
		observer?.observe(list);
		const onVisibility = (): void => this.#update();
		document.addEventListener('visibilitychange', onVisibility);
		this.#update();
		return () => {
			observer?.disconnect();
			document.removeEventListener('visibilitychange', onVisibility);
			if (this.#document === document) this.#document = null;
		};
	}

	#update(): void {
		const onScreen = this.#intersecting && this.#document?.visibilityState !== 'hidden';
		if (onScreen === this.#state.onScreen) return;
		const snapshot = onScreen && this.#stale ? this.#feed.current() : this.#state.snapshot;
		this.#stale = false;
		this.#set({ onScreen, snapshot });
	}

	#changed(): void {
		const snapshot = this.#feed.current();
		if (snapshot === this.#state.snapshot) return;
		if (!this.#state.onScreen) {
			this.#stale = true;
			return;
		}
		this.#set({ ...this.#state, snapshot });
	}

	#set(state: ShownFeedState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
