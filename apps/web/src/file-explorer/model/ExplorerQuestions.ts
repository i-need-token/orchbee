/** One line of the names a question lists, keyed by the item it names. */
export interface ExplorerQuestionName {
	readonly key: string;
	readonly text: string;
}

/** A question VS Code's Explorer asks in a modal dialog before or after a file operation. */
export interface ExplorerQuestion {
	readonly cancel: string;
	/** VS Code's checkbox below the detail, such as Do not ask me again. */
	readonly checkbox?: string | undefined;
	/** What follows from the answer, below the names; empty for nothing. */
	readonly detail: string;
	/**
	 * The button that takes the keys first: the primary one, or Cancel where answering yes by
	 * accident would cost what cannot be had back.
	 */
	readonly focus: 'cancel' | 'primary';
	readonly message: string;
	/** The names of the items it is about, at most ten and then how many more, when several. */
	readonly names: readonly ExplorerQuestionName[];
	readonly primary: string;
}

export interface ExplorerAnswer {
	readonly checked: boolean;
	readonly confirmed: boolean;
}

interface AskedQuestion {
	readonly question: ExplorerQuestion;
	readonly resolve: (answer: ExplorerAnswer) => void;
}

const DECLINED: ExplorerAnswer = { checked: false, confirmed: false };

/**
 * The Explorer's questions, VS Code's dialog service confirmations, one at a time: a question asked
 * while another shows is declined, as no dialog stacks on another.
 */
export class ExplorerQuestions {
	#asked: AskedQuestion | null = null;
	readonly #listeners = new Set<() => void>();

	readonly getSnapshot = (): ExplorerQuestion | null => this.#asked?.question ?? null;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	ask(question: ExplorerQuestion, signal: AbortSignal): Promise<ExplorerAnswer> {
		if (this.#asked !== null || signal.aborted) return Promise.resolve(DECLINED);
		return new Promise((resolve) => {
			const asked: AskedQuestion = {
				question,
				resolve: (answer) => {
					signal.removeEventListener('abort', onAbort);
					resolve(answer);
				},
			};
			const onAbort = (): void => this.#settle(asked, DECLINED);
			signal.addEventListener('abort', onAbort, { once: true });
			this.#asked = asked;
			this.#notify();
		});
	}

	answer(answer: ExplorerAnswer): void {
		const asked = this.#asked;
		if (asked !== null) this.#settle(asked, answer);
	}

	#settle(asked: AskedQuestion, answer: ExplorerAnswer): void {
		if (this.#asked !== asked) return;
		this.#asked = null;
		this.#notify();
		asked.resolve(answer);
	}

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
