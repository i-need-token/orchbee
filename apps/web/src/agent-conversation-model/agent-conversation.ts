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
	readonly ending: ConversationTurnEnding;
	readonly startedAt: number | null;
	/** How long the Agent worked, as recorded or from the first to the last record's time. */
	readonly durationMs: number | null;
	/** Whether the turn carries on one that a separator interrupted. */
	readonly continued: boolean;
	/** Records of the turn that no reader recognizes, kept so that nothing goes missing. */
	readonly unrecognized: readonly ConversationUnrecognized[];
}

/**
 * How a turn ended: the Agent finished, the person stopped it, an error ended it, or the record
 * stops before any of these.
 */
type ConversationTurnEnding = 'completed' | 'failed' | 'interrupted' | 'unfinished';

/**
 * A mark between turns. `compaction` is where the Agent summarized what came before to free its
 * context; `rewind` holds the turns the person went back past, which the conversation no longer
 * follows.
 */
export interface ConversationSeparator {
	readonly kind: 'separator';
	readonly id: string;
	readonly separator: 'compaction' | 'rewind';
	readonly time: number | null;
	readonly compaction: ConversationCompaction | null;
	/** For a rewind, the turns left behind. */
	readonly turns: readonly ConversationTurn[];
}

export interface ConversationCompaction {
	/** The summary the Agent continued from; null where the source does not keep it readable. */
	readonly summary: ConversationText | null;
	readonly trigger: 'automatic' | 'manual' | null;
	readonly tokensBefore: number | null;
	readonly tokensAfter: number | null;
}

export type ConversationItem =
	| ConversationAssistantMessage
	| ConversationError
	| ConversationNotice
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
	/** Typed and sent, sent while the Agent was busy, or a command such as `/compact`. */
	readonly via: 'command' | 'queued' | 'typed';
}

export interface ConversationAssistantMessage extends ConversationItemBase {
	readonly kind: 'assistant-message';
	/** Markdown. */
	readonly text: ConversationText;
	/**
	 * Whether the Agent marked the message as its answer or as a remark along the way; null where its
	 * records do not say, and the view takes the messages after the last step as the answer.
	 */
	readonly role: 'answer' | 'commentary' | null;
}

interface ConversationThinking extends ConversationItemBase {
	readonly kind: 'thinking';
	/** Null where the Agent keeps its thinking unreadable, as encrypted or redacted. */
	readonly text: ConversationText | null;
	readonly durationMs: number | null;
}

/** What a step did, as a person would say it. */
export type ConversationToolAction =
	| 'create'
	| 'delete'
	| 'edit'
	| 'mcp'
	| 'other'
	| 'plan'
	| 'read'
	| 'run'
	| 'search'
	| 'subagent'
	| 'web';

/**
 * How a step stands. `background` is a command or Agent that went on after the step returned;
 * `running` is a step whose record ends before its result.
 */
export type ConversationToolStatus =
	| 'background'
	| 'cancelled'
	| 'denied'
	| 'failed'
	| 'interrupted'
	| 'running'
	| 'succeeded'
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
}

interface ConversationCommand {
	readonly commandLine: string;
	readonly exitCode: number | null;
	readonly workingDirectory: string | null;
}

export interface ConversationFileChange {
	readonly path: string;
	readonly change: 'created' | 'deleted' | 'edited' | 'moved';
	/** The new path of a moved file. */
	readonly movedTo: string | null;
	readonly added: number | null;
	readonly removed: number | null;
	/** A unified diff of the change, where the record holds one. */
	readonly diff: ConversationText | null;
}

export interface ConversationPlanEntry {
	readonly text: string;
	readonly status: 'completed' | 'in-progress' | 'pending';
}

interface ConversationSubagent {
	readonly description: string | null;
	readonly agentType: string | null;
	/** Where the subagent's own conversation is; the host decides whether it can open it. */
	readonly conversation: ConversationLink | null;
}

/** A conversation the host can find by this id. */
export interface ConversationLink {
	readonly id: string;
}

/**
 * Something the Agent was told or showed that neither person nor model wrote: a background task
 * finishing, a message from another Agent, a command's output, a recap.
 */
export interface ConversationNotice extends ConversationItemBase {
	readonly kind: 'notice';
	readonly topic: 'command' | 'message' | 'recap' | 'system' | 'task';
	readonly text: ConversationText;
}

export interface ConversationError extends ConversationItemBase {
	readonly kind: 'error';
	/** The error as the Agent recorded it. */
	readonly text: ConversationText;
}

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
 * What reading a reference gives: its text, an image as a `data:` URL, or nothing where the source
 * can no longer read it, as a file changed since.
 */
export type ConversationContent =
	| { readonly kind: 'read'; readonly text: string }
	| { readonly kind: 'unreadable' };
