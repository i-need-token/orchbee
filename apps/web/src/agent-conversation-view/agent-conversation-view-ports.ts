import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { ReactElement } from 'react';

import type {
	AgentConversation,
	AgentConversationSource,
	BackgroundTask,
	ConversationActivity,
	ConversationAttachment,
	ConversationAutoAllow,
	ConversationCapabilities,
	ConversationContent,
	ConversationContentReference,
	ConversationControl,
	ConversationLink,
	ConversationQuestionAnswer,
	ConversationSendMode,
	ConversationSideQuestion,
	ConversationSuggestionBatch,
	ConversationUsage,
	PendingRequest,
	PlanProgress,
	QueuedMessage,
} from '../agent-conversation-model';
import type { ConversationPlace, SubagentSibling } from '../agent-conversation-policy';
import type { MarkdownMessagePorts } from '../markdown-preview';
import type { ConversationViewMemory } from './ConversationViewMemory';

/** Where a subagent's conversation was opened from, which the way back to it names. */
export interface ConversationOrigin {
	/** The step that started the subagent, which going back brings into sight. */
	readonly itemId: string;
	readonly name: string | null;
	/** The subagents started with it, itself among them; empty for one started alone. */
	readonly siblings: readonly SubagentSibling[];
}

/** What a conversation's source holds at one moment. */
export interface ConversationSnapshot {
	readonly conversation: AgentConversation;
	/** What the Agent is doing now; null for a conversation read from a record, which tells nothing of now. */
	readonly activity: ConversationActivity | null;
	/**
	 * How tall the start of the conversation still being read is guessed to be, which a placeholder
	 * stands for; null once the whole record is read.
	 */
	readonly placeholderHeight: number | null;
	/** What the Agent asks of the person, oldest first, the ones it no longer asks left out. */
	readonly pending: readonly PendingRequest[];
	/**
	 * The command a subagent waits for the person to allow in the Agent's terminal, which names only
	 * the tool; null where the terminal says it, and where it is not certain which command it is.
	 */
	readonly unshownCommand: {
		readonly command: string;
		/** What the Agent calls the subagent; null where it has no name. */
		readonly subagent: string | null;
	} | null;
	/** Messages sent that wait for the Agent to take them, in the order they go. */
	readonly queue: readonly QueuedMessage[];
	/** What the Agent started and went on without waiting for. */
	readonly background: readonly BackgroundTask[];
	/** The list of steps the Agent keeps while it works; null where it keeps none. */
	readonly plan: PlanProgress | null;
	/** The model, reasoning effort and modes the person can choose, as the Agent reports them. */
	readonly controls: readonly ConversationControl[];
	readonly usage: ConversationUsage | null;
	readonly capabilities: ConversationCapabilities;
	/** Whether Orchbee answers the Agent's routine confirmations; null where it cannot for this Agent. */
	readonly autoAllow: ConversationAutoAllow | null;
	/** What the Agent starts with, for a conversation whose Agent has not started; absent for any other. */
	readonly start?: ConversationStart | null | undefined;
	/**
	 * Whether the Agent's own list of its earlier conversations is open, which takes every key until
	 * it closes; the view's own list stands in for it. Absent where nothing reads the Agent's screen.
	 */
	readonly agentListOpen?: boolean | undefined;
	/**
	 * Whether the Agent shows a page that asks nothing in its input box's place, which takes every
	 * key until it closes, as the line above the input box offers to do. Absent where nothing reads
	 * the Agent's screen.
	 */
	readonly agentPageOpen?: boolean | undefined;
	/**
	 * Whether the Agent's own input box holds text, which a message would have to type over, as its
	 * screen read last shows it. Absent where nothing reads the Agent's screen.
	 */
	readonly agentDraft?: boolean | undefined;
	/**
	 * Whether the Agent shows a screen the conversation cannot show, as the line above the input box
	 * says once it lasts, a page among them. Absent where nothing reads the Agent's screen.
	 */
	readonly agentScreenUnread?: boolean | undefined;
	/**
	 * The questions the person asked the Agent on the side while the conversation showed, in the order
	 * asked, which no record keeps. Absent where none can be asked.
	 */
	readonly sideQuestions?: readonly ConversationSideQuestion[] | undefined;
}

/**
 * What keeps an action from going for as long as it lasts, as the reason a refusal gives names it:
 * text in the Agent's own input box, the Agent gone, its own list of earlier conversations or a page
 * of its own open in its input box's place, a screen of its own the conversation cannot show, a
 * message in its queue, or a turn under way.
 */
