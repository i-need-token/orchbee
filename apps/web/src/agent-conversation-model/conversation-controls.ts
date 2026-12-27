import type { ConversationContextSize, ConversationSending } from './agent-conversation';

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
	/**
	 * Where the Agent reads it on its computer, for the message to name it there; null for one that
	 * goes with the message.
	 */
	readonly path: string | null;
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

/** One of the values the Agent lets the person choose: its model, its reasoning effort, or a mode. */
export interface ConversationControl {
	readonly id: string;
	readonly category: 'effort' | 'mode' | 'model';
	/** The group's name where the Agent has more than one group of modes, as for permissions; null otherwise. */
	readonly groupLabel: string | null;
	/** What the Agent reports it is set to: one of the options, or a name of its own outside them, if any. */
	readonly current: ConversationControlValue;
	/** What can be chosen now; null where the Agent does not give the list. */
	readonly options: readonly ConversationControlOption[] | null;
	/**
	 * The Agent's own list of the values, for a control whose options only that list tells, which
	 * opens for the person to choose and takes the Agent's keys until it closes; null for any other.
	 * While it is closed it is as the Agent last showed it, or `closed` where it never did.
	 */
	readonly list: ConversationControlList | 'closed' | null;
	/** Waiting for the person to deal with what the Agent asks first, locked or switching, or ready. */
	readonly state: 'locked' | 'ready' | 'switching' | 'waiting';
	/** Why the value cannot change now, in the Agent's words; null where it is not locked or says nothing. */
	readonly lockedReason: string | null;
}

type ConversationControlValue =
	| { readonly kind: 'option'; readonly optionId: string }
	/** A value outside the options, as a mode set up by hand; null where the Agent gives no name. */
	| { readonly kind: 'other'; readonly name: string | null }
	/** The Agent has not told it, as where it no longer shows and the person may have changed it since. */
	| { readonly kind: 'untold' };

/** The Agent's own list of a control's values, open or as it last was. */
export interface ConversationControlList {
	/** Whether the Agent shows it now. */
	readonly open: boolean;
	readonly options: readonly ConversationControlOption[];
	/** The option the Agent is set to; null where the list shows none that is. */
	readonly current: string | null;
	/**
	 * The efforts the current model can think with, and the one it is at; null where it has none, and
	 * `unread` where it has some that a closed list has not told yet.
	 */
	readonly efforts:
		| {
				readonly options: readonly ConversationControlOption[];
				readonly current: string;
		  }
		| 'unread'
		| null;
	/** Whether the Agent has more values than the list shows. */
	readonly more: boolean;
	/** Whether a choice is also saved to the Agent's own settings. */
	readonly writesAgentConfig: boolean;
}

export interface ConversationControlOption {
	readonly id: string;
	/** The value's name as the Agent gives it, which Orchbee translates where it knows the value. */
	readonly original: string;
	/** The Agent's own description; null where it gives none. */
	readonly description: string | null;
	/** Whether the value lets the Agent act without asking, as a mode that asks nothing. */
	readonly danger: boolean;
	/** Why it cannot be chosen now; null where it can. */
	readonly unavailable: ConversationOptionUnavailable | null;
	/** Whether, chosen now, it counts only from the person's next message, not for the turn under way. */
	readonly fromNextMessage: boolean;
}

/** Why an option cannot be chosen: only once the turn under way ends, or not at all where the Agent runs. */
export type ConversationOptionUnavailable = 'after-turn' | 'not-offered';

/** How much of its model's context a conversation takes, and when the Agent makes room in it. */
export interface ConversationContextUse {
	readonly size: ConversationContextSize;
	/**
	 * At how many tokens the Agent compacts the conversation by itself, which is all the room it has
	 * until then; null where nothing tells.
	 */
	readonly compactsAt: number | null;
}

/** How much of its context and of the person's quota the Agent has used, as it reports. */
export interface ConversationUsage {
	/** Null where the Agent does not report it, as before its first answer. */
	readonly context: ConversationContextUse | null;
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
	/**
	 * Whether the Agent reads any file on its computer that a message names by its path as `@path`,
	 * so that the person can pick files for a message from the system's dialog for opening files.
	 */
	readonly readsPaths: boolean;
	/** Whether typing / lists the Agent's commands. */
	readonly commands: boolean;
	/**
	 * Whether a message that starts with / reaches the Agent as one of its commands; where it does not,
	 * only the commands the view does itself go from the input box.
	 */
	readonly sendsCommands: boolean;
	/**
	 * Whether `/btw` and a question asks the Agent on the side, which starts no turn and shows with its
	 * answer apart from the turns; it goes at once, while the Agent works too.
	 */
	readonly sideQuestions: boolean;
	/**
	 * Whether a message that starts with `!` runs as a command in the person's own shell, of which the
	 * Agent's model hears nothing.
	 */
	readonly shellCommands: boolean;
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

/**
 * What a command is for, by which the input box groups the commands: going between conversations, the
 * model and modes, what the person looks at, the Agent's other commands, the person's own, and skills.
 */
export type ConversationCommandGroup =
	| 'agent'
	| 'conversation'
	| 'model'
	| 'skill'
	| 'view'
	| 'yours';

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
	/** What a command is for; null for a file or folder. */
	readonly group: ConversationCommandGroup | null;
	/** What a command takes after its name, as `[instructions]`; null where it takes nothing. */
	readonly hint: string | null;
	/**
	 * Whether the menu leaves the command out until the person types its name, though it goes all the
	 * same: one that has nothing to do yet, one the conversation does in its own way, and another name
	 * of one that is listed.
	 */
	readonly typedOnly?: boolean | undefined;
}

/** Suggestions as one of the Agent's sources answers, each batch after the one before. */
export interface ConversationSuggestionBatch {
	readonly suggestions: readonly ConversationSuggestion[];
	/** Whether another batch follows. */
	readonly more: boolean;
}
