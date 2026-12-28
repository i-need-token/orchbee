import type {
	ConversationAskedQuestions,
	ConversationRequestRecord,
} from './conversation-request-items';

/**
 * One Agent conversation as every source presents it: turns that a person's message starts, each
 * with what the Agent did and said, and between them the marks where the conversation was compacted
 * or rewound. Local transcript files are the first source; the Server's records of a running Agent
 * are to be the next, so nothing here names a file.
 */
export interface AgentConversation {
	readonly source: AgentConversationSource;
	/** The Agent's own id for the conversation, or a name the source gives it where it has none. */
	readonly id: string;
	readonly title: string | null;
	/** The folder the Agent worked in, as the Agent records it. */
	readonly workspace: string | null;
	readonly entries: readonly ConversationEntry[];
	/**
	 * Whether the entries start partway through: what came before is still being read, so the first
	 * turn may lack its start.
	 */
	readonly truncatedStart: boolean;
	/**
	 * The number of the last step in the Agent's record, which leaves out the error that ends a turn at
	 * the step after it; null for an Agent whose record numbers none.
	 */
	readonly lastStep: number | null;
	/**
	 * The id that the next message the Agent writes gets once its record has it, under which one shows
	 * while it is written; null where the record does not tell.
	 */
	readonly nextMessage: string | null;
	/** For a subagent's conversation, the conversation of the Agent that started it. */
	readonly parent: ConversationLink | null;
	/** The pull request the Agent opened, the last where it opened several; null for none. */
	readonly pullRequest: ConversationPullRequest | null;
	/**
	 * How much of its model's context the conversation takes; null where the record does not tell, as
	 * before the first answer.
	 */
	readonly context: ConversationContextSize | null;
	/**
	 * What the Agent started and went on without waiting for, and has not reported ended, in the order
	 * it started. A subagent whose state is `unknown` here may have ended without the conversation
	 * being told, which its own conversation knows.
	 */
	readonly background: readonly BackgroundTask[];
}

/**
 * How much of its model's context a conversation takes: as the model counted it for its last answer,
 * that answer included, or nothing told since the Agent compacted it.
 */
export type ConversationContextSize =
	| { readonly kind: 'compacted' }
	| { readonly kind: 'counted'; readonly tokens: number };

/** A pull request an Agent opened, as it recorded it. */
export interface ConversationPullRequest {
	readonly url: string;
	/** Null where the record gives none. */
	readonly number: number | null;
}

/** Which Agent wrote a conversation. */
export type AgentConversationSource = 'antigravity' | 'claude-code' | 'codex';

export type ConversationEntry = ConversationSeparator | ConversationTurn;

/**
 * A message from the person and everything the Agent did until it stopped. A turn that a
 * compaction cut in two continues after the separator as a turn of its own without a prompt.
 */
export interface ConversationTurn {
	readonly kind: 'turn';
	readonly id: string;
	/** The message that started the turn; null where the record does not have one. */
	readonly prompt: ConversationUserMessage | null;
	/** In the order they happened: the process, then the answer. */
	readonly items: readonly ConversationItem[];
	/** Null while the turn goes on, as a source that follows the Agent as it works reports. */
	readonly ending: ConversationTurnEnding | null;
	/**
	 * For an interrupted turn, whether its record says only that it was called off, as it does both
	 * where the person stopped it and where the Agent's program ended; absent where the person did.
	 */
	readonly calledOff?: boolean | undefined;
	readonly startedAt: number | null;
	/**
	 * How long the Agent worked, as recorded or from the first to the last record's time; null while
	 * the turn goes on, and where these are the same.
	 */
	readonly durationMs: number | null;
	/** Whether the turn carries on one that a separator interrupted. */
	readonly continued: boolean;
	/** Whether a compaction cut the turn, which goes on after its line; absent for one it did not. */
	readonly compacted?: boolean | undefined;
	/** Records of the turn that no reader recognizes, kept so that nothing goes missing. */
	readonly unrecognized: readonly ConversationUnrecognized[];
}

/**
 * How a turn ended: the Agent finished, the person stopped it, an error ended it, or the record
 * stops before any of these.
 */
type ConversationTurnEnding = 'completed' | 'failed' | 'interrupted' | 'unfinished';