export type ConversationHindrance =
	| 'agent-draft'
	| 'agent-gone'
	| 'agent-list'
	| 'agent-page'
	| 'agent-screen'
	| 'queue'
	| 'turn';

/** Where a conversation's Agent starts: in the workspace's folder, or in a new worktree of it. */
export type ConversationStartFolder = 'new-worktree' | 'workspace';

/**
 * A conversation whose Agent has not started: what it starts with, which the person can change until
 * the first message goes, and where that message stands once it went. The model and mode it starts
 * with are the conversation's controls.
 */
export interface ConversationStart {
	readonly folder: ConversationStartFolder;
	/** The workspace's folder, whole. */
	readonly workspaceFolder: string;
	/** Whether a new worktree can be chosen, as where the workspace's folder is in a Git repository. */
	readonly worktrees: boolean;
	readonly agent: AgentConversationSource;
	/** The Agents installed on the machine, the one it starts among them. */
	readonly agents: readonly AgentConversationSource[];
	/**
	 * Where the first message stands once it went: the Agent starting, asking the person something
	 * before it takes a message, taking it, or working on it once it took it, until the conversation
	 * it writes shows; null before it went.
	 */
	readonly progress: 'asking' | 'starting' | 'taken' | 'taking' | null;
}

/**
 * A message the Agent did not take that comes back as the input box shows, from where it went before
 * the box showed: into the box with why, or, where it may have reached the Agent all the same, out of
 * it until the person puts it back.
 */
export interface ConversationReturnedMessage {
	readonly text: string;
	/** Why it did not go, in the person's words; null where nothing says. */
	readonly reason: string | null;
	readonly unsure: boolean;
	/** Shows the Agent's own screen in the conversation, where it shows why; absent likewise. */
	readonly showScreen?: (() => void) | undefined;
	/** What kept it from going, where the reason names what lasts; absent for what happened once. */
	readonly cause?: ConversationHindrance | undefined;
}

/** A change to what the Agent starts with. */
export type ConversationStartChoice =
	| { readonly kind: 'agent'; readonly agent: AgentConversationSource }
	| { readonly kind: 'folder'; readonly folder: ConversationStartFolder };

/**
 * Where a view takes the conversation it shows from: what it holds now, word each time that changes,
 * the time its moment stands at, and what the person can do with it. A record read from a file
 * changes as the rest of it is read; a running Agent or a replay of one changes as each part arrives,
 * at most once a frame.
 */
export interface ConversationFeed {
	/** The same object until something changes. */
	readonly current: () => ConversationSnapshot;
	readonly subscribe: (listener: () => void) => () => void;
	/** The time the snapshot stands at: the clock's for a running Agent, a replay's own for a replay. */
	readonly now: () => number;
	/** What the Agent takes from the person now; an action it lacks is one it cannot take. */
	readonly actions: Partial<ConversationActions>;
}

/**
 * What became of an action: the Agent took it, or it did not, with its reason where it gave one. An
 * action is done only once the Agent confirms it.
 */
export type ConversationActionResult =
	| { readonly kind: 'done' }
	| {
			readonly kind: 'failed';
			readonly reason: string | null;
			/**
			 * Shows the Agent's own screen in the conversation, where it shows why; absent where it does
			 * not, or where the conversation cannot show it.
			 */
			readonly showScreen?: (() => void) | undefined;
			/**
			 * Clears the text the Agent's own input box holds, which the reason names and which kept it
			 * from being done, while the box still holds just that; absent where nothing can.
			 */
			readonly clearDraft?: (() => Promise<ConversationAnswerResult>) | undefined;
			/**
			 * What kept it from being done, where the reason names what lasts, which what says so then
			 * leaves with; absent for what happened once, as a message that never reached the Agent.
			 */
			readonly cause?: ConversationHindrance | undefined;
	  };

/**
 * What became of an answer to a request: as for any action, or unconfirmed, where it went to the
 * Agent and its effect never showed, so it may or may not have taken effect.
 */
type ConversationAnswerResult = ConversationActionResult | { readonly kind: 'unconfirmed' };

/**
 * What became of a message: as for any action, or, for one sent into the turn under way, queued until
 * the turn ends instead, with the reason where there is one.
 */
type ConversationSendResult =
	| ConversationActionResult
	| { readonly kind: 'queued'; readonly reason: string | null };

/**
 * What became of a change of one of the Agent's settings: as for any action; an option the Agent does
 * not have where it runs; or stopped on the way at another option, which the Agent keeps.
 */
export type ConversationControlResult =
	| ConversationActionResult
	| { readonly kind: 'not-offered' }
	| {
			readonly kind: 'stopped';
			/** The option the Agent is at now. */
			readonly optionId: string;
			/** Whether the Agent asks the person less there than before the change. */
			readonly freer: boolean;
			readonly reason: string | null;
	  };

