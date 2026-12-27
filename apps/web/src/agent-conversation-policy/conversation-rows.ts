import type {
	ConversationAskedQuestions,
	ConversationAssistantMessage,
	ConversationRetry,
	ConversationError,
	ConversationFailureReason,
	ConversationFileChange,
	ConversationLink,
	ConversationNotice,
	ConversationPlan,
	ConversationReadRange,
	ConversationRequestRecord,
	ConversationSchedule,
	ConversationSettingChange,
	ConversationSideQuestion,
	ConversationSubagent,
	ConversationSubagentState,
	ConversationTarget,
	ConversationText,
	ConversationThinking,
	ConversationToolStep,
	ConversationUnrecognized,
	ConversationUserMessage,
} from '../agent-conversation-model';

/** What a step did, as its row says it: each kind has one verb. */
export type StepKind =
	| 'ask'
	| 'background'
	| 'change'
	| 'find'
	| 'generate'
	| 'image'
	| 'list'
	| 'message'
	| 'monitor'
	| 'plan'
	| 'read'
	| 'run'
	| 'schedule'
	| 'search'
	| 'skill'
	| 'stop'
	| 'subagent'
	| 'tool'
	| 'wait'
	| 'web-open'
	| 'web-search';

/** What a line that sums steps up counts them by. */
export type FoldCategory =
	| 'change'
	| 'message'
	| 'read'
	| 'run'
	| 'search'
	| 'subagent'
	| 'tool'
	| 'wait'
	| 'web';

/** How a step ended, where that is out of the ordinary; `done` says nothing. */
export type StepOutcome =
	/** Waiting for the person to allow it. */
	| { readonly kind: 'awaiting' }
	| { readonly kind: 'background' }
	/** Something the Agent runs stopped it, with the reason it gave. */
	| { readonly kind: 'blocked'; readonly reason: string | null }
	| { readonly kind: 'declined' }
	| { readonly kind: 'done' }
	| { readonly kind: 'exit-code'; readonly code: number }
	/** The tool did not do it: for a reason the view names, a page's HTTP status, or neither. */
	| {
			readonly kind: 'failed';
			readonly reason: ConversationFailureReason | null;
			readonly httpStatus: number | null;
	  }
	| { readonly kind: 'interrupted' }
	/** Under way in a turn that goes on, since the step started where the source says when. */
	| { readonly kind: 'running'; readonly since: number | null }
	| { readonly kind: 'timed-out' }
	| { readonly kind: 'unknown' };

/**
 * A file's whole path in the parts its line gives way between, in this order, where the line is too
 * narrow for all of it: the start; the folder the file is in, from the separator before it; and the
 * file's name, from the separator before it.
 */
export interface PathParts {
	readonly start: string;
	readonly folder: string;
	readonly name: string;
}

/** A step as its row shows it, decided once so that the row only words it. */
export interface StepPresentation {
	readonly kind: StepKind;
	/** What the row names: a file's shown name, a command's first line, a query; null for none. */
	readonly subject: string | null;
	/** The whole path or command, where the subject shows only part of it. */
	readonly fullSubject: string | null;
	/**
	 * The subject in parts, where it is the whole path of a file outside the workspace, so that the
	 * path gives way in its middle; null where the subject gives way from its end.
	 */
	readonly subjectPath: PathParts | null;
	/** How many lines a command has, where it has more than one. */
	readonly commandLines: number;
	/**
	 * What a command does in a few words, as the Agent described it, which the row names in place of
	 * the command; null for a step that is not a command and where the Agent did not describe it.
	 */
	readonly description: string | null;
	readonly added: number | null;
	readonly removed: number | null;
	/** How many files a change step changed, and how it changed the one where it changed one. */
	readonly files: number;
	readonly change: ConversationFileChange['change'] | null;
	/** A moved file's new name, and its whole new path. */
	readonly movedTo: string | null;
	readonly movedToPath: string | null;
	readonly matches: number | null;
	readonly outcome: StepOutcome;
	/** Its duration where that is long enough to tell, otherwise null. */
	readonly durationMs: number | null;
	readonly tool: string;
	readonly server: string | null;
	/** A plan's finished and total entries. */
	readonly plan: { readonly done: number; readonly total: number } | null;
	/** The lines a read covered, where it read only part of a file. */
	readonly readRange: ConversationReadRange | null;
	/** The folder a search looked in, as the row names it. */
	readonly scope: string | null;
	/** Whom a message, a wait or a stop was for, its name cleaned for the row. */
	readonly target: ConversationTarget | null;
	/** Whether a message to a subagent gave it more work. */
	readonly followUp: boolean;
	readonly schedule: ConversationSchedule | null;
	/** How long a wait lasted, which its title says. */
	readonly waitedMs: number | null;
	/**
	 * Whether it was to read, list or change files, or to ask the person, and did not, which its title
	 * then says in place of what such a step did.
	 */
	readonly undone: boolean;
}

