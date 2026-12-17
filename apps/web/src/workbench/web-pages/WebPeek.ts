import type {
	WorkbenchWebPageEvent,
	WorkbenchWebPages,
	WorkbenchWebPeekOpening,
	WorkbenchWebPeekRequest,
} from '../types/workbench-web-pages';

/** Who asked for a Peek: the person, whose page takes the keyboard, or an Agent through the Server. */
type WebPeekRequester = 'agent' | 'person';

/**
 * What the window's Peek does: shows its page; closes once its page agrees to be left; asks the
 * person whether to leave its page, which asks before it is left; moves its page into the layout;
 * or moved it there and waits for Desktop's word that the layout took it.
 */
type WebPeekPhase = 'asking' | 'closing' | 'moved' | 'moving' | 'shown';

/** The window's Peek. */
export interface WebPeekShown {
	readonly by: WebPeekRequester;
	/** The page's content, once Desktop named it; null before. */
	readonly contentId: string | null;
	readonly peekId: number;
	readonly phase: WebPeekPhase;
	readonly request: WorkbenchWebPeekRequest;
}

interface WebPeekAsked {
	readonly by: WebPeekRequester;
	readonly request: WorkbenchWebPeekRequest;
	readonly settle: (opening: WorkbenchWebPeekOpening) => void;
}

const BUSY: WorkbenchWebPeekOpening = { kind: 'busy' };
const REFUSED: WorkbenchWebPeekOpening = { kind: 'refused' };
const WITHDRAWN: WorkbenchWebPeekOpening = { kind: 'withdrawn' };

/**
 * The window's one Peek: a page shown over the layout that belongs to no Area, which Desktop runs.
 * A new Peek replaces the one shown once its page agrees to be left. The person is asked when it asks
 * before it is left; an Agent's Peek never replaces one the person uses, nor asks them anything, and
 * hears that the Peek is busy instead. The person uses a Peek they opened, pressed in, moved, closed
 * or went back from.
 */
export class WebPeek {
	readonly #listeners = new Set<() => void>();
	readonly #pages: WorkbenchWebPages;
	/** The request waiting for the Peek shown to end, which then opens. */
	#replacement: WebPeekAsked | null = null;
	/** Settles the request of the Peek shown once Desktop named its page or ended it. */
	#settle: ((opening: WorkbenchWebPeekOpening) => void) | null = null;
	#shown: WebPeekShown | null = null;
	/** Whether this window asked Desktop to end the Peek shown, which then never refused it. */
	#closeAsked = false;
	/** Whether the person asked to close the Peek shown, rather than a request to replace it. */
	#closedByPerson = false;
	#used = false;

	constructor(pages: WorkbenchWebPages) {
		this.#pages = pages;
	}

	readonly getSnapshot = (): WebPeekShown | null => this.#shown;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/**
	 * Follows Desktop's word on the window's Peeks until the returned function runs, which withdraws
	 * every request still waiting.
	 */
	follow(): () => void {
		const stop = this.#pages.listen((event) => this.#receive(event));
		return () => {
			stop();
			const settle = this.#settle;
			const replacement = this.#replacement;
			this.#settle = null;
			this.#replacement = null;
			settle?.(WITHDRAWN);
			replacement?.settle(WITHDRAWN);
		};
	}

