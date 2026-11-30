/** A question VS Code's Search asks in a modal dialog, with Cancel and its answers. */
interface SearchViewQuestion {
	/** The answers besides Cancel, the primary one first, which takes the keys. */
	readonly answers: readonly string[];
	readonly cancel: string;
	/** What follows from the answer, below the message; empty for nothing. */
	readonly detail: string;
	readonly message: string;
}

/** Where the Search view asks its questions: the window's modal dialog, one question at a time. */
export interface SearchViewQuestions {
	/** The index of the answer chosen, or null for Cancel and for a question that could not show. */
	readonly ask: (question: SearchViewQuestion, signal: AbortSignal) => Promise<number | null>;
}

/** Where the Search view reports what VS Code would notify. */
export interface SearchViewNotifications {
	notify(request: {
		readonly message: string;
		readonly severity: 'error' | 'info' | 'warning';
	}): Promise<unknown>;
}
