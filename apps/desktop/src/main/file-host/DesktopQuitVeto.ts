/** What the quit veto asks of the window and its current document. */
export interface DesktopQuitVetoHost {
	/**
	 * Asks the current document's page about a quit under `quitId`, naming the web pages that asked
	 * before they were left; false when no page can answer.
	 */
	readonly ask: (quitId: number, pages: readonly string[]) => boolean;
	/** Closes the window again, once the person let its close go ahead. */
	readonly closeWindow: () => void;
	/** Loads the web pages a leave check unloaded again, as the window stays after all. */
	readonly keepPages: () => void;
	/**
	 * Runs the leave check of every web page the window runs: resolves the contents whose pages ask
	 * before they are left, while the others unload.
	 */
	readonly leavePages: () => Promise<readonly string[]>;
	/** Quits Desktop again, once the person let the quit go ahead. */
	readonly quit: () => void;
	/** Whether the window runs web pages, whose leave checks run before the person is asked. */
	readonly runsPages: () => boolean;
	/** Shows and focuses the window, whose page asks the person. */
	readonly showWindow: () => void;
	/** Whether the current document's File Bar holds unsaved work. */
	readonly unsaved: () => boolean;
}

/** The question the page was asked, or is about to be, and what waits on its answer. */
interface PendingQuestion {
	/** Whether the person may be asked, as they are not for a leave nobody asked for. */
	asks: boolean;
	/** Whether the leave checks of the window's pages ran for it, which unloaded the others. */
	readonly checksPages: boolean;
	close: boolean;
	/** Settle the leaves `askToLeave` asks about. */
	readonly leaves: ((proceed: boolean) => void)[];
	quit: boolean;
	readonly quitId: number;
}

/**
 * Holds a quit, or a close of the window that would end its document, while the File Bar holds
 * unsaved work or the window runs web pages, and asks the page, which asks about every Workspace's
 * running file operations and, with VS Code's save question, their unsaved files, and about the web
 * pages that ask before they are left; the person's answer lets it go ahead or cancels it, as VS
 * Code asks before it quits with hot exit off. The pages' leave checks run first, as Chrome runs
 * them before it quits: the pages that pass unload, and load again if Desktop stays, and when
 * nothing asks and nothing is unsaved, it goes ahead unasked. A close that the background lifecycle
 * turns into a hide never reaches it, since the document and its work stay. What Main does that
 * ends in a quit or a close asks before it starts, such as a stop of the Session, after which
 * nothing could be saved, and takes that leave back when Desktop stays after all. A second quit,
 * close or leave while the question waits joins it. A quit whose page ends, crashes or stops
 * answering goes ahead, since its work is gone; a close or a leave waiting on such a page is
 * dropped, and the next one asks again. The end of the system's session and the development
 * runtime's restart give way: nothing is held from then on.
 */
export class DesktopQuitVeto {
	/** A quit the person let go ahead, or a close let go ahead that has yet to happen. */
	#allowed: 'close' | 'quit' | null = null;
	readonly #host: DesktopQuitVetoHost;
	#lastQuitId = 0;
	/**
	 * A leave the person let go ahead with edits unsaved or the pages' leave checks run, whose quit or
	 * close passes unasked.
	 */
	#leaving = false;
	#pending: PendingQuestion | null = null;

	constructor(host: DesktopQuitVetoHost) {
		this.#host = host;
	}

