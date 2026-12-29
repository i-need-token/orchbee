import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { ReactElement } from 'react';

import type {
	AgentConversation,
	AgentConversationSource,
	AgentPage,
	AgentPageStep,
	AgentScreen,
	AgentScreenRow,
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
import type {
	ConversationPlace,
	RewoundFiles,
	SubagentSibling,
} from '../agent-conversation-policy';
import type { FileLinkHover } from '../file-hover';
import type { LinkBarOtherWay } from '../link-bar';
import type { MarkdownMessagePorts } from '../markdown-preview';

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
	 * How far an Agent is that starts again in the conversation, where something the person sent waits
	 * for it: starting, or asking them something first; null or absent where nothing does.
	 */
	readonly awaited?: 'asking' | 'starting' | null | undefined;
	/**
	 * What the Agent's own input box holds, once its screen settled, which the view's box takes over
	 * while it is empty: words typed on another device, or a message that did not go. Its text is null
	 * where the Agent's box shows only a part of it; null for an empty box, and absent where nothing
	 * reads the Agent's screen.
	 */
	readonly agentDraft?: { readonly text: string | null } | null | undefined;
	/**
	 * The page of its own the Agent shows in its input box's place, as its settings; null for none,
	 * and absent where nothing reads the Agent's screen.
	 */
	readonly agentPage?: AgentPage | null | undefined;
	/**
	 * What the Agent shows that nothing here can read, once that lasts; null for nothing, and absent
	 * where nothing reads the Agent's screen.
	 */
	readonly agentScreenUnread?: UnreadAgentScreen | null | undefined;
	/**
	 * The rows of the status line the person has the Agent draw at the foot of its screen, the same
	 * object while they are drawn alike; null for none, and absent where nothing reads the Agent's
	 * screen.
	 */
	readonly agentStatusLine?: readonly AgentScreenRow[] | null | undefined;
	/** Whether the Agent says that the next Ctrl+C ends it; absent where nothing reads its screen. */
	readonly exitArmed?: boolean | undefined;
	/**
	 * The texts that came out of the Agent's input box and queue, for the view's input box to take,
	 * the first that came back first. Absent where none can.
	 */
	readonly handedBack?: readonly ConversationHandedBack[] | undefined;
	/** How many files the Agent wrote wait for the person to review them; absent where nothing says. */
	readonly reviews?: number | undefined;
	/**
	 * The questions the person asked the Agent on the side while the conversation showed, in the order
	 * asked, which no record keeps. Absent where none can be asked.
	 */
	readonly sideQuestions?: readonly ConversationSideQuestion[] | undefined;
}

/**
 * A text that came out of the Agent's own input box or queue: a message that waited as the turn was
 * stopped, or words that made room for a message.
 */
export interface ConversationHandedBack {
	readonly id: string;
	readonly text: string;
	/** Whether the person asked for it, as by editing a message that waits. */
	readonly asked: boolean;
}

/**
 * What keeps an action from going for as long as it lasts, as the reason a refusal gives names it:
 * text in the Agent's own input box that shows only in part, the Agent gone, a screen of its own the
 * conversation cannot show, or a turn under way.
 */
export type ConversationHindrance = 'agent-draft' | 'agent-gone' | 'agent-screen' | 'turn';

/**
 * What the Agent shows that nothing here can read: a request of a subagent's, or any other screen,
 * with what it shows; null where the Session does not tell.
 */
export type UnreadAgentScreen =
	| { readonly kind: 'request' }
	| { readonly kind: 'screen'; readonly shown: AgentScreen | null };

/**
 * When the Agent takes one of its commands from the input box: at any time, only between its turns,
 * as one that goes back in the conversation, or never, as one that works only on a screen of its own.
 */
export type ConversationCommandTime = 'any-time' | 'between-turns' | 'never';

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
	 * The rows of text the Agent left as it stopped before it took the first message, or that came in
	 * its place where it never `ran`, which tell why; while it starts, those that the terminal shows in
	 * its place, as where the command that starts it asks something first; null for none.
	 */
	readonly lastShown: { readonly ran: boolean; readonly rows: readonly string[] } | null;
	/**
	 * Where the first message stands once it went: the Agent starting, asking the person something
	 * before it takes a message, taking it, or working on it once it took it, until the conversation
	 * it writes shows; null before it went.
	 */
	readonly progress: 'asking' | 'starting' | 'taken' | 'taking' | null;
}