/** How many steps of a kind a line counts: files for changes and reads, steps for the rest. */
export interface FoldCount {
	readonly category: FoldCategory;
	readonly count: number;
	/** How many of them failed, where others did what they were to do. */
	readonly failed: number;
	/** Whether none of them read or changed the files it was to, which the line says in its place. */
	readonly undone: boolean;
}

/** What a line says of the steps it sums up: counts by kind, in the order the kinds came. */
export interface StepCounts {
	readonly counts: readonly FoldCount[];
	/** The steps none of the counts names. */
	readonly otherSteps: number;
}

/** What one fold line says of the part of a turn's process it folds. */
export interface FoldSummary extends StepCounts {
	/** How the turn ended, where that was out of the ordinary; only the turn's last fold says it. */
	readonly ending: 'failed' | 'interrupted' | 'truncated' | null;
	/**
	 * How long the turn took, which its first fold says in place of its counts; null on its other
	 * folds, and where the source does not say.
	 */
	readonly durationMs: number | null;
	/** Whether the turn ended normally without a written answer; only its last fold says it. */
	readonly noAnswer: boolean;
	/** The row of a process text much longer than the answer, which the line links to. */
	readonly longerExplanation: string | null;
	/** Whether the fold holds anything to open. */
	readonly expandable: boolean;
}

/** Where a list of files shows a file: its folders from where the list starts, then its name. */
export interface FilePlace {
	/** The folders, each followed by its separator; empty for a file in the folder the list starts from. */
	readonly directory: string;
	readonly name: string;
}

/** Where a list of files starts from, and where in it each file is. */
export interface FilePlaces {
	/** The folder the list starts from, where that is not the workspace. */
	readonly base: string | null;
	/** Each path the list was given, by that path. */
	readonly places: ReadonlyMap<string, FilePlace>;
}

/** A file a turn changed: every change the turn made to it, in order, and their lines summed up. */
export interface ChangedFile {
	readonly path: string;
	readonly place: FilePlace;
	readonly added: number | null;
	readonly removed: number | null;
	readonly created: boolean;
	readonly deleted: boolean;
	/** Where it was renamed to, as the list shows that path. */
	readonly movedTo: FilePlace | null;
	readonly changes: readonly ConversationFileChange[];
}

/**
 * What a notice about a background task or a subagent says, where its words follow the Agent's usual
 * pattern or its report says: how one ended, or that a subagent sent a message, in words safe to
 * show; any other notice shows in the Agent's own words.
 */
export type TaskNotice =
	| {
			readonly kind: 'background';
			readonly state: 'failed' | 'finished' | 'stopped';
			/**
			 * What the step that started it said it does, in the Agent's words, which names it as that
			 * step's line does; null where the step said nothing of it, or is not known.
			 */
			readonly description: string | null;
			/** Its command, all of it where the step that started it is known. */
			readonly command: string | null;
			readonly exitCode: number | null;
	  }
	| {
			readonly kind: 'subagent';
			readonly state: 'failed' | 'finished' | 'stopped';
			readonly name: string | null;
	  }
	| {
			readonly kind: 'message';
			/** Who sent it: a subagent, or the main Agent in a subagent's conversation. */
			readonly from: 'main' | 'subagent';
			readonly name: string | null;
	  };