/**
 * What the Agent is doing now, as a source that follows it as it works reports: working on a turn,
 * waiting for the person, waiting between turns for a command to end that the person ran in their own
 * shell, idle between turns, exited, starting again after it exited, out of reach, or in a state its
 * reports no longer tell.
 */
export interface ConversationActivity {
	readonly state:
		| 'awaiting-command'
		| 'disconnected'
		| 'ended'
		| 'idle'
		| 'opening'
		| 'unknown'
		| 'waiting'
		| 'working';
	/** What the Agent says it is doing, in its own words; null where it says nothing. */
	readonly label: string | null;
	/** When the turn under way started; null between turns. */
	readonly turnStartedAt: number | null;
	/** When the Agent started compacting what came before; null while it does not. */
	readonly compactingSince: number | null;
	/** The model's service failed and the Agent tries again; null while it does not. */
	readonly retry: ConversationRetry | null;
	/** Whether the person asked the Agent to stop and it has not stopped yet. */
	readonly stopping: boolean;
}

/** The Agent's next try at a request its model's service failed: which, of how many, and when. */
export interface ConversationRetry {
	readonly attempt: number;
	/** Null where the Agent does not say how many times it tries. */
	readonly attempts: number | null;
	readonly at: number;
}

/**
 * A mark between turns. `compaction` is where the Agent summarized what came before to free its
 * context; `rewind` holds the turns the person went back past, which the conversation no longer
 * follows; `settings` is where the Agent's model, effort or a mode changed.
 */
export interface ConversationSeparator {
	readonly kind: 'separator';
	readonly id: string;
	readonly separator: 'compaction' | 'fork' | 'rewind' | 'settings';
	readonly time: number | null;
	readonly compaction: ConversationCompaction | null;
	/**
	 * For a fork, the conversation it left here, by the Agent's own id, which goes on without what
	 * follows; null for any other.
	 */
	readonly origin: string | null;
	/** For a rewind, the turns left behind. */
	readonly turns: readonly ConversationTurn[];
	/** For a settings change, each value that changed at once, in the order the Agent reported them. */
	readonly settings: readonly ConversationSettingChange[];
}

/** One of the Agent's settings that took a new value. */
export interface ConversationSettingChange {
	readonly category: 'effort' | 'mode' | 'model';
	/** The new value as the Agent names it, such as `Opus 5.5`, `high` or `plan`. */
	readonly value: string;
}

export interface ConversationCompaction {
	/** The summary the Agent continued from; null where the source does not keep it readable. */
	readonly summary: ConversationText | null;
	readonly trigger: 'automatic' | 'manual' | null;
	readonly tokensBefore: number | null;
	readonly tokensAfter: number | null;
}

/**
 * A question the person asked the Agent on the side, as `/btw` asks one, which the Agent answers
 * apart from its conversation and then forgets: neither its record nor its later turns keep the
 * question or the answer, so only the view it showed in has them, for as long as that view holds the
 * conversation.
 */
export interface ConversationSideQuestion {
	/** The view's own id for it. */
	readonly id: string;
	readonly question: string;
	/**
	 * When it was asked, or first seen asked, where the person asked it in the Agent's terminal; null
	 * for one first seen once it was answered, as after the window opened again.
	 */
	readonly time: number | null;
	/**
	 * The entry the Agent's record ended with when it was asked, the turn under way or the last one,
	 * which it shows after; null where the record held nothing yet.
	 */
	readonly after: string | null;
	/**
	 * Where it stands: the Agent answers it, while a turn is under way too; it answered; or it is gone
	 * without an answer, cancelled or stopped.
	 */
	readonly state: 'answered' | 'answering' | 'unanswered';
	/** The answer's Markdown once it is answered; null before, and where its words could not be had. */
	readonly answer: string | null;
	/** Whether it can be cancelled now, while the Agent's screen answers it. */
	readonly canCancel: boolean;
}

export type ConversationItem =
	| ConversationAskedQuestions
	| ConversationAssistantMessage
	| ConversationError
	| ConversationNotice
	| ConversationPlan
	| ConversationRequestRecord
	| ConversationThinking
	| ConversationToolStep
	| ConversationUserMessage;

interface ConversationItemBase {
	/** Unique in its conversation and the same each time the source is read. */
	readonly id: string;
	readonly time: number | null;
}

