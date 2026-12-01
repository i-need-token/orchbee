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
	/** Whether the current document's File Bar holds unsaved work. */
	readonly unsaved: () => boolean;
}

/** The question the page was asked, and what waits on its answer. */
interface PendingQuestion {
	close: boolean;
	/** Settle the leaves `askToLeave` asks about. */
	readonly leaves: ((proceed: boolean) => void)[];
	quit: boolean;
	readonly quitId: number;
}

/**
 * Holds a quit, or a close of the window that would end its document, while the File Bar holds
 * unsaved work, and asks the page, which asks about every Workspace's running file operations and,
 * with VS Code's save question, their unsaved files; the person's answer lets it go ahead or cancels
 * it, as VS Code asks before it quits with hot exit off. A close that the background lifecycle turns
 * into a hide never reaches it, since the document and its work stay. What Main does that ends in a
 * quit or a close asks before it starts, such as a stop of the Session, after which nothing could be
 * saved, and takes that leave back when Desktop stays after all. A second quit, close or leave while
 * the question waits joins it. A quit whose page ends, crashes or stops answering goes ahead, since
 * its work is gone; a close or a leave waiting on such a page is dropped, and the next one asks again.
 * The end of the system's session and the development runtime's restart give way: nothing is held
 * from then on.
 */
export class DesktopQuitVeto {
	/** A quit the person let go ahead, or a close let go ahead that has yet to happen. */
	#allowed: 'close' | 'quit' | null = null;
	readonly #host: DesktopQuitVetoHost;
	#lastQuitId = 0;
	/** A leave the person let go ahead with edits unsaved, whose quit or close passes unasked. */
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
	 * person let go unsaved are not asked about again by that quit or close, until `stay`.
	 */
	askToLeave(): Promise<boolean> {
		const pending = this.#passes() ? null : this.#ask();
		if (pending === null) return Promise.resolve(true);
		return new Promise((resolve) => pending.leaves.push(resolve));
	}

	/** Desktop stays after a leave the person let go ahead, so the next quit or close asks again. */
	stay(): void {
		this.#leaving = false;
	}

	/** The page's answer to the question asked under `quitId`; an answer to any other is stale. */
	answered(quitId: number, proceed: boolean): void {
		const pending = this.#pending;
		if (pending?.quitId !== quitId) return;
		this.#pending = null;
		if (proceed) {
			// Edits made after all were saved are asked about like any others.
			this.#leaving = pending.leaves.length > 0 && this.#host.unsaved();
			if (pending.quit) {
				this.#allowed = 'quit';
				this.#host.quit();
			} else if (pending.close) {
				this.#allowed = 'close';
				this.#host.closeWindow();
			}
		}
		for (const settle of pending.leaves) settle(proceed);
	}

	/** The page asked can no longer answer: its document ended, crashed or stopped answering. */
	documentLost(): void {
		const pending = this.#pending;
		if (pending === null) return;
		this.#pending = null;
		for (const settle of pending.leaves) settle(false);
		if (!pending.quit) return;
		this.#allowed = 'quit';
		this.#host.quit();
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

	/** The question that waits, or a new one; null while nothing is unsaved or no page can answer. */
	#ask(): PendingQuestion | null {
		if (this.#pending !== null) return this.#pending;
		if (!this.#host.unsaved()) return null;
		this.#lastQuitId += 1;
		const quitId = this.#lastQuitId;
		if (!this.#host.ask(quitId)) return null;
		this.#pending = { close: false, leaves: [], quit: false, quitId };
		this.#host.showWindow();
		return this.#pending;
	}
}