/** What started a turn that the person did not start: a notice the Agent took up. */
export interface TurnTrigger {
	readonly notice: ConversationNotice;
	readonly task: TaskNotice | null;
}

/** A line across the conversation between turns. */
type ConversationDivider =
	| { readonly kind: 'compaction'; readonly summary: ConversationText | null }
	| { readonly kind: 'date'; readonly time: number }
	/** Where a fork left the conversation `origin`, by the Agent's own id. */
	| { readonly kind: 'fork'; readonly origin: string | null }
	/** In a subagent's conversation, where what it sent back to the Agent that started it begins. */
	| { readonly kind: 'handoff' }
	| { readonly kind: 'rewind'; readonly turns: number }
	| { readonly kind: 'settings'; readonly changes: readonly ConversationSettingChange[] };

/** Where a row shows: what to open for it to show, and its key once it does. */
export interface ConversationPlace {
	/** The turn the row is in, or for a line between turns, its own key; what opens is kept by it. */
	readonly scope: string;
	readonly key: string;
	/** The rows to open, outermost first. */
	readonly opens: readonly string[];
}

/** Part of a long answer that shows as a row of its own, from one block boundary to the next. */
export interface TextPiece {
	readonly start: number;
	readonly end: number;
}

interface RowBase {
	/** Stable while the conversation shows: the same content keeps its key as rows come and go. */
	readonly key: string;
	/** What the row's height depends on besides the width: its content and what is open in it. */
	readonly measureKey: string;
	/**
	 * Where opening or folding it changes what shows: its turn, or for a line between turns that
	 * opens, its own key; null for a row nothing opens.
	 */
	readonly turn: string | null;
	/** The fold line whose opened process it shows in; null outside one. */
	readonly fold: string | null;
	/**
	 * 0 at a turn's level, 1 in an opened process, 2 in an opened group, whose rows alone stand in
	 * from the column's start.
	 */
	readonly depth: 0 | 1 | 2;
	/** Whether the row itself is open, where it opens. */
	readonly open: boolean;
	/** The parts inside it that the person opened, such as a long output in full. */
	readonly parts: ReadonlySet<string>;
	/**
	 * The rows that show it and are open only by default while the turn goes on: the turn's process,
	 * by the fold line that folds it once the turn ends, and a group of steps under way. A view keeps
	 * them open while it is in sight and the view does not follow the latest.
	 */
	readonly autoOpen: readonly string[];
}

export interface DividerRow extends RowBase {
	readonly kind: 'divider';
	readonly divider: ConversationDivider;
}

/** Stands for what is still being read, as tall as it is guessed to be. */
export interface PlaceholderRow extends RowBase {
	readonly kind: 'placeholder';
	readonly height: number;
}

export interface MessageRow extends RowBase {
	readonly kind: 'message';
	readonly message: ConversationUserMessage;
	/** Whether the Agent read it partway through its turn. */
	readonly midTurn: boolean;
	/** Whether it is a question the person asked on the side, which the Agent's answer follows. */
	readonly aside: boolean;
	/** Whether it is the task the Agent that started a subagent gave it, which no person wrote. */
	readonly task: boolean;
}

export interface TriggerRow extends RowBase {
	readonly kind: 'trigger';
	readonly trigger: TurnTrigger;
}

export interface FoldRow extends RowBase {
	readonly kind: 'fold';
	/**
	 * What the person can send for the Agent to go on, on the last fold of a turn the record breaks off
	 * in, while the conversation ends with it; null for nothing.
	 */
	readonly resume: TurnResume | null;
	readonly summary: FoldSummary;
}