/** One of the Agent's earlier conversations in its folder. */
export interface ConversationEarlier {
	readonly id: string;
	/** Its title; null for one without. */
	readonly title: string | null;
	/** When it was last active, in Unix milliseconds by the clock of the Agent's machine. */
	readonly lastActive: number;
}

/** The Agent's earlier conversations in its folder, the newest first. */
export interface ConversationEarlierList {
	readonly conversations: readonly ConversationEarlier[];
	/** Whether older ones were left out. */
	readonly more: boolean;
}

/** What the person does through the view, each answered once the Agent took it or did not. */
export interface ConversationActions {
	readonly send: (message: ConversationOutgoingMessage) => Promise<ConversationSendResult>;
	readonly stop: () => Promise<ConversationActionResult>;
	/** Has an idle Agent compact what came before, as its command does; done once it starts to. */
	readonly compact: () => Promise<ConversationActionResult>;
	/** Has an idle Agent start another conversation, which then shows; this one stays among its earlier ones. */
	readonly newConversation: () => Promise<ConversationActionResult>;
	/** Changes what an Agent that has not started starts with; done once it starts with that. */
	readonly chooseStart: (choice: ConversationStartChoice) => Promise<ConversationActionResult>;
	/**
	 * Lists the Agent's earlier conversations in its folder, the newest first, for the view's own list
	 * to pick one from; null where they could not be listed now. The view never shows the Agent's own
	 * list of them.
	 */
	readonly earlierConversations: () => Promise<ConversationEarlierList | null>;
	/** Has an idle Agent go to the earlier conversation the person picked from the view's list. */
	readonly resumeConversation: (conversationId: string) => Promise<ConversationActionResult>;
	/** Has an idle Agent go back to the conversation it was in before this one; absent where it was in none. */
	readonly previousConversation: () => Promise<ConversationActionResult>;
	/** Answers the request with this id; an id that is no longer asked makes the answer void. */
	readonly answer: (answer: PendingAnswer) => Promise<ConversationAnswerResult>;
	/** Takes the way out of a question that the Agent offers instead of an answer. */
	readonly dismiss: (requestId: string) => Promise<ConversationAnswerResult>;
	readonly setControl: (controlId: string, optionId: string) => Promise<ConversationControlResult>;
	/** Opens the Agent's own list of a control's values, done once the control has it. */
	readonly openControl: (controlId: string) => Promise<ConversationActionResult>;
	/** Closes that list as it is, wherever it was opened. */
	readonly closeControl: (controlId: string) => Promise<ConversationActionResult>;
	/**
	 * Leaves that list open where the conversation shows what the Agent draws itself, for the person to
	 * pick with the keys a value the control's menu does not show.
	 */
	readonly openControlInPlace: (controlId: string) => void;
	/** Takes a queued message back to edit it, which then waits in the input box. */
	readonly editQueued: (messageId: string) => Promise<ConversationActionResult>;
	readonly removeQueued: (messageId: string) => Promise<ConversationActionResult>;
	readonly sendQueuedNow: (messageId: string) => Promise<ConversationActionResult>;
	readonly stopBackground: (taskId: string) => Promise<ConversationActionResult>;
	/**
	 * The draft of the view's input box, which the conversation keeps while the box does not show: the
	 * Agent's own input box where the Agent shares it, else the client's memory.
	 */
	readonly readDraft: () => Promise<string>;
	readonly writeDraft: (text: string) => Promise<ConversationActionResult>;
	/** Takes, once, the message that came back before the input box showed; null for none. */
	readonly takeReturned: () => ConversationReturnedMessage | null;
	readonly openFile: (path: string, line: number | null) => Promise<ConversationActionResult>;
	readonly fileExists: (path: string) => Promise<boolean>;
	/**
	 * Shows the Agent's own input box where the conversation shows what the Agent draws itself, for the
	 * person to type there what the conversation cannot send yet, as one of the Agent's commands.
	 */
	readonly typeInPlace: () => void;
	/**
	 * Shows what the Agent draws itself where the conversation shows it, for what shows only there, as
	 * the answer to a question on the side whose words the conversation does not have.
	 */
	readonly showScreen: () => void;
	/**
	 * Cancels the question asked on the side with this id: one that waits for the turn under way is
	 * not asked, and one the Agent answers gets no answer; done once the Agent took the cancel.
	 */
	readonly cancelSideQuestion: (questionId: string) => Promise<ConversationActionResult>;
	/**
	 * Takes a file the person pasted or dropped for their next message, telling how much of it is read
	 * as a share from 0 to 1; what it became once read, or why the Agent did not take it.
	 */
	readonly attach: (
		file: File,
		progress: (share: number) => void,
	) => Promise<ConversationAttachResult>;
	/**
	 * What the Agent's command by this name, without its slash, cannot go without after it, as the
	 * input box shows it, such as <folder>; null for one that goes alone. The input box keeps such a
	 * command until it has one.
	 */
	readonly neededArgument: (command: string) => string | null;
	/**
	 * Asks what may follow `@` or `/` as typed so far, which arrives in batches as the Agent's sources
	 * answer; the function it returns stops the batches still to come.
	 */
	readonly suggest: (
		trigger: '/' | '@',
		query: string,
		receive: (batch: ConversationSuggestionBatch) => void,
	) => () => void;
	readonly setAutoAllow: (choice: ConversationAutoAllow) => Promise<ConversationActionResult>;
}