export interface ConversationUserMessage extends ConversationItemBase {
	readonly kind: 'user-message';
	readonly text: ConversationText;
	readonly images: readonly ConversationImage[];
	/** Files the person attached, by the path the Agent names each by. */
	readonly files: readonly string[];
	/**
	 * The message in the order it was written, where it holds text the Agent marks as pasted; empty
	 * for a message without any.
	 */
	readonly parts: readonly ConversationMessagePart[];
	/**
	 * Typed and sent, sent while the Agent was busy, a command of the Agent's such as `/compact`, or a
	 * shell command the person ran through the Agent.
	 */
	readonly via: 'command' | 'queued' | 'shell' | 'typed';
	/** Whether the Agent took it in its Plan mode, in which it only plans what the message asks for. */
	readonly planned: boolean;
	/** What a shell command the person ran printed, or a command of the Agent's answered at once. */
	readonly output: ConversationText | null;
	/** How many lines a shell command printed before those in `output`, which the Agent leaves out. */
	readonly outputBefore: number;
	/** Whether the shell command still runs; what it prints shows once it ended. */
	readonly running: boolean;
	/** For a message sent from the view that the Agent has not taken yet, how it was sent; null once taken. */
	readonly sending: ConversationSending | null;
}

/**
 * A message the view sent that its Agent has not confirmed taking: the view's own id for it, which
 * the Agent's copy of the message replaces in place, and when it was sent.
 */
export interface ConversationSending {
	readonly localId: string;
	readonly sentAt: number;
}

/** Part of a person's message: what they typed, or a block they pasted, which shows folded. */
export type ConversationMessagePart =
	| { readonly kind: 'pasted'; readonly text: ConversationText; readonly lines: number }
	| { readonly kind: 'typed'; readonly text: string };

export interface ConversationAssistantMessage extends ConversationItemBase {
	readonly kind: 'assistant-message';
	/** Markdown. */
	readonly text: ConversationText;
	/**
	 * Whether the Agent marked the message as its answer, as a remark along the way, or as a note to
	 * the person that it wrote while it went on working; null where its records do not say, and the
	 * view takes the messages after the last step as the answer.
	 */
	readonly role: 'answer' | 'commentary' | 'note' | null;
	/**
	 * Whether the Agent is still writing it, as a source that follows the Agent as it works shows the
	 * text as it comes; a record holds only what was written.
	 */
	readonly writing: boolean;
}

export interface ConversationThinking extends ConversationItemBase {
	readonly kind: 'thinking';
	/** Null where the Agent keeps its thinking unreadable, as encrypted or redacted. */
	readonly text: ConversationText | null;
	/** Whether the text is only a heading the Agent gave its thinking, with nothing more to read. */
	readonly heading: boolean;
	readonly durationMs: number | null;
}

/** What a step did, as a person would say it. */
export type ConversationToolAction =
	/** Put questions to the person, and waited for their answers. */
	| 'ask'
	| 'create'
	| 'delete'
	| 'edit'
	/** Made an image. */
	| 'image'
	| 'mcp'
	/** Sent another Agent a message or a further task. */
	| 'message'
	/** Started watching something in the background, such as a log. */
	| 'monitor'
	| 'other'
	| 'plan'
	| 'read'
	| 'run'
	/** Set or cancelled a schedule. */
	| 'schedule'
	| 'search'
	| 'skill'
	/** Stopped another Agent or a background task. */
	| 'stop'
	| 'subagent'
	/** Waited a while, or for another Agent. */
	| 'wait'
	| 'web';

/**
 * How a step stands. `background` is a command or Agent that went on after the step returned;
 * `running` is a step whose record ends before its result; `awaiting-approval` one the Agent waits
 * for the person to allow; `denied` is a step the person declined; `blocked` one that a rule of the
 * Agent's or a hook stopped.
 */
export type ConversationToolStatus =
	| 'awaiting-approval'
	| 'background'
	| 'blocked'
	| 'cancelled'
	| 'denied'
	| 'failed'
	| 'interrupted'
	| 'running'
	| 'succeeded'
	| 'timed-out'
	| 'unknown';