	/** Shows a page in the Peek, once the one shown, if any, ends. */
	open(request: WorkbenchWebPeekRequest, by: WebPeekRequester): Promise<WorkbenchWebPeekOpening> {
		return new Promise((settle) => {
			const shown = this.#shown;
			if (shown === null) {
				this.#start({ by, request, settle });
				return;
			}
			const waiting = this.#replacement;
			if (by === 'agent' && (waiting?.by === 'person' || this.#inUse(shown))) {
				settle(BUSY);
				return;
			}
			// A later request takes the place of one still waiting for the Peek to end.
			waiting?.settle(WITHDRAWN);
			this.#replacement = { by, request, settle };
			if (by === 'person') this.#used = true;
			if (shown.phase === 'shown') this.#close(shown, false);
		});
	}

	/** The Peek's page as its commands know it: its machine and first address; null for another page. */
	page(contentId: string): { readonly machine: string; readonly url: string } | null {
		const shown = this.#shown;
		if (shown?.contentId !== contentId) return null;
		return { machine: shown.request.machine, url: shown.request.url };
	}

	/** Whether the person uses the Peek shown, which an Agent's Peek then never replaces. */
	inUse(): boolean {
		return this.#shown !== null && this.#inUse(this.#shown);
	}

	/** The person pressed in the Peek's page or its bar, which makes it theirs. */
	use(): void {
		this.#used = true;
	}

	/** The person closes the Peek: at once, unless its page asks before it is left. */
	close(): void {
		const shown = this.#shown;
		if (shown?.phase !== 'shown') return;
		this.#used = true;
		this.#close(shown, true);
	}

	/** The person leaves the page the Peek asked about, which ends it. */
	leave(peekId: number): void {
		const shown = this.#shown;
		if (shown?.peekId !== peekId || shown.phase !== 'asking') return;
		this.#set({ ...shown, phase: 'closing' });
		this.#pages.closePeek(peekId, true);
	}

	/** The person stays on the page the Peek asked about, which keeps it and drops what replaced it. */
	stay(peekId: number): void {
		const shown = this.#shown;
		if (shown?.peekId !== peekId || shown.phase !== 'asking') return;
		const replacement = this.#replacement;
		this.#replacement = null;
		this.#closeAsked = false;
		this.#closedByPerson = false;
		replacement?.settle(WITHDRAWN);
		this.#set({ ...shown, phase: 'shown' });
	}

	/** The person moves the Peek's page into the layout; the Peek moving it, or null where none can. */
	beginMove(): (WebPeekShown & { readonly contentId: string }) | null {
		const shown = this.#shown;
		if (shown?.phase !== 'shown' || shown.contentId === null) return null;
		this.#used = true;
		const moving = { ...shown, contentId: shown.contentId, phase: 'moving' as const };
		this.#set(moving);
		return moving;
	}

	/**
	 * The layout took the Peek's page, which the Peek stops showing at once; it ends once Desktop moved
	 * the page too.
	 */
	moved(peekId: number): void {
		const shown = this.#shown;
		if (shown?.peekId === peekId && shown.phase === 'moving')
			this.#set({ ...shown, phase: 'moved' });
	}

	/** The layout did not take the Peek's page, which it shows again, unless a request waits to replace it. */
	stayedUnmoved(peekId: number): void {
		const shown = this.#shown;
		if (shown?.peekId !== peekId || shown.phase !== 'moving') return;
		if (this.#replacement === null) this.#set({ ...shown, phase: 'shown' });
		else this.#close(shown, false);
	}

	/**
	 * Whether the person uses the Peek: they opened it, pressed in it, went on from its first page, or
	 * answer whether to leave it.
	 */
	#inUse(shown: WebPeekShown): boolean {
		if (this.#used || shown.phase === 'asking') return true;
		return (
			shown.contentId !== null &&
			this.#pages.getSnapshot().pages.get(shown.contentId)?.canGoBack === true
		);
	}

	#start({ by, request, settle }: WebPeekAsked): void {
		const peekId = this.#pages.openPeek(request);
		this.#closeAsked = false;
		this.#closedByPerson = false;
		this.#settle = settle;
		this.#used = by === 'person';
		this.#set({ by, contentId: null, peekId, phase: 'shown', request });
	}

	#close(shown: WebPeekShown, byPerson: boolean): void {
		this.#closeAsked = true;
		this.#closedByPerson = byPerson;
		this.#set({ ...shown, phase: 'closing' });
		this.#pages.closePeek(shown.peekId, false);
	}

	#receive(event: WorkbenchWebPageEvent): void {
		const shown = this.#shown;
		switch (event.kind) {
			case 'peek-opened': {
				if (shown?.peekId !== event.peekId) return;
				const settle = this.#settle;
				this.#settle = null;
				this.#set({ ...shown, contentId: event.contentId });
				settle?.({ contentId: event.contentId, kind: 'opened' });
				return;
			}
			case 'peek-confirms-leaving': {
				if (shown?.peekId !== event.peekId || shown.phase !== 'closing') return;
				const replacement = this.#replacement;
				// The window never asks the person on an Agent's behalf: the page stays, and the Agent hears
				// that the Peek is busy.
				if (!this.#closedByPerson && replacement?.by === 'agent') {
					this.#replacement = null;
					this.#closeAsked = false;
					replacement.settle(BUSY);
					this.#set({ ...shown, phase: 'shown' });
					return;
				}
				this.#set({ ...shown, phase: 'asking' });
				return;
			}
			case 'peek-ended': {
				if (shown?.peekId !== event.peekId) return;
				const settle = this.#settle;
				this.#settle = null;
				// A Peek ended before it opened was refused, unless this window ended it first.
				settle?.(this.#closeAsked || event.reason !== 'refused' ? WITHDRAWN : REFUSED);
				const replacement = this.#replacement;
				this.#replacement = null;
				if (replacement === null) {
					this.#used = false;
					this.#set(null);
				} else {
					this.#start(replacement);
				}
				return;
			}
			case 'open-requested':
				// A page in the Peek opens what it opens as a new window or Tab in the Peek itself, where Back
				// returns from it.
				if (shown?.contentId === event.contentId) {
					this.#pages.navigate(event.contentId, { kind: 'open', url: event.url });
				}
				return;
			default:
				return;
		}
	}

	#set(shown: WebPeekShown | null): void {
		this.#shown = shown;
		for (const listener of this.#listeners) listener();
	}
}
