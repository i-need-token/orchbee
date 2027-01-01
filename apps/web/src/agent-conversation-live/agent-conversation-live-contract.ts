import type { ReactNode } from 'react';

import type { IntlShape } from '@orchbee/i18n';
import type { KeyboardShortcutEvent, KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';

import type {
	AgentConversation,
	AgentConversationSource,
	AgentPage,
	AgentPageStep,
	ConversationCapabilities,
	ConversationError,
	ConversationLink,
	PendingRequest,
} from '../agent-conversation-model';
import type { ConversationRewind, RewoundFiles } from '../agent-conversation-policy';
import type {
	AgentConversationViewPorts,
	AgentConversationViewProps,
	ConversationActions,
	ConversationElsewhere,
	ConversationFeed,
	ConversationFocusRequest,
	ConversationEarlierList,
	ConversationOrigin,
	ConversationOutgoingMessage,
	ConversationRecentCommands,
	ConversationSnapshot,
	ConversationUnsentDraft,
	ConversationViewKeep,
	PendingAnswer,
	UnreadAgentScreen,
} from '../agent-conversation-view';
import type {
	KeptText,
	LiveRecordFile,
	TranscriptClientShare,
	TranscriptEnd,
} from '../agent-transcripts';
import type {
	LiveInterfaceAct,
	LiveInterfaceModels,
	LiveInterfaceReading,
	LiveInterfaceRefusal,
	LiveIntentsTaken,
	LiveRefused,
} from './live-interface-contract';
import type { Outgoing } from './outgoing-messages';
import type { SubagentViewKeep } from './SubagentViewKeep';

/**
 * What the Agent does now, which says whether the turn its record ends with still goes on: it may
 * wait between turns for a command to end that the person ran in their own shell, have exited, start
 * again in its terminal after it did, or be out of reach with the machine it runs on.
 */
export type LiveConversationActivity =
	| 'awaiting-command'
	| 'disconnected'
	| 'ended'
	| 'idle'
	| 'opening'
	| 'unknown'
	| 'waiting'
	| 'working';

/**
 * How far the conversation is read: its first view is still being read, it shows, or its record
 * could not be read into a conversation.
 */
export type LiveConversationReading =
	| { readonly kind: 'failed' }
	| { readonly kind: 'opening' }
	| { readonly kind: 'shown'; readonly feed: LiveConversationFeed };

/** A conversation's record as it stands. */
export interface LiveRecord {
	/**
	 * When the run of the Agent that writes it started, by the clock that times the record; null where
	 * the Session cannot tell, and infinite while no Agent is in the conversation. What an earlier run
	 * left going on in the background ended with it.
	 */
	readonly agentStartedAt: number | null;
	/** Where the conversation ends, as the Session knows it before the file tells so itself. */
	readonly endsAt: TranscriptEnd | null;
	readonly file: LiveRecordFile;
	/** How many bytes the file holds. */
	readonly size: number;
}

/**
 * What reads the records of all of a window's conversations, on a thread of its own that starts with
 * the first and ends a little after the last.
 */
export interface LiveRecordReader {
	/** Has the thread there for a conversation that is about to be read. */
	start(): void;
	/** One conversation's use of it, which counts until that is disposed. */
	share(): TranscriptClientShare;
	dispose(): void;
}

/**
 * A conversation that shows no more, as the window keeps it in its memory: as it showed last, for the
 * next time to show at once, and what was read of its record, to read on from. Nothing in it acts on
 * the Agent or goes on.
 */
export interface LiveKeptConversation {
	/** How much text of the conversation it holds, in characters. */
	readonly length: number;
}

/** A subagent's conversation the person opened from its card in another one, for the next view too. */
export interface LiveOpenedSubagent {
	/** Where its views keep where the person reads it. */
	readonly keep: SubagentViewKeep;
	/** The conversation as it showed last; null while a view reads it, or none did yet. */
	readonly kept: LiveKeptConversation | null;
	readonly link: ConversationLink;
	/** The conversation as a view reads it; null while none does. */
	readonly live: LiveConversation | null;
	/** The card it was opened from. */
	readonly origin: ConversationOrigin;
}

/**
 * One conversation of an Agent read from its record as the record grows. What it reads stays in
 * memory while it lasts; of what it holds then, only what `kept` gives outlasts it.
 */
export interface LiveConversation {
	/** The subagent's conversation that shows in this one's place, for the next view too; null for none. */
	readonly opened: LiveOpenedSubagent | null;
	setOpened(opened: LiveOpenedSubagent | null): void;
	/** What reads its record, for those of its subagents to be read by too. */
	readonly reader: LiveRecordReader;
	readonly getSnapshot: () => LiveConversationReading;
	readonly subscribe: (listener: () => void) => () => void;
	/**
	 * Reads on in the record as it stands now; another file reads it again from the start. `id` is the
	 * conversation's, which one opened before its first message has only by now.
	 */
	update(id: string, record: LiveRecord): void;
	setActivity(activity: LiveConversationActivity): void;
	/** What the Session reads of the Agent's screen now, which the conversation shows as cards. */
	setInterface(reading: LiveInterfaceReading): void;
	/**
	 * Shows, once the conversation is shown, the `messages` that the Agent took before, in the order they
	 * went, but for those its record holds by now.
	 */
	showFirst(messages: readonly LiveFirstMessage[]): void;
	/**
	 * Whether another conversation the window hears of now is one the person went to from this one, as
	 * opposed to one the Agent went to from its terminal.
	 */
	leaving(): boolean;
	/**
	 * Settles once all that the person sent while the Agent started again went to it or came back; null
	 * while nothing waits for that.
	 */
	sending(): Promise<unknown> | null;
	/**
	 * What the Agent's own input box holds by its screen as read since the conversation opened; null for
	 * nothing, and undefined where it was not read.
	 */
	agentDraft(): ConversationSnapshot['agentDraft'];
	readContent: AgentConversationViewPorts['readContent'];
	/**
	 * The conversation as it stands, for the window to keep once it shows no more, with as much of its
	 * end as `text` says, and from the entry `place` on, where the person reads, if that may be; null
	 * where there is nothing to show.
	 */
	kept(text: KeptText, place: string | null): LiveKeptConversation | null;
	dispose(): void;
}

export interface LiveConversationOptions {
	readonly activity: LiveConversationActivity;
	/**
	 * The conversation's ID, and the folder its Agent works in, from which it names files. A null ID
	 * opens the conversation of an Agent before its first message, which shows at once with nothing
	 * in it; its record, once the Agent writes one, reads into it.
	 */
	readonly context: { readonly id: string | null; readonly workspace: string | null };
	/** The conversation as the window kept it since it showed last, to show at once; null for none. */
	readonly kept: LiveKeptConversation | null;
	readonly reader: LiveRecordReader;
	readonly source: AgentConversationSource;
	/**
	 * Acts on the Agent's screen for the person where the Session reads it; null where nothing can, so
	 * the conversation is only read. Only Antigravity CLI's conversation takes it, but for the person's
	 * Ctrl+C, which goes to any Agent.
	 */
	readonly act: LiveInterfaceAct | null;
	/**
	 * The records of the subagents the conversation started, of which it reads those whose states its
	 * own record leaves open; null leaves them open, as where only its last steps show.
	 */
	readonly subagents: LiveSubagentRecords | null;
	readonly takes: LiveIntentsTaken;
	/** Shows the terminal in the conversation's place, by the person's Ctrl+C once the Agent exited. */
	readonly showTerminal: () => void;
	/**
	 * Takes a text that came out of the Agent's own input box or queue once the conversation no
	 * longer shows, for the draft of its input box, so that it is not lost.
	 */
	readonly handBack: (text: string) => void;
	/**
	 * The text the Agent's own input box held whole when the window last knew it, as one it put there,
	 * of which that box may show only a part; null where the window knows none.
	 */
	readonly inAgentBox: string | null;
	/**
	 * Where the person went back to in the conversation since the window opened, the last one last,
	 * which the record may not say yet; `noteRewind` takes each new one, for the next time it opens.
	 */
	readonly rewinds: readonly ConversationRewind[];
	readonly noteRewind: (rewind: ConversationRewind) => void;
	/**
	 * How turns of the conversation ended by what the Agent's screen said, which the record leaves
	 * out, one for each turn at most; `noteEnding` takes each new one, for the next time it opens.
	 */
	readonly endings: readonly ConversationEnding[];
	readonly noteEnding: (ending: ConversationEnding) => void;
	/**
	 * When turns of the conversation were over by what the window saw, by the turn, which the record
	 * may tell too early; `noteTurnEnd` takes each new one, for the next time it opens.
	 */
	readonly turnEnds: ReadonlyMap<string, number>;
	readonly noteTurnEnd: (turn: string, at: number) => void;
	/**
	 * The commands run in the conversation whose output its record leaves out, and the messages it had no
	 * copy of, as they stood when it last closed; `noteCommands` takes them as it closes, for the next
	 * time it opens.
	 */
	readonly commands: readonly LiveKeptCommand[];
	readonly noteCommands: (commands: readonly LiveKeptCommand[]) => void;
	/**
	 * The Agent's list of its models as the window last read it in any conversation, which the menu of
	 * models shows at once; null for never. `noteModels` takes the list each time it is read.
	 */
	readonly models: LiveKnownModels | null;
	readonly noteModels: (models: LiveKnownModels) => void;
}

/** An Agent's own list of its models as the window last read it. */
export interface LiveKnownModels extends Pick<
	LiveInterfaceModels,
	'choices' | 'more' | 'writesSettings'
> {
	/** The efforts of each model that the list ever stood on, which tells them for no other. */
	readonly efforts: ReadonlyMap<string, readonly string[]>;
}

/**
 * A command run in a conversation, or a message that the record had no copy of, as the window keeps it
 * while the conversation is closed.
 */
export interface LiveKeptCommand extends Readonly<Outgoing> {
	/** Whether the person has it back where the Agent is gone by then, as nothing told what became of it. */
	readonly returns: boolean;
	/** The last message from the person that the record had then; null for none. A copy comes after it. */
	readonly seen: string | null;
}

/** How a turn ended without finishing, by what the Agent's screen said of it. */
export interface ConversationEnding {
	/** The last item the record held of the turn then; null for none. More of the turn undoes this. */
	readonly afterItem: string | null;
	/** The error that ended it; null where the person stopped it. */
	readonly error: ConversationError | null;
	/** The step the Agent says the error came at, which no other error has; null where it says none. */
	readonly step: number | null;
	readonly turn: string;
}

/** What became of what the person asked through the Agent's terminal: done, or refused and why. */
export type LiveActResult = { readonly kind: 'done' } | LiveRefused;

/**
 * What became of a message: sent, waiting in the Agent's queue until its turn ends where it was to go
 * into the turn under way, or refused, so it is not in the conversation.
 */
export type LiveSendResult =
	| LiveActResult
	| { readonly kind: 'queued'; readonly reason: LiveInterfaceRefusal | null };

/**
 * What became of an answer to what the Agent's screen asks: as for any act, or the keys went and
 * their effect never showed, so it may or may not have taken effect.
 */
export type LiveAnswerResult = LiveActResult | { readonly kind: 'unconfirmed' };

/**
 * What became of a compaction: as for any act, or the Agent took the command and did nothing, as one
 * with nothing to compact yet does.
 */
export type LiveCompactResult = LiveActResult | { readonly kind: 'not-started' };

/**
 * What became of a change of one of the Agent's settings: as for any act; a value the Agent does not
 * have where it runs; or stopped on the way at another value, which the Agent keeps.
 */
export type LiveControlResult =
	| LiveActResult
	| { readonly kind: 'not-offered' }
	| {
			readonly kind: 'stopped';
			readonly optionId: string;
			/** Whether the Agent asks the person less there than before the change. */
			readonly freer: boolean;
			readonly reason: LiveInterfaceRefusal;
	  };

/** What the person does in a live conversation through the Agent's terminal, answered in reasons. */
export interface LiveTerminalActions {
	send(message: ConversationOutgoingMessage): Promise<LiveSendResult>;
	stop(): Promise<LiveActResult>;
	/** Has the Agent compact what came before, which is done once it starts to. */
	compact(): Promise<LiveCompactResult>;
	/** Has the Agent start another conversation, done once the window shows that one. */
	newConversation(): Promise<LiveActResult>;
	/** Has the Agent go back to an earlier conversation, done once the window shows that one. */
	resume(conversationId: string): Promise<LiveActResult>;
	/**
	 * Has the Agent go on in a copy of this conversation, done once the window shows that one; null
	 * where the Session runs no commands.
	 */
	readonly copyConversation: (() => Promise<LiveActResult>) | null;
	/** Takes a message that waits in the Agent's queue out of it, whose text then comes back to edit. */
	editQueued(messageId: string): Promise<LiveActResult>;
	removeQueued(messageId: string): Promise<LiveActResult>;
	sendQueuedNow(messageId: string): Promise<LiveActResult>;
	/** Empties the Agent's own input box, for a text there that shows only in part. */
	clearInput(): Promise<LiveAnswerResult>;
	/** The person's own input box has the text with this id that came back out of the Agent's. */
	takeHandedBack(id: string): void;
	/** Changes one of the settings the conversation's controls show to one of its options. */
	setControl(controlId: string, optionId: string): Promise<LiveControlResult>;
	/** Opens the Agent's own list of a setting's values, done once the control has it. */
	openControl(controlId: string): Promise<LiveActResult>;
	/** Closes that list as it is. */
	closeControl(controlId: string): Promise<LiveActResult>;
	/** Answers the request with this id while the Agent's screen still shows it. */
	answer(answer: PendingAnswer): Promise<LiveAnswerResult>;
	/** Takes the way out the Agent's screen offers instead of an answer. */
	dismiss(requestId: string): Promise<LiveAnswerResult>;
	/** Does on the page the Agent shows what the person does on its card. */
	actOnPage(step: AgentPageStep): Promise<LiveAnswerResult>;
	/**
	 * Has the Agent go back to before the person's message with this id, with the files it changed since
	 * or without them, or show its own list of their messages where only that can tell which one it is;
	 * null where the Session runs no commands.
	 */
	readonly goBackTo: ((messageId: string, files: RewoundFiles) => Promise<LiveActResult>) | null;
	/** Has the idle Agent show the page of all its conversations. */
	manageConversations(): Promise<LiveActResult>;
	/** Stops the task with this id that runs in the background. */
	stopBackground(taskId: string): Promise<LiveActResult>;
	/** Has the Agent show what the task with this id printed, on a page of its own. */
	showBackground(taskId: string): Promise<LiveActResult>;
	/**
	 * Cancels the question asked on the side with this id, which the Agent answers: its screen closes
	 * it; null where no question is asked on the side.
	 */
	readonly cancelSideQuestion: ((questionId: string) => Promise<LiveActResult>) | null;
}

/**
 * Opens an Agent that exited again, in the shell it ran in, done once it can be talked to there: the
 * conversation goes on where it is, or the window shows the other one.
 */
export interface LiveReopening {
	/** Goes on in the conversation that shows, or starts one where that had nothing in it. */
	here(): Promise<LiveActResult>;
	/** Goes to another conversation by its ID, or to a new one for null. */
	elsewhere(conversationId: string | null): Promise<LiveActResult>;
}

/** The feed of a live conversation, with what the person can do through the Agent's terminal. */
export interface LiveConversationFeed extends ConversationFeed {
	/** Null where the conversation is only read. */
	readonly terminal: LiveTerminalActions | null;
}

/** What a follow of a record says: the file as it stands, none for now, or that it cannot be read. */
export type LiveRecordState =
	| { readonly kind: 'file'; readonly record: LiveRecord }
	| { readonly kind: 'none' }
	| { readonly kind: 'unreadable' };

/** One follow of a record, which lasts until `close`. */
export interface LiveRecordFollow {
	readonly getSnapshot: () => LiveRecordState;
	readonly subscribe: (listener: () => void) => () => void;
	close(): void;
}

/**
 * The records of the conversations of the subagents that work for the conversation that shows, its
 * own and theirs, by the link on each one's card. The window follows one only while that card is open,
 * the subagent's conversation shows, or nothing else says whether the subagent still works.
 */
export interface LiveSubagentRecords {
	/** Follows the record, which reads as unreadable where the Session finds none. */
	follow(link: ConversationLink): LiveRecordFollow;
}

/**
 * What the person typed in a conversation's input box and has not sent, which the window keeps in its
 * memory while the conversation does not show, as while its Panel shows the terminal; nothing stores it.
 */
export interface LiveConversationDraft {
	read(): ConversationUnsentDraft;
	/** Keeps `draft`, which stands for nothing without a text and none it took the place of. */
	write(draft: ConversationUnsentDraft): void;
	/** Takes, once, a message that came back before the conversation showed; null for none. */
	takeReturned(): LiveReturnedMessage | null;
}

/**
 * A message that came back before its conversation showed, as the first message of its Agent's start
 * that the Agent did not take while it ran: why, or null where it may have gone all the same.
 */
export interface LiveReturnedMessage {
	readonly refusal: LiveInterfaceRefusal | null;
	readonly text: string;
}

/**
 * What the Agent took as it started, before its conversation showed, which its record may hold nothing
 * of: one of the Agent's commands that opened nothing, one for the person's own shell, or a message.
 */
export interface LiveFirstMessage {
	/** What the Agent printed for one of its commands; null for the others. */
	readonly answer: string | null;
	/** The error its screen says ended the turn of a message, in its words; null for none so far. */
	readonly error: string | null;
	readonly sentAt: number;
	/** As the person wrote it. */
	readonly text: string;
}

/**
 * What the window does with a message's files, links and code, whichever conversation shows, the
 * files it picks for the next message, and what it does about a screen only the terminal shows.
 */
export type LiveConversationPorts = Pick<
	AgentConversationViewPorts,
	| 'copyAddress'
	| 'copyPath'
	| 'highlight'
	| 'hoverFile'
	| 'keepClear'
	| 'offerInput'
	| 'openFile'
	| 'openInBrowser'
	| 'openLink'
	| 'otherLinkWay'
	| 'pickFiles'
	| 'placesOf'
	| 'probeFile'
	| 'readImage'
	| 'recentCommands'
	| 'reportScreen'
	| 'revealFile'
	| 'shortcutPlatform'
	| 'showHeading'
	| 'showTerminal'
	| 'statusLineLook'
>;

/** The commands the person ran lately from a conversation's input box, the latest first. */
export type LiveRecentCommands = ConversationRecentCommands;

export interface AgentConversationLiveProps {
	readonly conversation: LiveConversation;
	/** The input box's draft, which only a conversation that sends through its terminal keeps. */
	readonly draft: LiveConversationDraft;
	/** Where another run of the Agent has the conversation open too; null for none. */
	readonly elsewhere: ConversationElsewhere | null;
	readonly feed: LiveConversationFeed;
	/** Gives the conversation the keys: each new object asks again; null until one does. */
	readonly focusRequest: ConversationFocusRequest | null;
	/** Shows what shows on hover at all times, as on a touch screen. */
	readonly hoverless: boolean;
	/** Takes the input box's place where the conversation is only read. */
	readonly input: ReactNode;
	/**
	 * Where the views of the conversation keep where the person reads it, for the main conversation's
	 * view that shows it next to start there.
	 */
	readonly keep: ConversationViewKeep;
	readonly ports: LiveConversationPorts;
	/**
	 * The ID of the conversation the Agent was in before this one, which has nothing in it yet, to go
	 * back to; null for none.
	 */
	readonly previous: string | null;
	/** Opens the Agent again once it exited; null where nothing can. */
	readonly reopening: LiveReopening | null;
	/** The records of the conversation's subagents, whose conversations open from their cards. */
	readonly subagents: LiveSubagentRecords;
	/**
	 * The files and folders where the Agent runs whose paths match `query`, for the person to name after
	 * `@`, each path below there; null where none can be listed, and a null port where nothing lists them.
	 */
	readonly findFiles: LiveFileFinder | null;
	/**
	 * Stores a file the person added to their next message where the Agent runs, for the message to
	 * name; null where none can be, which leaves the files the Agent can read where they are.
	 */
	readonly storeFile: LiveFileStore | null;
	/** The commands the Agent's `/` takes, for the person to choose after `/`; null where none are listed. */
	readonly commands: LiveCommandList | null;
	/**
	 * The Agent's earlier conversations in its folder, which the view lists itself for the person to go
	 * to one; null where they cannot be listed, which leaves the view no way to them.
	 */
	readonly earlier: LiveEarlierConversations | null;
	/**
	 * Opens one of those in a new Tab beside this one's, whatever the Agent does here; null where none
	 * can.
	 */
	readonly openInTab: ConversationActions['openConversationInTab'] | null;
}

/** A file or folder where the Agent runs, its path below there with forward slashes. */
export interface LiveFileMatch {
	readonly kind: 'file' | 'folder';
	readonly path: string;
}

/**
 * Finds the files and folders where the Agent runs, the best first for `query`; for an empty one,
 * those of `named` that are there, by the paths the conversation names them, and then what the
 * folder itself holds.
 */
export type LiveFileFinder = (
	query: string,
	named: readonly string[],
	signal: AbortSignal,
) => Promise<readonly LiveFileMatch[] | null>;

/** Where a file was stored on the Agent's machine, or why it was not. */
export type LiveStoredFile =
	| { readonly kind: 'stored'; readonly path: string }
	| {
			readonly kind: 'failed';
			/** `unreadable` names one this window could not read, such as a dropped folder. */
			readonly reason: 'no-space' | 'too-large' | 'unavailable' | 'unreadable';
	  };

/** Stores a file on the Agent's machine, `progress` hearing the share of it stored so far. */
export type LiveFileStore = (
	file: File,
	progress: (share: number) => void,
) => Promise<LiveStoredFile>;

/** One of the commands the Agent's `/` takes, as the Session lists them. */
export interface LiveAgentCommand {
	/** Its name without the slash. */
	readonly name: string;
	/** What it takes after its name, as `[file]`; null for one that takes nothing. */
	readonly argumentHint: string | null;
	/** Built into the Agent, the person's own, a skill, or one a plugin brings. */
	readonly kind: 'built-in' | 'plugin' | 'skill' | 'user-command';
	/** Its own description from its file; null for a built-in one, which Orchbee words. */
	readonly description: string | null;
}

/**
 * Lists the commands the Agent's `/` takes, built into it first, then the person's own; null where
 * the Session could not list them now.
 */
export type LiveCommandList = () => Promise<readonly LiveAgentCommand[] | null>;

/**
 * Lists the Agent's earlier conversations in its folder, the newest first; null where the Session
 * could not list them now.
 */
export type LiveEarlierConversations = () => Promise<ConversationEarlierList | null>;

/**
 * What the Agent's screen asks of the person as cards, while no conversation of it shows yet, as
 * while it starts: read from each reading of its screen, answered through `act`.
 */
export interface LiveRequestCards {
	read(reading: LiveInterfaceReading): void;
	/** What the screen asks that a card shows. */
	pending(): readonly PendingRequest[];
	/** The page of its own the Agent shows, as where it is set up first; null for none. */
	page(): AgentPage | null;
	/** What the Agent shows that nothing here can read, once it lasts; null for nothing. */
	unread(): UnreadAgentScreen | null;
	answer(answer: PendingAnswer): Promise<LiveAnswerResult>;
	dismiss(requestId: string): Promise<LiveAnswerResult>;
	actOnPage(step: AgentPageStep): Promise<LiveAnswerResult>;
	dispose(): void;
}

/** The root of the live conversation's chunk, which loads the first time a conversation shows. */
export interface AgentConversationLiveModule {
	readonly AgentConversationLive: (props: AgentConversationLiveProps) => ReactNode;
	/** The value of a model or mode before an Agent starts that leaves it to the Agent's own setting. */
	readonly agentOwnSetting: string;
	/** The view itself, for a conversation the window builds, as a new one's before its Agent starts. */
	readonly AgentConversationView: (props: AgentConversationViewProps) => ReactNode;
	/** Whether a key is the person's Ctrl+C for the Agent, as the view takes it. */
	readonly isInterrupt: (
		event: KeyboardShortcutEvent,
		platform: KeyboardShortcutPlatform,
	) => boolean;
	readonly openLiveConversation: (options: LiveConversationOptions) => LiveConversation;
	/** What a window's conversations are read by, one for all of them. */
	readonly openRecordReader: () => LiveRecordReader;
	/** Cards for what the Agent's screen asks, `changed` called as they change. */
	readonly openRequestCards: (
		act: LiveInterfaceAct,
		changed: () => void,
		takes: LiveIntentsTaken,
	) => LiveRequestCards;
	/** Why Orchbee did not do what the person asked, in their words, which name the Agent `agent`. */
	readonly refusalText: (intl: IntlShape, reason: LiveInterfaceRefusal, agent: string) => string;
	/** The same for an Agent that exited and did not open again. */
	readonly reopenRefusalText: (
		intl: IntlShape,
		reason: LiveInterfaceRefusal,
		agent: string,
	) => string;
	/**
	 * What the input box takes for Antigravity CLI, where the Session runs its commands and where it
	 * does not.
	 */
	readonly inputCapabilities: (commands: boolean) => ConversationCapabilities;
	/** The view's actions for what the input box takes besides words, by what `sources` can do. */
	readonly inputActions: (
		intl: IntlShape,
		conversation: () => AgentConversation,
		sources: LiveInputSources,
	) => LiveInputActions;
}

/**
 * What the input box takes from where the Agent runs: its folder's files, its commands, and where the
 * files the person adds go, each null where there is none.
 */
export interface LiveInputSources {
	readonly commands: LiveCommandList | null;
	readonly findFiles: LiveFileFinder | null;
	readonly storeFile: LiveFileStore | null;
}

/** The actions of the conversation view that need only those, whether the Agent runs yet or not. */
export type LiveInputActions = Partial<
	Pick<ConversationActions, 'attach' | 'commandTime' | 'neededArgument' | 'suggest'>
>;