/** A tool the Agent used, with its result. */
export interface ConversationToolStep extends ConversationItemBase {
	readonly kind: 'tool';
	readonly action: ConversationToolAction;
	/** The tool's name as the Agent calls it. */
	readonly toolName: string;
	/** What the step acted on, in one line: a path, a query or a command; null where it names none. */
	readonly subject: string | null;
	readonly status: ConversationToolStatus;
	readonly durationMs: number | null;
	readonly command: ConversationCommand | null;
	readonly changes: readonly ConversationFileChange[];
	readonly plan: readonly ConversationPlanEntry[] | null;
	readonly subagent: ConversationSubagent | null;
	/** The MCP server of an MCP tool. */
	readonly server: string | null;
	/** How many results a search found, where the Agent recorded it. */
	readonly matches: number | null;
	/** The arguments as the Agent wrote them. */
	readonly input: ConversationText | null;
	/** What the tool returned, as the Agent saw it. */
	readonly output: ConversationText | null;
	/** Where the output is not all the tool printed. */
	readonly outputCut: ConversationOutputCut | null;
	/** Why the step failed or was blocked, where the record says. */
	readonly failure: ConversationStepFailure | null;
	/** The part of a file a read took, where it took only part of it. */
	readonly readRange: ConversationReadRange | null;
	/** Images the step's result holds: a file it looked at, or one it made. */
	readonly images: readonly ConversationImage[];
	/** The pages a web step found or opened. */
	readonly sources: readonly ConversationSource[];
	/** Where a search looked, where the Agent limited it: a folder or a pattern of file names. */
	readonly scope: string | null;
	/** What a message step sent another Agent. */
	readonly message: ConversationStepMessage | null;
	/** The other Agent or background task a step messaged, stopped or waited for. */
	readonly target: ConversationTarget | null;
	/** The schedule a schedule step set or cancelled. */
	readonly schedule: ConversationSchedule | null;
	/** The id of the background task the step started, which the notices about the task name. */
	readonly backgroundId: string | null;
	/**
	 * What becomes of the questions the step puts to the person if its turn is over, as long as they
	 * may still be answered; absent for any other step.
	 */
	readonly asks?: ConversationRequestRecord | undefined;
}

interface ConversationCommand {
	readonly commandLine: string;
	/** What the command does in a few words, as the Agent described it; null where it did not. */
	readonly description: string | null;
	readonly exitCode: number | null;
	/** The Agent's word that a nonzero exit code is no failure, as when a search finds nothing. */
	readonly exitNote: string | null;
	readonly workingDirectory: string | null;
	/** What the Agent wrote to the running command, in order. */
	readonly stdin: readonly string[];
}

/** How a step's output falls short: the Agent kept only part of it, or saved all of it to a file. */
export type ConversationOutputCut =
	| { readonly kind: 'agent' }
	| { readonly kind: 'file'; readonly path: string };

/**
 * Why a step did not do what it set out to: a cause the view words itself where the Agent's words
 * follow a known pattern, the status code of a page that did not open, and the Agent's own words.
 */
export interface ConversationStepFailure {
	readonly reason: ConversationFailureReason | null;
	readonly httpStatus: number | null;
	/** One line. */
	readonly text: string | null;
}

export type ConversationFailureReason =
	| 'changed-since-read'
	| 'file-not-found'
	| 'file-too-large'
	| 'no-change'
	| 'not-read'
	| 'text-ambiguous'
	| 'text-not-found';

/** The lines a read took, or only that it took part of the file where the record does not say which. */
export type ConversationReadRange =
	| { readonly kind: 'lines'; readonly start: number; readonly end: number }
	| { readonly kind: 'cut' };

/** A web page a step found or opened. */
export interface ConversationSource {
	readonly url: string;
	readonly title: string | null;
}

interface ConversationStepMessage {
	/** Markdown; empty where the Agent keeps it encrypted. */
	readonly text: ConversationText;
	/** Whether it gave the other Agent a further task rather than only telling it something. */
	readonly task: boolean;
}

/**
 * Another Agent, the main Agent in a subagent's conversation, every subagent at once, or a background
 * task, by its name and, where the record has one, its id.
 */
export interface ConversationTarget {
	readonly kind: 'main' | 'subagent' | 'subagents' | 'task';
	/** A subagent's name, or a task's command. */
	readonly name: string | null;
	/** A subagent's conversation id, or a task's id. */
	readonly id: string | null;
}

