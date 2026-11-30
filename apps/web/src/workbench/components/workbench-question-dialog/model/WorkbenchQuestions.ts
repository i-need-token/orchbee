/** A question VS Code's dialog service asks in a modal dialog, with Cancel and its answers. */
export interface WorkbenchQuestion {
	/** The answers besides Cancel, the primary one first, which takes the keys. */
	readonly answers: readonly string[];
	readonly cancel: string;
	/** What follows from the answer, below the message; empty for nothing. */
	readonly detail: string;
	readonly message: string;
}

interface AskedQuestion {
	readonly question: WorkbenchQuestion;
	readonly resolve: (answer: number | null) => void;
}

/**
 * The window's questions, one at a time: a question asked while another shows is cancelled, as no
 * dialog stacks on another. An answer is the index of the one chosen, or null for Cancel.
 */
export class WorkbenchQuestions {
	#asked: AskedQuestion | null = null;
	readonly #listeners = new Set<() => void>();
	/** What had the keys as the last question was asked, which they go back to once it closes. */
	#returnTo: HTMLElement | null = null;

	readonly getSnapshot = (): WorkbenchQuestion | null => this.#asked?.question ?? null;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly ask = (question: WorkbenchQuestion, signal: AbortSignal): Promise<number | null> => {
		if (this.#asked !== null || signal.aborted) return Promise.resolve(null);
		const active = document.activeElement;
		this.#returnTo = active instanceof HTMLElement ? active : null;
		return new Promise((resolve) => {
			const asked: AskedQuestion = {
				question,
				resolve: (answer) => {
					signal.removeEventListener('abort', onAbort);
					resolve(answer);
				},
			};
			const onAbort = (): void => this.#settle(asked, null);
			signal.addEventListener('abort', onAbort, { once: true });
			this.#asked = asked;
			this.#notify();
		});
	};

	/** Where the keys go once the question closes: back where they were, while that is still there. */
	returnFocus(): HTMLElement | null {
		const element = this.#returnTo;
		return element?.isConnected === true ? element : null;
	}

	answer(answer: number | null): void {
		const asked = this.#asked;
		if (asked !== null) this.#settle(asked, answer);
	}

	#settle(asked: AskedQuestion, answer: number | null): void {
		if (this.#asked !== asked) return;
		this.#asked = null;
		this.#notify();
		asked.resolve(answer);
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