export interface StepRow extends RowBase {
	readonly kind: 'step';
	readonly step: ConversationToolStep;
	readonly presentation: StepPresentation;
	/** Whether its details show only the last lines of its output, as a turn's failed last step's. */
	readonly tail: boolean;
}

/** Steps that ended one after another, in one line that sums them up and opens to them. */
export interface GroupRow extends RowBase {
	readonly kind: 'group';
	readonly summary: StepCounts;
}

export interface TextRow extends RowBase {
	readonly kind: 'text';
	readonly message: ConversationAssistantMessage;
	/** An answer, a note the Agent left for the person while it went on, or a remark among its steps. */
	readonly role: 'answer' | 'note' | 'process';
	/** Where the row shows only part of a long text. */
	readonly piece: TextPiece | null;
	/** Whether the Agent is still writing it, which shows the text as it comes. */
	readonly writing: boolean;
	/**
	 * Whether it comes right under the person's message, with no process between, so that it follows
	 * the message as closely as a process would.
	 */
	readonly followsMessage: boolean;
}

export interface NoticeRow extends RowBase {
	readonly kind: 'notice';
	readonly notice: ConversationNotice;
	readonly task: TaskNotice | null;
}

export interface ErrorRow extends RowBase {
	readonly kind: 'error';
	readonly error: ConversationError;
	/** How many tries in a row failed, this one the last of them. */
	readonly tries: number;
	/** Whether the conversation ends with it, so that what the person can do about it is still to do. */
	readonly last: boolean;
	/** What the person can send to go on after it, while the conversation ends with it; null for nothing. */
	readonly resume: TurnResume | null;
}

/**
 * How the person goes on after a turn that did not get to its end: with the message again that the
 * Agent did nothing for, or by telling the Agent to carry on with what it had begun.
 */
export type TurnResume =
	| { readonly kind: 'again'; readonly text: string }
	| { readonly kind: 'continue' };

/** Errors in a row that did not stop the Agent, which tried again until it went on. */
export interface RetriesRow extends RowBase {
	readonly kind: 'retries';
	readonly errors: readonly ConversationError[];
	/** The last of them, whose words the row opens to. */
	readonly last: ConversationError;
}

/** The files a turn changed, and their lines summed up. */
export interface TurnChanges {
	readonly files: readonly ChangedFile[];
	/** The folder the files' places start from, where that is not the workspace. */
	readonly base: string | null;
	readonly added: number | null;
	readonly removed: number | null;
}

export interface ChangesRow extends RowBase, TurnChanges {
	readonly kind: 'changes';
	/** Whether it comes right under the turn's answer, whose room for its copy button stands between. */
	readonly followsAnswer: boolean;
}

export interface UnrecognizedRow extends RowBase {
	readonly kind: 'unrecognized';
	readonly record: ConversationUnrecognized;
}

/** Another subagent started with one, which its conversation switches to. */
export interface SubagentSibling {
	readonly stepId: string;
	readonly name: string | null;
	readonly state: ConversationSubagentState;
	readonly link: ConversationLink | null;
}

/** A subagent as its line shows it, decided once so that the line only words it. */
export interface SubagentPresentation {
	readonly name: string | null;
	readonly state: ConversationSubagentState;
	/** When it was last set to work; null unless it works now. */
	readonly since: number | null;
	/** How long it worked on its last task; null while it works, and where the record does not say. */
	readonly durationMs: number | null;
	/** How it ended, in a line: its result's first line, or why it failed. */
	readonly now: string | null;
	/** The model and effort it was given, where the Agent chose them for it. */
	readonly model: string | null;
	readonly effort: string | null;
	readonly agentType: string | null;
	/** The subagents started with it, itself among them; empty for one started alone. */
	readonly siblings: readonly SubagentSibling[];
}

export interface SubagentRow extends RowBase {
	readonly kind: 'subagent';
	readonly step: ConversationToolStep;
	readonly subagent: ConversationSubagent;
	readonly presentation: SubagentPresentation;
}

