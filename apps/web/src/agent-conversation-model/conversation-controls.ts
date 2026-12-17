import type { ConversationLink, ConversationSending } from './agent-conversation';

/**
 * How a message reaches an Agent that is busy: after the turn under way, into it now, or by stopping
 * the Agent first. An idle Agent takes a message the one way it has.
 */
export type ConversationSendMode = 'after-turn' | 'into-turn' | 'stop-and-send';

/** An image or file going with a message. */
export interface ConversationAttachment {
	readonly id: string;
	readonly kind: 'file' | 'image';
	readonly name: string;
	readonly bytes: number | null;
}

/** A message the person sent that waits for the Agent to take it. */
export interface QueuedMessage {
	readonly id: string;
	readonly text: string;
	readonly attachments: readonly ConversationAttachment[];
	readonly delivery: 'after-turn' | 'into-turn';
	readonly canEdit: boolean;
	readonly canRemove: boolean;
	readonly canSendNow: boolean;
	/** For a message just sent from the view that the Agent has not confirmed queueing; null once it has. */
	readonly sending: ConversationSending | null;
}

/** Something the Agent started and went on without waiting for: a command, a subagent, a watch or a schedule. */
export interface BackgroundTask {
	readonly id: string;
	readonly kind: 'command' | 'monitor' | 'schedule' | 'subagent';
	/** The command, the subagent's name, or what the schedule does. */
	readonly title: string;
	/** As the Agent last reported it; `unknown` where its reports no longer tell. */
	readonly state: 'running' | 'unknown' | 'waiting';
	readonly startedAt: number | null;
	/** When a schedule fires next. */
	readonly nextFireAt: number | null;
	/** The step that started the task; null where the source does not tie it to one. */
	readonly stepId: string | null;
	/** A subagent's own conversation. */
	readonly conversation: ConversationLink | null;
	readonly canStop: boolean;
}

/** One of the values the Agent lets the person choose: its model, its reasoning effort, or a mode. */
export interface ConversationControl {
	readonly id: string;
	readonly category: 'effort' | 'mode' | 'model';
	/** The group's name where the Agent has more than one group of modes, as for permissions; null otherwise. */
	readonly groupLabel: string | null;
	/** What the Agent reports it is set to: one of the options, or a name of its own outside them. */
	readonly current: ConversationControlValue;
	/** What can be chosen now; null where the Agent does not give the list. */
	readonly options: readonly ConversationControlOption[] | null;
	readonly state: 'locked' | 'ready' | 'switching';
	/** Why the value cannot change now, in the Agent's words; null where it is not locked or says nothing. */
	readonly lockedReason: string | null;
}

type ConversationControlValue =
	| { readonly kind: 'option'; readonly optionId: string }
	/** A value outside the options, as a mode set up by hand; null where the Agent gives no name. */
	| { readonly kind: 'other'; readonly name: string | null };

export interface ConversationControlOption {
	readonly id: string;
	/** The value's name as the Agent gives it, which Orchbee translates where it knows the value. */
	readonly original: string;
	/** The Agent's own description; null where it gives none. */
	readonly description: string | null;
	/** Whether the value lets the Agent act without asking, as a mode that asks nothing. */
	readonly danger: boolean;
	/** Why it cannot be chosen now, in the Agent's words; null where it can. */
	readonly unavailable: string | null;
}

/** How much of its context and of the person's quota the Agent has used, as it reports. */
export interface ConversationUsage {
	/** The share of the context in use, from 0 to 1; null where the Agent does not report it. */
	readonly context: number | null;
	readonly quota: ConversationQuota | null;
	/** How long the conversation has run, where the Agent reports it. */
	readonly durationMs: number | null;
	readonly cost: ConversationCost | null;
}

interface ConversationQuota {
	/** The share used, from 0 to 1. */
	readonly used: number;
	readonly resetsAt: number | null;
}

interface ConversationCost {
	readonly amount: number;
	/** An ISO 4217 code. */
	readonly currency: string;
}

/** What the Agent can do now beyond what its actions say, which decides what the view offers. */
export interface ConversationCapabilities {
	/** The ways a busy Agent takes a message, its default first; empty where it takes none until idle. */
	readonly busySendModes: readonly ConversationSendMode[];
	readonly attachesImages: boolean;
	readonly attachesFiles: boolean;
	/** The largest attachment the Agent takes, where it says. */
	readonly attachmentBytes: number | null;
	/** Whether typing @ lists files to mention. */
	readonly mentions: boolean;
	/** Whether typing / lists the Agent's commands. */
	readonly commands: boolean;
	/**
	 * Whether a message that starts with / reaches the Agent as one of its commands; where it does not,
	 * the person types the command in the Agent's terminal.
	 */
	readonly sendsCommands: boolean;
	/** Whether the person can message a subagent directly. */
	readonly messagesSubagents: boolean;
	/** Whether the Agent still takes an answer to a question it asked without waiting once the turn ends. */
	readonly answersAfterTurn: boolean;
}

/**
 * Whether Orchbee presses the Agent's allow-once for its routine confirmations, which is Orchbee's
 * own and not one of the Agent's modes: never, for this run of the Agent, or for every Agent of its
 * kind.
 */
export type ConversationAutoAllow = 'agent-type' | 'off' | 'run';

/** A file to mention after `@`, or one of the Agent's commands after `/`. */
export interface ConversationSuggestion {
	/** Unique among the suggestions for one query. */
	readonly id: string;
	readonly kind: 'command' | 'file' | 'folder';
	/** What the typed text matches, as `src/cart/totals.ts` or `compact`. */
	readonly name: string;
	/** What the Agent says of a command; null for a file or where it says nothing. */
	readonly description: string | null;
	/** What takes the place of the typed text, written as the Agent reads it, as `@src/cart/totals.ts`. */
	readonly insert: string;
}

/** Suggestions as one of the Agent's sources answers, each batch after the one before. */
export interface ConversationSuggestionBatch {
	readonly suggestions: readonly ConversationSuggestion[];
	/** Whether another batch follows. */
	readonly more: boolean;
}