export interface ConversationSchedule {
	readonly change: 'cancelled' | 'set';
	/** When it fires, in the Agent's words. */
	readonly description: string | null;
	/** For a timer that fires once, how long after it was set. */
	readonly afterMs: number | null;
}

export interface ConversationFileChange {
	readonly path: string;
	readonly change: 'created' | 'deleted' | 'edited' | 'moved';
	/** The new path of a moved file. */
	readonly movedTo: string | null;
	readonly added: number | null;
	/** Null where the record does not say, as when all of a file is written anew. */
	readonly removed: number | null;
	/**
	 * A unified diff of the change, where the record holds one. A hunk that has lines and yet starts at
	 * line 0 does not say where in the file it is.
	 */
	readonly diff: ConversationText | null;
	/** How many more lines the change has than `diff`, of which only the Agent's screen is at hand. */
	readonly unshown?: number;
}

/** A plan the Agent wrote for the person to read before it works, as its card shows it. */
export interface ConversationPlan extends ConversationItemBase {
	readonly kind: 'plan';
	/** Markdown. */
	readonly text: ConversationText;
	/**
	 * Where the person stands on it: asked to approve it, approved, rejected, or replaced by a newer
	 * plan before they decided; null for a plan the Agent asks no one to approve, or where its record
	 * does not say.
	 */
	readonly review: 'approved' | 'awaiting' | 'rejected' | 'superseded' | null;
	/** Whether the Agent asked them to approve it, whatever became of that since. */
	readonly asked: boolean;
	/** The file the plan is, where the Agent keeps it in one. */
	readonly path: string | null;
	/** What the Agent calls it, where it has a name for it, such as its file's; null for just a plan. */
	readonly name: string | null;
}

export interface ConversationPlanEntry {
	readonly text: string;
	readonly status: 'completed' | 'failed' | 'in-progress' | 'pending' | 'skipped';
}

export interface ConversationSubagent {
	/** What the Agent calls it: a short description of its task, a nickname or a role. */
	readonly name: string | null;
	readonly agentType: string | null;
	/** What the main Agent asked of it, Markdown; empty where the Agent keeps it encrypted. */
	readonly task: ConversationText | null;
	readonly state: ConversationSubagentState;
	/** When it was last set to work, which counts while it works; null where the record does not say. */
	readonly since: number | null;
	/** What it sent back, Markdown. */
	readonly result: ConversationText | null;
	/** Whether it ran on while the main Agent went on. */
	readonly background: boolean;
	/** The model and reasoning effort it was started with, where the main Agent chose them. */
	readonly model: string | null;
	readonly effort: string | null;
	/** How many subagents it started itself, where the record says. */
	readonly spawned: number | null;
	/** Where the subagent's own conversation is; the host decides whether it can open it. */
	readonly conversation: ConversationLink | null;
}

/**
 * How a subagent stands, as the last report of the Agent's says: `idle` is one that finished and can
 * take more work; `unknown` one whose last report is too old to tell.
 */
export type ConversationSubagentState =
	| 'failed'
	| 'finished'
	| 'idle'
	| 'running'
	| 'starting'
	| 'stopped'
	| 'unknown'
	| 'waiting';

/** A conversation the host can find by this id. */
export interface ConversationLink {
	readonly id: string;
}

/** Something the Agent started and went on without waiting for: a command, a subagent, a watch or a schedule. */
export interface BackgroundTask {
	readonly id: string;
	readonly kind: 'command' | 'monitor' | 'schedule' | 'subagent';
	/** The command, of however many lines, the subagent's name, or what the schedule does. */
	readonly title: string;
	/** What the Agent says the command does, which names its step too; null where it says nothing. */
	readonly description: string | null;
	/** As the Agent last reported it; `unknown` where its reports no longer tell. */
	readonly state: 'running' | 'unknown' | 'waiting';
	readonly startedAt: number | null;
	/** When a schedule fires next. */
	readonly nextFireAt: number | null;
	/** When it is over by itself at the latest, reported or not; null where it goes on until it ends. */
	readonly endsAt: number | null;
	/** The step that started the task; null where the source does not tie it to one. */
	readonly stepId: string | null;
	/** A subagent's own conversation. */
	readonly conversation: ConversationLink | null;
	readonly canStop: boolean;
}