	/** Whether to hold a quit, which then waits for the person's answer. */
	holdQuit(): boolean {
		if (this.#passes()) return false;
		const pending = this.#ask();
		if (pending === null) return false;
		pending.quit = true;
		return true;
	}

	/** Whether to hold a close of the window that would end its document. */
	holdClose(): boolean {
		if (this.#passes()) return false;
		if (this.#allowed === 'close') {
			this.#allowed = null;
			return false;
		}
		const pending = this.#ask();
		if (pending === null) return false;
		pending.close = true;
		return true;
	}

	/**
	 * Settles whether what Main is about to do, which ends in a quit or a close, may start. Edits the
	 * person let go unsaved, and pages whose leave checks ran, are not asked about again by that quit
	 * or close, until `stay`.
	 */
	askToLeave(): Promise<boolean> {
		const pending = this.#passes() ? null : this.#ask();
		if (pending === null) return Promise.resolve(true);
		return new Promise((resolve) => pending.leaves.push(resolve));
	}

	/**
	 * Settles whether a leave nobody asked for may start, as a switch to a version installed
	 * elsewhere. It asks nothing: while an edit is unsaved, a page asks before it is left, or a
	 * question waits, Desktop stays, and the pages the leave checks unloaded load again.
	 */
	leaveUnasked(): Promise<boolean> {
		if (this.#allowed === 'quit') return Promise.resolve(true);
		if (this.#pending !== null || this.#host.unsaved()) return Promise.resolve(false);
		const pending = this.#leaving ? null : this.#ask(false);
		if (pending === null) return Promise.resolve(true);
		return new Promise((resolve) => pending.leaves.push(resolve));
	}

	/**
	 * Desktop stays after a leave the person let go ahead, so the next quit or close asks again, and
	 * the pages its leave checks unloaded load again.
	 */
	stay(): void {
		this.#leaving = false;
		this.#host.keepPages();
	}

	/** The page's answer to the question asked under `quitId`; an answer to any other is stale. */
	answered(quitId: number, proceed: boolean): void {
		const pending = this.#pending;
		if (pending?.quitId !== quitId) return;
		this.#settle(pending, proceed);
	}

	/** The page asked can no longer answer: its document ended, crashed or stopped answering. */
	documentLost(): void {
		const pending = this.#pending;
		if (pending !== null) this.#lose(pending);
	}

	/** Lets every quit and close go ahead unasked from now on; a question that waits is dropped. */
	giveWay(): void {
		this.#allowed = 'quit';
		const leaves = this.#pending?.leaves ?? [];
		this.#pending = null;
		for (const settle of leaves) settle(false);
	}

	/**
	 * A close ended as a hide, or the window closed, so a close let go ahead that never reached
	 * `holdClose` does not pass a later one.
	 */
	closeSettled(): void {
		if (this.#allowed === 'close') this.#allowed = null;
	}

	/** Whether a quit or close goes ahead unasked, whatever is unsaved. */
	#passes(): boolean {
		return this.#allowed === 'quit' || this.#leaving;
	}

	/**
	 * The question that waits, or a new one; null while nothing is unsaved and no page runs, or no
	 * page can answer. With web pages, it waits for their leave checks before it asks. Without
	 * `asks`, a page that asks before it is left settles it, unless a quit or close joined meanwhile.
	 */
	#ask(asks = true): PendingQuestion | null {
		if (this.#pending !== null) {
			this.#pending.asks ||= asks;
			return this.#pending;
		}
		const checksPages = this.#host.runsPages();
		if (!checksPages && !this.#host.unsaved()) return null;
		this.#lastQuitId += 1;
		const pending: PendingQuestion = {
			asks,
			checksPages,
			close: false,
			leaves: [],
			quit: false,
			quitId: this.#lastQuitId,
		};
		if (checksPages) {
			this.#pending = pending;
			void this.#checkPages(pending);
			return pending;
		}
		if (!this.#host.ask(pending.quitId, [])) return null;
		this.#pending = pending;
		this.#host.showWindow();
		return pending;
	}

	/** Runs the pages' leave checks, then asks the person only when a page or an edit asks to stay. */
	async #checkPages(pending: PendingQuestion): Promise<void> {
		const pages = await this.#host.leavePages().catch((): readonly string[] => []);
		if (this.#pending !== pending) return;
		if (pages.length === 0 && !this.#host.unsaved()) {
			this.#settle(pending, true);
		} else if (!pending.asks) {
			this.#settle(pending, false);
		} else if (this.#host.ask(pending.quitId, pages)) {
			this.#host.showWindow();
		} else {
			this.#lose(pending);
		}
	}

	#settle(pending: PendingQuestion, proceed: boolean): void {
		this.#pending = null;
		if (proceed) {
			// Edits made after all were saved are asked about like any others; pages already checked
			// are not checked again.
			this.#leaving = pending.leaves.length > 0 && (pending.checksPages || this.#host.unsaved());
			if (pending.quit) {
				this.#allowed = 'quit';
				this.#host.quit();
			} else if (pending.close) {
				this.#allowed = 'close';
				this.#host.closeWindow();
			}
		} else if (pending.checksPages) {
			this.#host.keepPages();
		}
		for (const settle of pending.leaves) settle(proceed);
	}

	/** No page can answer: a quit goes ahead, since its work is gone, and a close or a leave stops. */
	#lose(pending: PendingQuestion): void {
		this.#pending = null;
		for (const settle of pending.leaves) settle(false);
		if (pending.quit) {
			this.#allowed = 'quit';
			this.#host.quit();
		} else if (pending.checksPages) {
			this.#host.keepPages();
		}
	}
}