/** Subagents started together, in one line that counts them by state and opens to each. */
export interface SubagentGroupRow extends RowBase {
	readonly kind: 'subagents';
	readonly count: number;
	/** How many are in each state, the most first. */
	readonly states: readonly {
		readonly state: ConversationSubagentState;
		readonly count: number;
	}[];
}

/** One part of the Agent's thinking, where its process shows it, in a line that opens to its words. */
export interface ThinkingRow extends RowBase {
	readonly kind: 'thinking';
	readonly thinking: ConversationThinking;
}

/** A turn that thought and took no step, in a line above its answer that opens to the thinking. */
export interface ThoughtRow extends RowBase {
	readonly kind: 'thought';
	readonly durationMs: number | null;
	readonly thinking: readonly ConversationThinking[];
}

/**
 * What the Agent of a turn under way is doing, as its activity line says it: in its own words where
 * it says, or from what the turn shows last.
 */
export type ActivityPresentation =
	| { readonly kind: 'agent'; readonly label: string }
	| { readonly kind: 'compacting'; readonly since: number }
	/** Making a request again that failed, or, where it is not `reached`, never got to the model. */
	| { readonly kind: 'retrying'; readonly reached: boolean; readonly retry: ConversationRetry }
	| { readonly kind: 'stopping' }
	/** Waiting for the subagents it started, as many as are under way. */
	| { readonly kind: 'subagents'; readonly count: number }
	/** Thinking, under the heading the Agent gave its thinking where it gave one. */
	| { readonly kind: 'thinking'; readonly heading: string | null }
	| { readonly kind: 'unknown' }
	| { readonly kind: 'writing' };

/**
 * The last row of a turn under way, which says what the Agent is doing now: the step under way where
 * one is, in a line that opens as that step's own does, or otherwise its activity. A turn that waits
 * for the person has none, since what it waits for says so where they answer it.
 */
export interface ActivityRow extends RowBase {
	readonly kind: 'activity';
	readonly activity: ActivityPresentation;
	/**
	 * The step under way, as its line shows it under the activity row's key, so that what the person
	 * opened there stays open for the steps that follow; null where none is.
	 */
	readonly current: StepRow | null;
	/** When the turn started, from which its time counts; null where the source does not say. */
	readonly since: number | null;
}

/** What became of something the Agent asked of the person, in a line that opens to the answers. */
export interface RequestRow extends RowBase {
	readonly kind: 'request';
	/** Whether the turn starts with it, as with the person's decision on a plan. */
	readonly leads: boolean;
	readonly record: ConversationRequestRecord;
}

/** A plan the Agent wrote, in a card of its own with where the person stands on it. */
export interface PlanRow extends RowBase {
	readonly kind: 'plan';
	readonly plan: ConversationPlan;
}

/** Questions the Agent asked without stopping to wait, where it asked them. */
export interface AskedRow extends RowBase {
	readonly kind: 'asked';
	readonly asked: ConversationAskedQuestions;
}

/**
 * What the Agent made of a question the person asked on the side, under the question: its answer, or
 * where it stands, as waiting for the turn under way to end, being answered, or without an answer.
 */
export interface SideAnswerRow extends RowBase {
	readonly kind: 'side-answer';
	readonly question: ConversationSideQuestion;
	/**
	 * Whether it answers the newest question asked on the side, under which alone a quiet line says
	 * that neither the conversation nor the Agent keeps them.
	 */
	readonly newest: boolean;
}

/** One row of a conversation's list, the unit it draws and measures. */
export type ConversationRow =
	| ActivityRow
	| AskedRow
	| ChangesRow
	| DividerRow
	| ErrorRow
	| FoldRow
	| GroupRow
	| MessageRow
	| NoticeRow
	| PlaceholderRow
	| PlanRow
	| RequestRow
	| RetriesRow
	| SideAnswerRow
	| StepRow
	| SubagentGroupRow
	| SubagentRow
	| TextRow
	| ThinkingRow
	| ThoughtRow
	| TriggerRow
	| UnrecognizedRow;