/**
 * What became of a file the person added to their next message: the Agent took it; it could not be
 * read this time, which another try may change; or the Agent does not take it.
 */
export type ConversationAttachResult =
	| { readonly kind: 'done'; readonly attachment: ConversationAttachment }
	| { readonly kind: 'failed'; readonly reason: string | null }
	| { readonly kind: 'refused'; readonly reason: string | null };

/** A message the person sends. */
export interface ConversationOutgoingMessage {
	/** The view's own id for it, which the source gives the message until the Agent's record replaces it. */
	readonly localId: string;
	readonly text: string;
	readonly attachments: readonly ConversationAttachment[];
	/** How it reaches a busy Agent; null for an idle one. */
	readonly mode: ConversationSendMode | null;
}

/** The person's answer to a request: the option chosen, or the answers to its questions. */
export interface PendingAnswer {
	readonly requestId: string;
	/** For an approval or a plan review, the option chosen. */
	readonly optionId: string | null;
	/** What the person added, as how to change course after a rejection. */
	readonly note: string | null;
	/** For an approval that lets the command change, the command as the person changed it. */
	readonly command: string | null;
	/** For questions, an answer to each the person answered. */
	readonly answers: readonly ConversationQuestionAnswer[];
}

/** What the view asks of the application that shows it. */
export interface AgentConversationViewPorts {
	/**
	 * Reads what the conversation names by reference. The view asks only for what shows, such as an
	 * image, or what someone opens, such as a long output in full.
	 */
	readonly readContent: (reference: ConversationContentReference) => Promise<ConversationContent>;
	/** Whether the application can show a conversation a step links to, as a subagent's own. */
	readonly canOpenConversation: (link: ConversationLink) => boolean;
	readonly openConversation: (link: ConversationLink, origin: ConversationOrigin) => void;
	/**
	 * Follows a conversation a step links to, for what a subagent's card shows of it while the card is
	 * open: `read` takes the conversation as read so far, again each time more of it is, and null where
	 * it cannot be read. Returns what ends it.
	 */
	readonly followConversation: (
		link: ConversationLink,
		read: (conversation: AgentConversation | null) => void,
	) => () => void;
	readonly highlight: MarkdownMessagePorts['highlight'];
	/** Opens what a link in a message names. */
	readonly openLink: MarkdownMessagePorts['openLink'];
	/** Opens a file the conversation names, as the product opens one from its other lists. */
	readonly openFile: (path: string) => void;
	/**
	 * Whether a name a message writes names a file, from the folder the Agent works in where it is not
	 * a whole path, so that the name opens the file; absent where nothing can tell.
	 */
	readonly probeFile?: MarkdownMessagePorts['probeFile'];
	/** Shows a file the conversation names in the File Bar; absent where no File Bar can. */
	readonly revealFile?: ((path: string) => void) | undefined;
	/** Copies the path of a file the conversation names, as the product's Copy Path does. */
	readonly copyPath: (path: string) => void;
	/** The platform whose keys the view's shortcuts take and show. */
	readonly shortcutPlatform: KeyboardShortcutPlatform;
	/**
	 * The commands the person ran lately from the input box, which its "/" menu lists first; absent
	 * where the view keeps its own while it shows.
	 */
	readonly recentCommands?: ConversationRecentCommands | undefined;
	/**
	 * Shows what names the conversation and the ways from it where the application names the view, as
	 * a Panel's header does: again each time it changes, and null once the view leaves. It holds what
	 * the person reads, for this window alone. Absent where nothing shows it.
	 */
	readonly showHeading?: ((heading: ConversationHeading | null) => void) | undefined;
	/**
	 * Shows the system's dialog for opening files, starting in the conversation's folder, for the
	 * person to pick any files on the computer where the Agent runs, which the next message names by
	 * their paths; answers those picked, or null when they picked none. Absent where the Agent runs
	 * on another computer, or nothing can show that dialog.
	 */
	readonly pickFiles?: (() => Promise<readonly ConversationPickedFile[] | null>) | undefined;
}

