/** What the quit veto asks of the window and its current document. */
export interface DesktopQuitVetoHost {
	/** Asks the current document's page about a quit under `quitId`; false when no page can answer. */
	readonly ask: (quitId: number) => boolean;
	/** Closes the window again, once the person let its close go ahead. */
	readonly closeWindow: () => void;
	/** Quits Desktop again, once the person let the quit go ahead. */
	readonly quit: () => void;
	/** Shows and focuses the window, whose page asks the person. */
	readonly showWindow: () => void;
	/** Whether the current document's File Bar holds unsaved edits. */
	readonly unsaved: () => boolean;
}

/** The question the page was asked, and whether a quit waits on it rather than only a close. */
interface PendingQuestion {
	quit: boolean;
	readonly quitId: number;
}

/**
 * Holds a quit, or a close of the window that would end its document, while the File Bar holds
 * unsaved edits, and asks the page, which shows VS Code's save question about every Workspace's
 * unsaved files; the person's answer lets it go ahead or cancels it, as VS Code asks before it quits
 * with hot exit off. A close that the background lifecycle turns into a hide never reaches it, since
 * the document and its edits stay. A second quit or close while the question waits joins it. A quit
 * whose page ends, crashes or stops answering goes ahead, since its edits are gone; a close waiting
 * on such a page is dropped, and the next close asks again. The end of the system's session and the
 * development runtime's restart give way: nothing is held from then on.
 */
export class DesktopQuitVeto {
	/** A quit the person let go ahead, or a close let go ahead that has yet to happen. */
	#allowed: 'close' | 'quit' | null = null;
	readonly #host: DesktopQuitVetoHost;
	#lastQuitId = 0;
	#pending: PendingQuestion | null = null;

	constructor(host: DesktopQuitVetoHost) {
		this.#host = host;
	}

	/** Whether to hold a quit, which then waits for the person's answer. */
	holdQuit(): boolean {
		return this.#hold(true);
	}

	/** Whether to hold a close of the window that would end its document. */
	holdClose(): boolean {
		return this.#hold(false);
	}

	/** The page's answer to the question asked under `quitId`; an answer to any other is stale. */
	answered(quitId: number, proceed: boolean): void {
		const pending = this.#pending;
		if (pending?.quitId !== quitId) return;
		this.#pending = null;
		if (!proceed) return;
		this.#allowed = pending.quit ? 'quit' : 'close';
		if (pending.quit) this.#host.quit();
		else this.#host.closeWindow();
	}

	/** The page asked can no longer answer: its document ended, crashed or stopped answering. */
	documentLost(): void {
		const pending = this.#pending;
		if (pending === null) return;
		this.#pending = null;
		if (!pending.quit) return;
		this.#allowed = 'quit';
		this.#host.quit();
	}

	/** Lets every quit and close go ahead unasked from now on; a question that waits is dropped. */
	giveWay(): void {
		this.#allowed = 'quit';
		this.#pending = null;
	}

	/**
	 * A close ended as a hide, or the window closed, so a close let go ahead that never reached
	 * `holdClose` does not pass a later one.
	 */
	closeSettled(): void {
		if (this.#allowed === 'close') this.#allowed = null;
	}

	#hold(quit: boolean): boolean {
		if (this.#allowed === 'quit') return false;
		if (!quit && this.#allowed === 'close') {
			this.#allowed = null;
			return false;
		}
		const pending = this.#pending;
		if (pending !== null) {
			pending.quit ||= quit;
			return true;
		}
		if (!this.#host.unsaved()) return false;
		this.#lastQuitId += 1;
		const quitId = this.#lastQuitId;
		if (!this.#host.ask(quitId)) return false;
		this.#pending = { quit, quitId };
		this.#host.showWindow();
		return true;
	}
}
