import type {
	ConversationAssistantMessage,
	ConversationError,
	ConversationFileChange,
	ConversationNotice,
	ConversationText,
	ConversationToolStep,
	ConversationUnrecognized,
	ConversationUserMessage,
} from '../agent-conversation-model';

/**
 * What a step did, as its row says it: each kind has one icon and one verb, and the kinds of a group
 * merge into one row.
 */
export type StepKind =
	| 'background'
	| 'change'
	| 'find'
	| 'image'
	| 'list'
	| 'plan'
	| 'read'
	| 'run'
	| 'search'
	| 'subagent'
	| 'tool'
	| 'web-open'
	| 'web-search';

/** The kinds of step that merge into one row where two or more follow one another. */
export type StepGroupKind = 'change' | 'read' | 'run' | 'search' | 'tool' | 'web';

/** What a fold line counts, in the order it names them. */
export type FoldCategory = 'change' | 'read' | 'run' | 'search' | 'subagent' | 'web';

/** How a step ended, where that is out of the ordinary; `done` says nothing. */
export type StepOutcome =
	| { readonly kind: 'background' }
	| { readonly kind: 'declined' }
	| { readonly kind: 'done' }
	| { readonly kind: 'exit-code'; readonly code: number }
	| { readonly kind: 'failed' }
	| { readonly kind: 'interrupted' }
	| { readonly kind: 'unknown' };

/** A step as its row shows it, decided once so that the row only words it. */
export interface StepPresentation {
	readonly kind: StepKind;
	/** What the row names: a file's shown name, a command's first line, a query; null for none. */
	readonly subject: string | null;
	/** The whole path or command, where the subject shows only part of it. */
	readonly fullSubject: string | null;
	/** How many lines a command has, where it has more than one. */
	readonly commandLines: number;
	readonly added: number | null;
	readonly removed: number | null;
	/** How many files a change step changed, and how it changed the one where it changed one. */
	readonly files: number;
	readonly change: ConversationFileChange['change'] | null;
	/** A moved file's new name. */
	readonly movedTo: string | null;
	readonly matches: number | null;
	readonly outcome: StepOutcome;
	/** Its duration where that is long enough to tell, otherwise null. */
	readonly durationMs: number | null;
	readonly tool: string;
	readonly server: string | null;
	/** A plan's finished and total entries. */
	readonly plan: { readonly done: number; readonly total: number } | null;
}

/** Steps of one kind that follow one another, as their one row sums them up. */
export interface StepGroupSummary {
	readonly kind: StepGroupKind;
	/** Files for changes and reads, steps for the rest. */
	readonly count: number;
	readonly failed: number;
	readonly added: number | null;
	readonly removed: number | null;
}

export interface FoldCount {
	readonly category: FoldCategory;
	readonly count: number;
	readonly failed: number;
}

/** What one fold line says of the part of a turn's process it folds. */
export interface FoldSummary {
	/** How the turn ended, where that was out of the ordinary; only the turn's last fold says it. */
	readonly ending: 'failed' | 'interrupted' | 'truncated' | null;
	/** Only the turn's last fold carries the turn's duration. */
	readonly durationMs: number | null;
	readonly counts: readonly FoldCount[];
	/** The steps none of the counts names. */
	readonly otherSteps: number;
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
 * What a notice about a background task says, where its words follow the Agent's usual pattern;
 * any other notice shows in the Agent's own words.
 */
export type TaskNotice =
	| {
			readonly kind: 'background';
			readonly state: 'failed' | 'finished' | 'stopped';
			readonly command: string;
			readonly exitCode: number | null;
	  }
	| {
			readonly kind: 'subagent';
			readonly state: 'failed' | 'finished' | 'stopped';
			readonly name: string;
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
	| { readonly kind: 'rewind'; readonly turns: number };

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
	/** 0 at a turn's level, 1 in an opened process, 2 in an opened group. */
	readonly depth: 0 | 1 | 2;
	/** Whether the row itself is open, where it opens. */
	readonly open: boolean;
	/** The parts inside it that the person opened, such as a long output in full. */
	readonly parts: ReadonlySet<string>;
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
}

export interface TriggerRow extends RowBase {
	readonly kind: 'trigger';
	readonly trigger: TurnTrigger;
}

export interface FoldRow extends RowBase {
	readonly kind: 'fold';
	readonly summary: FoldSummary;
}

export interface StepRow extends RowBase {
	readonly kind: 'step';
	readonly step: ConversationToolStep;
	readonly presentation: StepPresentation;
	/** Whether its details show only the last lines of its output, as a turn's failed last step's. */
	readonly tail: boolean;
}

export interface GroupRow extends RowBase {
	readonly kind: 'group';
	readonly group: StepGroupSummary;
}

export interface TextRow extends RowBase {
	readonly kind: 'text';
	readonly message: ConversationAssistantMessage;
	readonly role: 'answer' | 'process';
	/** Where the row shows only part of a long text. */
	readonly piece: TextPiece | null;
}

export interface NoticeRow extends RowBase {
	readonly kind: 'notice';
	readonly notice: ConversationNotice;
	readonly task: TaskNotice | null;
}

export interface ErrorRow extends RowBase {
	readonly kind: 'error';
	readonly error: ConversationError;
}

export interface ChangesRow extends RowBase {
	readonly kind: 'changes';
	readonly files: readonly ChangedFile[];
	/** The folder the files' places start from, where that is not the workspace. */
	readonly base: string | null;
	readonly added: number | null;
	readonly removed: number | null;
}

export interface UnrecognizedRow extends RowBase {
	readonly kind: 'unrecognized';
	readonly record: ConversationUnrecognized;
}

/** One row of a conversation's list, the unit it draws and measures. */
export type ConversationRow =
	| ChangesRow
	| DividerRow
	| ErrorRow
	| FoldRow
	| GroupRow
	| MessageRow
	| NoticeRow
	| PlaceholderRow
	| StepRow
	| TextRow
	| TriggerRow
	| UnrecognizedRow;