/** A file the person picked, which the next message names by its path. */
export interface ConversationPickedFile {
	readonly path: string;
	readonly name: string;
	/** A small square picture of an image, as a `data:` URL; null for any other file. */
	readonly image: string | null;
}

/** One way to another conversation of the same Agent. */
export interface ConversationWay {
	/** Why the person cannot take it now, in words for them; null where they can. */
	readonly held: string | null;
	/** Whether the Agent is taking it. */
	readonly underWay: boolean;
	/** Takes it; `refused` hears where the Agent did not, besides what the view says of it. */
	readonly take: (refused?: () => void) => void;
}

/** A way through the conversation that shows, which gives it the keys. */
export interface ConversationMove {
	/** Its keys as the view's shortcuts take them on its platform; null for none. */
	readonly keys: string | null;
	readonly run: () => void;
}

/**
 * What names the conversation that shows and the ways from it, for the application to show where it
 * names the view. A way to another conversation taken from there gives the conversation the keys
 * first, so that they follow it to the one it goes to.
 */
export interface ConversationHeading {
	/**
	 * The Agent's title for the conversation, else how the person's first message starts, in one line;
	 * null before either.
	 */
	readonly title: string | null;
	/** For a subagent's conversation, the way back, drawn where the title would stand; null for none. */
	readonly trail: ReactElement | null;
	/** To a new conversation; null where the conversation cannot take it for the Agent. */
	readonly fresh: ConversationWay | null;
	/** To an earlier one, likewise. */
	readonly earlier: ConversationWay | null;
	readonly previousMessage: ConversationMove;
	readonly nextMessage: ConversationMove;
	readonly find: ConversationMove;
	/** The pull request the Agent opened, with what opens it; null for none. */
	readonly pullRequest: {
		/** Its number; null where the Agent's record does not say. */
		readonly number: number | null;
		readonly open: () => void;
	} | null;
	/** Whether the view shows as on a screen without hover, where no tooltip names an icon. */
	readonly touch: boolean;
	/**
	 * What takes the conversation's keys: where a menu leaves them as it closes after a way or a jump
	 * was chosen from it, since the page around an open menu takes none; null once nothing shows.
	 */
	readonly keysHolder: () => HTMLElement | null;
}

/** The commands the person ran lately from an input box, the latest first. */
export interface ConversationRecentCommands {
	/** The commands' names, the latest first, the same list until one more is used. */
	readonly names: () => readonly string[];
	readonly subscribe: (listener: () => void) => () => void;
	/** Puts the command first. */
	readonly used: (name: string) => void;
}

/**
 * Where the views of a conversation keep what they remember of where the person reads it, which
 * their owner keeps for as long as it keeps the conversation.
 */
export interface ConversationViewKeep {
	/** What the conversation's views remember, which `make` makes the first time a view asks. */
	remembered(make: () => ConversationViewMemory): ConversationViewMemory;
}

/** The way back from a subagent's conversation to the conversations it was opened from. */
export interface ConversationTrail {
	/** The conversations it was opened from, the main one first, each of which its part goes back to. */
	readonly ancestors: readonly {
		readonly name: string | null;
		readonly back: () => void;
	}[];
	/** The subagent whose conversation shows. */
	readonly name: string | null;
	/** The subagents started with it, itself among them, which its part switches between. */
	readonly siblings: readonly SubagentSibling[];
	/** The step that started the subagent whose conversation shows, which marks it among them. */
	readonly stepId: string;
	readonly switchTo: (sibling: SubagentSibling) => void;
}

/** Where the view is asked to bring into sight: an item, or a row's place as the policy found it. */
export type ConversationRevealTarget =
	| { readonly kind: 'item'; readonly itemId: string }
	| { readonly kind: 'place'; readonly place: ConversationPlace };

/**
 * A request to bring a place into sight, which a new serial makes again for the same place. The list
 * takes the keys with it.
 */
export interface ConversationRevealRequest {
	readonly target: ConversationRevealTarget;
	readonly serial: number;
}

/** A request to give the conversation the keys, which each new object makes again. */
export interface ConversationFocusRequest {
	/** What takes them: the list, or the input box, in whose place the list does where it takes no text. */
	readonly target: 'input' | 'list';
}
