/**
 * What the timeline keeps of what the Agent asked of the person, and the questions and options that a
 * request and its record share.
 */

/** Who asked: the main conversation's Agent, or a subagent of it. */
export type ConversationRequestOrigin =
	| { readonly kind: 'main' }
	| {
			readonly kind: 'subagent';
			/** What the main Agent calls the subagent; null where it gives no name. */
			readonly name: string | null;
			/** The step that started the subagent; null where the source does not tie it to one. */
			readonly stepId: string | null;
	  };

/**
 * How a request ended: answered by the person, here or in the Agent's terminal where the Agent's
 * record says what they chose; handled in the Agent's terminal or elsewhere first where nothing says
 * how; allowed by Orchbee's automatic approval; decided by the Agent when its time ran out; left
 * unanswered by the way out the Agent offers; or void because the turn ended.
 */
export type ConversationRequestOutcome =
	| 'answered'
	| 'dismissed'
	| 'elsewhere'
	| 'orchbee'
	| 'timed-out'
	| 'void';

/** What an approval asks to allow, as its title and its record name it. */
export type ConversationApprovalSubject =
	| { readonly kind: 'command'; readonly command: string }
	| { readonly kind: 'create' | 'delete' | 'edit'; readonly path: string }
	| { readonly kind: 'move'; readonly path: string; readonly destination: string }
	/** Opening a file or folder the Agent has no leave for, and whether it only reads it. */
	| { readonly kind: 'access'; readonly path: string; readonly reads: boolean }
	| { readonly kind: 'tool'; readonly name: string; readonly server: string | null }
	/** Trusting the folder the Agent works in, or the one it names. */
	| { readonly kind: 'trust'; readonly path: string | null }
	/** A choice of the Agent's own, such as a model to fall back to, in its own words. */
	| { readonly kind: 'other'; readonly question: string };

/** What an answer allows or refuses from then on, beyond what is asked. */
export type ApprovalScope =
	/** Every command that starts so. */
	| { readonly kind: 'commands'; readonly start: string }
	/** Every file outside the folder the Agent works in. */
	| { readonly kind: 'outside' };

/** One of the answers the Agent offers to an approval or a plan, in its terminal's order. */
export interface ApprovalOption {
	readonly id: string;
	/**
	 * What the option does where Orchbee can tell, which its words then say in Orchbee's terms;
	 * `other` keeps the Agent's words alone.
	 */
	readonly kind:
		| 'allow-always'
		| 'allow-once'
		| 'allow-session'
		/** Shows what is asked, which answers nothing yet. */
		| 'inspect'
		| 'other'
		| 'reject'
		| 'reject-always'
		| 'reject-session'
		| 'reject-with-feedback'
		/** Trusts the folder the Agent is to work in, which it starts in then. */
		| 'trust'
		/** Does not trust it, and the Agent ends. */
		| 'trust-not';
	/** The option's words in the Agent's terminal; empty where a record names it only by what it does. */
	readonly original: string;
	/** What the option goes for from then on; null for just what is asked, and where Orchbee can't tell. */
	readonly scope: ApprovalScope | null;
	/** Whether the Agent marks the option dangerous; Orchbee never judges it. */
	readonly danger: boolean;
	/** Whether choosing it writes to the Agent's own settings. */
	readonly writesAgentConfig: boolean;
}

export interface ConversationQuestion {
	readonly id: string;
	/** A short label for the question, where the Agent gives one. */
	readonly header: string | null;
	/** The question, Markdown. */
	readonly title: string;
	/** Empty for a question answered only in words. */
	readonly options: readonly ConversationQuestionOption[];
	readonly multiple: boolean;
	/** Whether the person can write an answer of their own. */
	readonly allowsOther: boolean;
	/** Whether the person can add a note to the answer. */
	readonly allowsNote: boolean;
	/** What the person began to answer on the Agent's own screen, where that shows it. */
	readonly begun?: Pick<ConversationQuestionAnswer, 'optionIds' | 'other'> | undefined;
}

export interface ConversationQuestionOption {
	readonly id: string;
	readonly label: string;
	readonly description: string | null;
	/** What choosing it would look like, which shows beside the options; null for none. */
	readonly preview: string | null;
	/** Whether the Agent marks it recommended; Orchbee never does. */
	readonly recommended: boolean;
}

/** The person's answer to one question. */
export interface ConversationQuestionAnswer {
	readonly questionId: string;
	readonly optionIds: readonly string[];
	/** An answer of the person's own, where they wrote one. */
	readonly other: string | null;
	readonly note: string | null;
}

/** What a request asked, as its record keeps it, with what the person chose or answered. */
export type RecordedRequest =
	| {
			readonly kind: 'approval';
			readonly subject: ConversationApprovalSubject;
			/** The option chosen, where someone chose one here. */
			readonly option: ApprovalOption | null;
			/** What the person added, as how to change course after a rejection. */
			readonly note: string | null;
	  }
	| {
			readonly kind: 'plan-review';
			/** The plan reviewed, which the record's line takes the person to. */
			readonly planItemId: string | null;
			/** What the Agent calls the plan; null for just a plan. */
			readonly name: string | null;
			readonly option: ApprovalOption | null;
			readonly note: string | null;
	  }
	| {
			readonly kind: 'questions';
			readonly questions: readonly ConversationQuestion[];
			/** An answer to each question the person answered. */
			readonly answers: readonly ConversationQuestionAnswer[];
			/** What the person said to the Agent instead of answering, where they said something. */
			readonly note: string | null;
	  };

/** What became of something the Agent asked of the person, where it was settled. */
export interface ConversationRequestRecord {
	readonly kind: 'request';
	readonly id: string;
	readonly time: number | null;
	readonly origin: ConversationRequestOrigin;
	/** Whether the Agent stopped to wait for the answer. */
	readonly blocking: boolean;
	readonly request: RecordedRequest;
	readonly outcome: ConversationRequestOutcome;
}

/** Questions the Agent asked the person without stopping to wait, where it asked them. */
export interface ConversationAskedQuestions {
	readonly kind: 'asked';
	readonly id: string;
	readonly time: number | null;
	readonly questions: readonly ConversationQuestion[];
}