/**
 * Something the Agent was told or showed that neither person nor model wrote: a background task
 * finishing, a message from another Agent, a command's output, a recap.
 */
export interface ConversationNotice extends ConversationItemBase {
	readonly kind: 'notice';
	readonly topic: ConversationNoticeTopic;
	readonly text: ConversationText;
	/** For a command's output, the command, as `/cost`. */
	readonly command: string | null;
	/**
	 * For a goal, how it stands: being worked on, paused, reached, or not reached yet as the Agent was
	 * about to stop, for which it goes on by itself.
	 */
	readonly goal: 'active' | 'complete' | 'paused' | 'unfinished' | null;
	/**
	 * For a notice about a background task or a subagent, the id of the step that started it; and how
	 * the task ended, where the notice says.
	 */
	readonly task: ConversationTaskReport | null;
}

/**
 * What a notice is about: Orchbee stopped allowing the Agent's routine confirmations, a command's
 * output, a goal, a hook's message, a message from another Agent, a recap of what happened while the
 * person was away, the Agent started again, which ended all it had running in the background, a
 * schedule that fired, all subagents stopped, a background task or subagent that finished, or
 * anything else the Agent showed.
 */
export type ConversationNoticeTopic =
	| 'auto-allow-stopped'
	| 'command'
	| 'goal'
	| 'hook'
	| 'message'
	| 'recap'
	| 'restarted'
	| 'schedule'
	| 'subagents-stopped'
	| 'system'
	| 'task';

/** What a notice says of a background task or subagent: which, and how it ended. */
export interface ConversationTaskReport {
	/** A subagent by the words its card names it by, or a task by its command's first line. */
	readonly target: ConversationTarget | null;
	/**
	 * A background task's command as the step that started it gave it, all of it, with what the
	 * Agent said there that it does; null for anything else, or where the record does not hold the
	 * step.
	 */
	readonly command: Pick<ConversationCommand, 'commandLine' | 'description'> | null;
	readonly state: 'failed' | 'finished' | 'stopped' | null;
	readonly exitCode: number | null;
	/** What it sent back, Markdown. */
	readonly result: ConversationText | null;
}

export interface ConversationError extends ConversationItemBase {
	readonly kind: 'error';
	readonly cause: ConversationErrorCause;
	/** When a usage limit lifts, where the Agent said. */
	readonly resetsAt: number | null;
	/** The error as the Agent recorded it. */
	readonly text: ConversationText;
}

/**
 * What an error was: a usage limit, a failure of the model's service, no way through to it, a
 * sign-in that expired, an account or billing problem, a conversation too long for the model, an
 * answer cut off at its length limit, a request the model declined, or anything else.
 */
export type ConversationErrorCause =
	| 'account'
	| 'cut-off'
	| 'network'
	| 'other'
	| 'refused'
	| 'server'
	| 'sign-in'
	| 'too-long'
	| 'usage-limit';

/** A record no reader recognizes, by the type name it carries. */
export interface ConversationUnrecognized {
	readonly id: string;
	readonly typeName: string;
	/** The record itself. */
	readonly record: ConversationContentReference;
}

/**
 * Text the view shows: whole when it is short, otherwise its start, its full length, and where to
 * read all of it once someone asks.
 */
export type ConversationText =
	| { readonly kind: 'inline'; readonly text: string }
	| {
			readonly kind: 'deferred';
			/** The start of the text. */
			readonly preview: string;
			/** The end of the text, where its last lines tell most, as a failed command's do. */
			readonly tail: string | null;
			/** In UTF-16 code units, which is what the view counts. */
			readonly length: number;
			readonly reference: ConversationContentReference;
	  };

/** An image of a message: read when shown, or a file the record only names. */
export type ConversationImage =
	| {
			readonly kind: 'content';
			readonly mediaType: string;
			readonly reference: ConversationContentReference;
	  }
	| { readonly kind: 'file'; readonly path: string };

/** Content the source reads when the view asks for it; only the source knows what it holds. */
export interface ConversationContentReference {
	readonly token: string;
}

/**
 * What reading a reference gives: its text, an image's own data, or nothing where the source can no
 * longer read it, as a file changed since.
 */
export type ConversationContent =
	| { readonly kind: 'picture'; readonly picture: Blob }
	| { readonly kind: 'read'; readonly text: string }
	| { readonly kind: 'unreadable' };