/** What stands in the view's input box that the person has not sent. */
export interface ConversationUnsentDraft {
	readonly text: string;
	/**
	 * Whether the person sent it to the conversation that was opening then, whose input box sends it
	 * once it reads it; left out for a text they have yet to send.
	 */
	readonly sends?: true | undefined;
	/**
	 * The text of the Agent's own input box this one took the place of: the person had it in the view's
	 * box, and went on with it or dropped it; null for none.
	 */
	readonly over: string | null;
}

/**
 * A message the Agent did not take that comes back as the input box shows, from where it went before
 * the box showed: into the box with why, or, where it may have reached the Agent all the same, out of
 * it until the person puts it back.
 */
export interface ConversationReturnedMessage {
	/** Whether an earlier conversation was to open, which did not, and there was no message. */
	readonly unopened?: boolean | undefined;
	readonly text: string;
	/** Why it did not go, in the person's words; null where nothing says. */
	readonly reason: string | null;
	readonly unsure: boolean;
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
			 * Discards the text the Agent's own input box holds, which kept it from being done and which
			 * the conversation cannot move, as it shows only a part; absent where nothing does.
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
export type ConversationAnswerResult = ConversationActionResult | { readonly kind: 'unconfirmed' };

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

/** Another place a conversation is open in, where a run of the Agent has it. */
export interface ConversationElsewhere {
	/**
	 * Shows the conversation there, answering whether it did, as that place may be gone by now; null
	 * for a place the application cannot show, as where the Agent runs outside it.
	 */
	readonly show: (() => boolean) | null;
}

/** What was said last in a conversation, each part only as it starts; never both null. */
interface ConversationLastSaid {
	/** The person's last message; null where it lies further back than was read. */
	readonly message: string | null;
	/** What the Agent answered to it, in Markdown; null while there is no answer. */
	readonly answer: string | null;
}

/** One of the Agent's conversations in its folder. */
export interface ConversationEarlier {
	readonly id: string;
	/** What was said there last; null where that cannot be told. */
	readonly last: ConversationLastSaid | null;
	/** Where a run of the Agent has it open now; null where none has, or where nothing can tell. */
	readonly open: ConversationElsewhere | null;
	/** Its title; null for one without. */
	readonly title: string | null;
	/** When it was last active, in Unix milliseconds by the clock of the Agent's machine. */
	readonly lastActive: number;
}

/** The Agent's conversations in its folder, the newest first, the one that shows among them. */
export interface ConversationEarlierList {
	readonly conversations: readonly ConversationEarlier[];
	/** Whether older ones were left out. */
	readonly more: boolean;
}

/** What the person does through the view, each answered once the Agent took it or did not. */
export interface ConversationActions {
	readonly send: (message: ConversationOutgoingMessage) => Promise<ConversationSendResult>;
	readonly stop: () => Promise<ConversationActionResult>;
	/**
	 * Types the person's Ctrl+C into the Agent's terminal, where the Agent does with it what it always
	 * does, but ends by none that comes after anything `noteGoingOn` heard of; done once it went in.
	 * Once the Agent exited it shows that terminal instead, and does nothing while the Agent opens again.
	 */
	readonly typeControlC: () => Promise<ConversationActionResult>;
	/**
	 * Hears of everything else the person does in the view: each other key and press, and text and
	 * files that come in without one, as by dictation or a drop. In the Agent's terminal each key has it
	 * forget that the next Ctrl+C ends it.
	 */
	readonly noteGoingOn: () => void;
	/** Has an idle Agent compact what came before, as its command does; done once it starts to. */
	readonly compact: () => Promise<ConversationActionResult>;
	/** Has an idle Agent start another conversation, which then shows; this one stays among its earlier ones. */
	readonly newConversation: () => Promise<ConversationActionResult>;
	/** Changes what an Agent that has not started starts with; done once it starts with that. */
	readonly chooseStart: (choice: ConversationStartChoice) => Promise<ConversationActionResult>;
	/**
	 * Lists the Agent's earlier conversations in its folder, the newest first, for the view's own list
	 * to pick one from; null where they could not be listed now.
	 */
	readonly earlierConversations: () => Promise<ConversationEarlierList | null>;
	/** Has an idle Agent show the page of all its conversations, where the person deletes them. */
	readonly manageConversations: () => Promise<ConversationActionResult>;
	/** Has an idle Agent go to the earlier conversation the person picked from the view's list. */
	readonly resumeConversation: (conversationId: string) => Promise<ConversationActionResult>;
	/**
	 * Opens an earlier conversation in a new Tab beside this one's, where another run of the Agent
	 * goes on with it, whatever the Agent does here. The application goes there, and says so itself
	 * where it could not; absent where it can open none.
	 */
	readonly openConversationInTab: (conversation: Pick<ConversationEarlier, 'id' | 'title'>) => void;
	/**
	 * Has an idle Agent go back to before the person's message with this id, which leaves the
	 * conversation with all that came after it, its text back in the input box. The files the Agent
	 * changed since go back too, or stay as they are. Done too where the Agent's own list of the
	 * person's messages shows instead, for them to pick it there.
	 */
	readonly goBackTo: (messageId: string, files: RewoundFiles) => Promise<ConversationActionResult>;
	/**
	 * Has an idle Agent go back to the conversation it was in before this one, or shows that one where
	 * another terminal has it open; absent where it was in none.
	 */
	readonly previousConversation: () => Promise<ConversationActionResult>;
	/**
	 * Shows the conversation with this id where another terminal has it open, and says whether one
	 * has. Two runs of the Agent in one conversation would write over each other.
	 */
	readonly showConversation: (conversationId: string) => Promise<boolean>;
	/** Has an idle Agent go on in a copy of this conversation, which then shows in this one's place. */
	readonly copyConversation: () => Promise<ConversationActionResult>;
	/**
	 * Opens an Agent that exited again, in this conversation; done once it takes messages there. The
	 * other ways to a conversation open it again too, each in its own.
	 */
	readonly reopen: () => Promise<ConversationActionResult>;
	/** Answers the request with this id; an id that is no longer asked makes the answer void. */
	readonly answer: (answer: PendingAnswer) => Promise<ConversationAnswerResult>;
	/** Takes the way out of a question that the Agent offers instead of an answer. */
	readonly dismiss: (requestId: string) => Promise<ConversationAnswerResult>;
	readonly setControl: (controlId: string, optionId: string) => Promise<ConversationControlResult>;
	/** Opens the Agent's own list of a control's values, done once the control has it. */
	readonly openControl: (controlId: string) => Promise<ConversationActionResult>;
	/** Closes that list as it is. */
	readonly closeControl: (controlId: string) => Promise<ConversationActionResult>;
	/** Takes a queued message back to edit it, whose text then comes back for the input box to take. */
	readonly editQueued: (messageId: string) => Promise<ConversationActionResult>;
	readonly removeQueued: (messageId: string) => Promise<ConversationActionResult>;
	readonly sendQueuedNow: (messageId: string) => Promise<ConversationActionResult>;
	readonly stopBackground: (taskId: string) => Promise<ConversationActionResult>;
	/** Shows what the task with this id printed, on a page of the Agent's. */
	readonly showBackground: (taskId: string) => Promise<ConversationActionResult>;
	/** The draft of the view's input box, which the conversation keeps while the box does not show. */
	readonly readDraft: () => ConversationUnsentDraft;
	readonly writeDraft: (draft: ConversationUnsentDraft) => Promise<ConversationActionResult>;
	/** Takes, once, the message that came back before the input box showed; null for none. */
	readonly takeReturned: () => ConversationReturnedMessage | null;
	readonly openFile: (path: string, line: number | null) => Promise<ConversationActionResult>;
	readonly fileExists: (path: string) => Promise<boolean>;
	/** Does on the page of its own the Agent shows what the person does on its card. */
	readonly actOnPage: (step: AgentPageStep) => Promise<ConversationAnswerResult>;
	/** The input box has the text with this id that came back out of the Agent's own. */
	readonly takeHandedBack: (id: string) => void;
	/**
	 * Cancels the question asked on the side with this id, which the Agent answers, so that it gets
	 * no answer; done once the Agent took the cancel.
	 */
	readonly cancelSideQuestion: (questionId: string) => Promise<ConversationActionResult>;
	/**
	 * Takes a file the person pasted or dropped for their next message, telling how much of it is read
	 * as a share from 0 to 1; what it became once read, with the path the message names it by where
	 * it was put on the Agent's computer, or why the Agent did not take it.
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
	/** When the Agent takes its command by this name, without its slash, from the input box. */
	readonly commandTime: (command: string) => ConversationCommandTime;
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
	/**
	 * What the person wrote. Where the Agent runs commands for the person's own shell, a text that
	 * starts with `!` is one; a message that starts so has a space before it.
	 */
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

/** Text that a change left in a file, by which the file opens there. */
export interface ConversationFilePassage {
	/** Which of its lines changed first, from 0. */
	readonly line: number;
	readonly text: string;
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
	/**
	 * Shows what is in the file of a link that the pointer or the keys came to rest on, once they
	 * stayed there for a moment and the link is known to name a file. Call what it returns as soon as
	 * they are off the link. Absent where nothing can look into the Agent's files.
	 */
	readonly hoverFile?: ((link: FileLinkHover) => () => void) | undefined;
	/** Opens what a link in a message names: a file, at the lines it names, or an address the main way. */
	readonly openLink: (href: string) => void;
	/** The other way a web address opens; absent where the application has one way for every address. */
	readonly otherLinkWay?: ((url: string) => LinkBarOtherWay) | undefined;
	/**
	 * Opens a web address in the person's own browser, where they are signed in, whatever they set for
	 * links: a page the Agent has them sign in on.
	 */
	readonly openInBrowser: (url: string) => void;
	/** Copies the address a link names; false where it could not, which the application says. */
	readonly copyAddress: (address: string) => Promise<boolean>;
	/**
	 * Opens a file the conversation names, as the product opens one from its other lists, at the first
	 * of the passages that stands in it once.
	 */
	readonly openFile: (path: string, passages?: readonly ConversationFilePassage[]) => void;
	/**
	 * Whether a name a message writes names a file, from the folder the Agent works in where it is not
	 * a whole path, so that the name links to the file; absent where nothing can tell.
	 */
	readonly probeFile?: MarkdownMessagePorts['probeFile'];
	/** Shows a file the conversation names in the File Bar; absent where no File Bar can. */
	readonly revealFile?: ((path: string) => void) | undefined;
	/**
	 * Offers a copy of the whole path of a file or folder the conversation names, as the Agent's
	 * computer writes it: looks for it at once, and copies it once what this returns is called, or the
	 * path as it is named where it is not found by then or soon after; false where it could not, which
	 * the application says.
	 */
	readonly copyPath: (path: string) => () => Promise<boolean>;
	/** The platform whose keys the view's shortcuts take and show. */
	readonly shortcutPlatform: KeyboardShortcutPlatform;
	/**
	 * Keeps the application's notices, which stand over its content, clear of `controls`, the view's own
	 * at its bottom, until the returned function is called; absent where none stand over the view.
	 */
	readonly keepClear?: ((controls: HTMLElement) => () => void) | undefined;
	/**
	 * Lends the application the view's input box while it takes text, for what the person adds to the
	 * next message from elsewhere in the application, as a file from one of its lists, until the
	 * returned function is called; absent where nothing is added from there.
	 */
	readonly offerInput?: ((input: ConversationInputBox) => () => void) | undefined;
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
	 * Copies a report on `screen`, one of `agent`'s that nothing here can read, and opens the page of
	 * a new issue in the person's browser, for them to paste it there: what the screen shows goes
	 * nowhere by itself. False where it could not be copied, and then opens nothing. Absent where
	 * nothing opens a page there.
	 */
	readonly reportScreen?: ((agent: string, screen: AgentScreen) => Promise<boolean>) | undefined;
	/**
	 * How the person has the Agent's status line under the input box shown; absent where the view
	 * keeps that itself while it shows.
	 */
	readonly statusLineLook?: ConversationStatusLineLook | undefined;
	/**
	 * Shows the Agent's terminal in the conversation's place, for what only that can show. Absent
	 * where there is none to show.
	 */
	readonly showTerminal?: (() => void) | undefined;
	/**
	 * Shows the system's dialog for opening files, starting in the conversation's folder, for the
	 * person to pick any files on the computer where the Agent runs, which the next message names by
	 * their paths; answers those picked, or null when they picked none. Absent where the Agent runs
	 * on another computer, or nothing can show that dialog.
	 */
	readonly pickFiles?: (() => Promise<readonly ConversationPickedFile[] | null>) | undefined;
	/**
	 * Where the files of the paste or the drop being handled are on the computer the Agent runs on,
	 * in their order, null for one that is nowhere on its disk, as a picture copied from a page; null
	 * where none can be told. The view asks once, while the event runs. Absent as `pickFiles` is.
	 */
	readonly placesOf?: (() => Promise<readonly (string | null)[] | null>) | undefined;
	/**
	 * Reads a picture on the Agent's computer by the path that names it. One the person named in a
	 * message of theirs is read wherever it is, and one the Agent named only in the folders the person
	 * gave it. Absent where no file of that computer can be read.
	 */
	readonly readImage?:
		| ((path: string, namedBy: ConversationImageNamer) => Promise<ConversationContent>)
		| undefined;
}

/** What the application does with the view's input box. */
export interface ConversationInputBox {
	/**
	 * Adds files and folders on the Agent's computer to the next message, by their paths, and gives the
	 * box the keys. `typed` is what a shell there takes for them, for a box that holds a command.
	 */
	readonly addFiles: (paths: readonly string[], typed: string) => void;
	/** Adds a text where the caret is, as a paste of it does, and gives the box the keys. */
	readonly addText: (text: string) => void;
	/** Shows on the box whether a drop of what is dragged over the view goes into it. */
	readonly showDrop: (shown: boolean) => void;
}

/** Whose words name a picture by its path. */
export type ConversationImageNamer = 'agent' | 'person';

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
	/**
	 * Takes it, or says why the person cannot now; `refused` hears where the Agent did not take it,
	 * besides what the view says of it.
	 */
	readonly take: (refused?: () => void) => void;
}

/** The way to an earlier conversation, which the person picks from the view's own list of them. */
export interface ConversationListWay {
	/** Why the list does not open now, in words for the person; null where it does. */
	readonly held: string | null;
	/** Whether the Agent is going to the one picked. */
	readonly underWay: boolean;
	/** The button the list stands at while it is open; null for none. */
	readonly openAt: Element | null;
	/** Opens the list at `button`, from whose menu the person took it; the keys return there after. */
	readonly open: (button: HTMLElement) => void;
	/** Opens the list at `button`, which the person pressed, and closes it there at the next press. */
	readonly toggle: (button: HTMLElement) => void;
}

/** A way through the conversation that shows, which gives it the keys. */
interface ConversationMove {
	/** Its keys as the view's shortcuts take them on its platform; null for none. */
	readonly keys: string | null;
	readonly run: () => void;
}

/**
 * What names the conversation that shows and the ways from it, for the application to show where it
 * names the view. A way to a new conversation taken from there gives the conversation the keys
 * first, so that they follow it to the one it goes to; the list of earlier ones takes them itself.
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
	readonly earlier: ConversationListWay | null;
	readonly find: ConversationMove;
	/** The pull request the Agent opened, with what opens it; null for none. */
	readonly pullRequest: {
		/** Its number; null where the Agent's record does not say. */
		readonly number: number | null;
		readonly open: () => void;
	} | null;
	/**
	 * The status line the Agent draws, whether it shows under the input box, and what changes that;
	 * null where it draws none.
	 */
	readonly statusLine: { readonly shown: boolean; readonly toggle: () => void } | null;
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

/** How the person has an Agent's status line shown. */
export interface ConversationStatusLineShown {
	/** Whether one of several lines shows only the first. */
	readonly folded: boolean;
	readonly hidden: boolean;
}

/** What keeps that, for all the conversations that take it from there. */
export interface ConversationStatusLineLook {
	/** The same object until it changes. */
	readonly current: () => ConversationStatusLineShown;
	readonly subscribe: (listener: () => void) => () => void;
	/** Takes how the person has it shown from now on. */
	readonly show: (shown: ConversationStatusLineShown) => void;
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
	/**
	 * Goes back to the main conversation with this item of it in sight, as the step or the plan that a
	 * request below the subagent's conversation is about, since every request is the main one's.
	 */
	readonly reveal: (itemId: string) => void;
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
