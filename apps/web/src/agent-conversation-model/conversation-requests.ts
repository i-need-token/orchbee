import type { ConversationFileChange, ConversationText } from './agent-conversation';

/**
 * Something the Agent asks of the person: an approval, questions, or a plan to review. Most stop the
 * Agent until answered; some it asks and works on. A request whose content changes is a new request
 * with a new id, so that an answer meant for one never reaches the next.
 */
export type PendingRequest = PendingApproval | PendingPlanReview | PendingQuestions;

interface PendingRequestBase {
	readonly id: string;
	/** The main conversation's Agent, or a subagent of it. */
	readonly origin: PendingRequestOrigin;
	/** Whether the Agent stopped to wait for the answer. */
	readonly blocking: boolean;
	readonly createdAt: number;
	/** When the Agent decides by itself, where it says; null where it waits as long as it takes. */
	readonly expiresAt: number | null;
	readonly state: 'open' | 'resolved' | 'submitting';
	/** Who handled the request and what they chose; null until it is resolved. */
	readonly resolution: PendingResolution | null;
	/** The option the cursor is on in the Agent's terminal, which focus lands on first; null where unknown. */
	readonly cursor: string | null;
}

export interface PendingApproval extends PendingRequestBase {
	readonly kind: 'approval';
	readonly approval: ConversationApproval;
}

interface PendingQuestions extends PendingRequestBase {
	readonly kind: 'question';
	readonly questions: ConversationQuestionSet;
}

interface PendingPlanReview extends PendingRequestBase {
	readonly kind: 'plan-review';
	readonly review: ConversationPlanReview;
}

type PendingRequestOrigin =
	| { readonly kind: 'main' }
	| {
			readonly kind: 'subagent';
			/** What the main Agent calls the subagent; null where it gives no name. */
			readonly name: string | null;
			/** The step that started the subagent; null where the source does not tie it to one. */
			readonly stepId: string | null;
	  };

/**
 * How a request ended: answered here, in the Agent's terminal or elsewhere first, allowed by
 * Orchbee's automatic approval, decided by the Agent when its time ran out, or void because the turn
 * ended.
 */
interface PendingResolution {
	readonly by: 'elsewhere' | 'here' | 'orchbee' | 'timed-out' | 'void';
	/** What was chosen, in a line, as the record of the request repeats it; null where unknown. */
	readonly summary: string | null;
}

/** What an approval asks to allow. Only the parts its subject has are set. */
interface ConversationApproval {
	readonly subject: 'command' | 'create' | 'delete' | 'edit' | 'move' | 'other' | 'tool' | 'trust';
	/**
	 * The Agent's own words where they are the question, as for a choice of its own, trusting a
	 * folder, or a subject no other part describes; null where the subject says it all.
	 */
	readonly prompt: string | null;
	/** The command in full, exactly as it would run. */
	readonly command: string | null;
	/** Where the command runs, where that is not the conversation's folder. */
	readonly workingDirectory: string | null;
	/** The Agent's word that the command runs outside its sandbox; null where it says nothing. */
	readonly sandboxNote: string | null;
	/** The file to create, delete or move. */
	readonly path: string | null;
	/** Where a moved file goes. */
	readonly destination: string | null;
	/** The changes an edit or a new file makes, with their diffs. */
	readonly changes: readonly ConversationFileChange[];
	/** The tool to call, its server for an MCP tool, and its arguments as the Agent wrote them. */
	readonly tool: ConversationApprovalTool | null;
	readonly options: readonly ApprovalOption[];
	/** Whether the person can change the command before it runs. */
	readonly editable: boolean;
}

interface ConversationApprovalTool {
	readonly name: string;
	readonly server: string | null;
	readonly input: ConversationText | null;
}

/** One of the answers the Agent offers, in its terminal's order. */
interface ApprovalOption {
	readonly id: string;
	/**
	 * What the option does where Orchbee can tell, which its words then say in Orchbee's terms;
	 * `other` keeps the Agent's words alone.
	 */
	readonly kind: 'allow-always' | 'allow-once' | 'other' | 'reject' | 'reject-with-feedback';
	/** The option's words in the Agent's terminal. */
	readonly original: string;
	/** What allowing always covers from then on, such as a command prefix; null where it does not say. */
	readonly scope: string | null;
	/** Whether the Agent marks the option dangerous; Orchbee never judges it. */
	readonly danger: boolean;
	/** Whether choosing it writes to the Agent's own settings. */
	readonly writesAgentConfig: boolean;
}

/** Questions the Agent asks at once, which one answer carries back. */
interface ConversationQuestionSet {
	readonly questions: readonly ConversationQuestion[];
	/** Whether the Agent takes an answer that leaves some questions unanswered. */
	readonly allowsPartial: boolean;
	/** The way out without an answer, in the Agent's own words; null where it offers none. */
	readonly dismiss: string | null;
}

interface ConversationQuestion {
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
}

interface ConversationQuestionOption {
	readonly id: string;
	readonly label: string;
	readonly description: string | null;
	/** What choosing it would look like, which shows beside the options; null for none. */
	readonly preview: string | null;
	/** Whether the Agent marks it recommended; Orchbee never does. */
	readonly recommended: boolean;
}

/** A plan the Agent wrote and waits for the person to approve. */
interface ConversationPlanReview {
	/** The step whose plan card holds the plan; null where the plan is not in the conversation. */
	readonly planItemId: string | null;
	readonly options: readonly ApprovalOption[];
}

/** The list of steps the Agent keeps while it works, with how each stands. */
export interface PlanProgress {
	readonly items: readonly PlanProgressItem[];
}

interface PlanProgressItem {
	readonly text: string;
	readonly state: 'doing' | 'done' | 'failed' | 'skipped' | 'todo';
}
