import type { PendingAnswer } from '../../../../../../../agent-conversation-view-ports';

/** Why an answer did not show taken: turned back, or gone without its effect showing. */
export type RequestFailure =
	| { readonly kind: 'failed'; readonly reason: string | null }
	| { readonly kind: 'unconfirmed' };

/** What the person did with one question so far. */
export interface QuestionDraft {
	/** The options chosen, by id. */
	readonly chosen: readonly string[];
	/** What they wrote in "Other…". */
	readonly other: string;
	/** Whether their own answer counts as chosen. */
	readonly otherChosen: boolean;
	/** The note to go with the answer, while its box is open; null while closed. */
	readonly note: string | null;
}

/**
 * What the person did with a request so far, kept while it is asked: through paging to another,
 * folding a question away, and a failed submission. What they typed goes to the input box's draft
 * should the request end before they submit it.
 */
export interface RequestDraft {
	/** The question that shows, of a request with several. */
	readonly question: number;
	/** By question id. */
	readonly answers: Readonly<Record<string, QuestionDraft>>;
	/** The option whose box asks what to do instead, while it is open. */
	readonly feedbackOption: string | null;
	readonly feedback: string;
	/** The command as the person changes it, while they do; null while it stays as the Agent wrote it. */
	readonly command: string | null;
	/** The answer on its way to the Agent: the option chosen, where there is one. */
	readonly sent: { readonly optionId: string | null } | null;
	/**
	 * What kept the last answer from showing taken: it did not reach the Agent, with the reason where
	 * there is one, or its effect never showed; null where it was taken or none was sent.
	 */
	readonly failure: RequestFailure | null;
}

/** Answers the dock's request cards give, on their way through the dock's actions. */
export interface RequestAnswering {
	readonly answer: (answer: PendingAnswer) => void;
	readonly dismiss: (requestId: string) => void;
	readonly change: (requestId: string, change: (draft: RequestDraft) => RequestDraft) => void;
}
