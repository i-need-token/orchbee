import type {
	ConversationFileChange,
	ConversationPlanEntry,
	ConversationText,
} from './agent-conversation';
import type {
	ApprovalOption,
	ConversationApprovalSubject,
	ConversationQuestion,
	ConversationRequestOrigin,
} from './conversation-request-items';

/**
 * Something the Agent asks of the person: an approval, questions, or a plan to review. Most stop the
 * Agent until answered; some it asks and works on. A request whose content changes is a new request
 * with a new id, so that an answer meant for one never reaches the next. A settled request leaves
 * the list, and its record takes its place in the conversation.
 */
export type PendingRequest = PendingApproval | PendingPlanReview | PendingQuestions;

interface PendingRequestBase {
	readonly id: string;
	/** The main conversation's Agent, or a subagent of it. */
	readonly origin: ConversationRequestOrigin;
	/** Whether the Agent stopped to wait for the answer. */
	readonly blocking: boolean;
	readonly createdAt: number;
	/** When the Agent decides by itself, where it says; null where it waits as long as it takes. */
	readonly expiresAt: number | null;
	/** Open, or answered here and on its way to the Agent, which no other answer may then reach. */
	readonly state: 'open' | 'submitting';
	/** The option the cursor is on in the Agent's terminal, which focus lands on first; null where unknown. */
	readonly cursor: string | null;
}

export interface PendingApproval extends PendingRequestBase {
	readonly kind: 'approval';
	readonly approval: ConversationApproval;
}

export interface PendingQuestions extends PendingRequestBase {
	readonly kind: 'question';
	readonly questions: ConversationQuestionSet;
}

export interface PendingPlanReview extends PendingRequestBase {
	readonly kind: 'plan-review';
	readonly review: ConversationPlanReview;
}

/** What an approval asks to allow, with what the person needs to decide. */
export interface ConversationApproval {
	readonly subject: ConversationApprovalSubject;
	/**
	 * The Agent's own words beyond the subject, as why it asks or what trusting a folder allows;
	 * null where it says nothing more.
	 */
	readonly explanation: string | null;
	/** Whether the Agent says that the file is outside the folder it works in; absent where it does not. */
	readonly outside?: boolean | undefined;
	/** Where the command runs, where that is not the conversation's folder. */
	readonly workingDirectory: string | null;
	/** The Agent's word that the command runs outside its sandbox; null where it says nothing. */
	readonly sandboxNote: string | null;
	/** The changes an edit or a new file makes, with their diffs. */
	readonly changes: readonly ConversationFileChange[];
	/** A tool's arguments as the Agent wrote them. */
	readonly input: ConversationText | null;
	/** The step in the conversation that waits for it, where one shows. */
	readonly stepId: string | null;
	readonly options: readonly ApprovalOption[];
	/** Whether the person can change the command before it runs. */
	readonly editable: boolean;
}

/** Questions the Agent asks at once, which one answer carries back. */
export interface ConversationQuestionSet {
	readonly questions: readonly ConversationQuestion[];
	/**
	 * Where the one question here stands among several the Agent asks one at a time, from 1: an answer
	 * to it, or the way out, brings the next. Null where `questions` holds all that the Agent asks.
	 */
	readonly position: { readonly index: number; readonly count: number } | null;
	/** Whether the Agent takes an answer that leaves some questions unanswered. */
	readonly allowsPartial: boolean;
	/** The way out without an answer, in the Agent's own words; null where it offers none. */
	readonly dismiss: string | null;
}

/** A plan the Agent wrote and waits for the person to approve. */
interface ConversationPlanReview {
	/** The plan card's item; null where the plan is not in the conversation. */
	readonly planItemId: string | null;
	/** What the Agent calls the plan; null for just a plan. */
	readonly name: string | null;
	readonly options: readonly ApprovalOption[];
}

/** The list of steps the Agent keeps while it works, with how each stands. */
export interface PlanProgress {
	readonly items: readonly ConversationPlanEntry[];
}
