import type { ReactNode } from 'react';

import type { IntlShape } from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationLink,
	PendingRequest,
} from '../agent-conversation-model';
import type { ConversationIsland } from '../agent-conversation-island';
import type {
	AgentConversationViewPorts,
	AgentConversationViewProps,
	ConversationFeed,
	ConversationFocusRequest,
	ConversationEarlierList,
	ConversationOutgoingMessage,
	ConversationRecentCommands,
	ConversationViewKeep,
	PendingAnswer,
} from '../agent-conversation-view';
import type { LiveRecordFile } from '../agent-transcripts';

/** What the Agent does now, which says whether the turn its record ends with still goes on. */
export type LiveConversationActivity = 'idle' | 'unknown' | 'waiting' | 'working';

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
	 * the Session cannot tell. What an earlier run left going on in the background ended with it.
	 */
	readonly agentStartedAt: number | null;
	readonly file: LiveRecordFile;
	/** How many bytes the file holds. */
	readonly size: number;
}

/**
 * One conversation of an Agent read from its record as the record grows, on a reader of its own.
 * What it reads stays in memory while it lasts; nothing keeps it after.
 */
export interface LiveConversation {
	readonly getSnapshot: () => LiveConversationReading;
	readonly subscribe: (listener: () => void) => () => void;
	/** Reads on in the record as it stands now; another file reads it again from the start. */
	update(record: LiveRecord): void;
	setActivity(activity: LiveConversationActivity): void;
	/**
	 * Leaves a line in the conversation, where it stands now, that a screen it does not show was dealt
	 * with in the Agent's terminal; the line lasts as long as the conversation shows.
	 */
	noteHandledInTerminal(): void;
	/** What the Session reads of the Agent's screen now, which the conversation shows as cards where it can. */
	setInterface(reading: LiveInterfaceReading): void;
	/**
	 * Whether another conversation the window hears of now is one the person went to from this one, as
	 * opposed to one the Agent went to from its terminal.
	 */
	leaving(): boolean;
	readContent: AgentConversationViewPorts['readContent'];
	dispose(): void;
}

/**
 * What the person asks Orchbee to do on the Agent's screen in its terminal, as they decided it: each
 * carries what they saw, which the Agent's screen must still show for a key to go in.
 */
export type LiveInterfaceIntent =
	/** Types the message into the Agent's input box and presses Enter. */
	| { readonly kind: 'send'; readonly text: string }
	/** Sends the message the Agent queued with this text into the turn under way. */
	| { readonly kind: 'send-now'; readonly text: string }
	/** Stops the turn under way. */
	| { readonly kind: 'stop' }
	/** Has an idle Agent compact what came before in its conversation. */
	| { readonly kind: 'compact' }
	/** Has an idle Agent start another conversation; this one stays among its earlier ones. */
	| { readonly kind: 'new-conversation' }
	/** Has an idle Agent go back to an earlier conversation, one the Session has named. */
	| { readonly kind: 'resume'; readonly conversationId: string }
	/**
	 * Opens the Agent's own list of its earlier conversations, which the Session offers; a
	 * conversation lists them itself instead, and never asks for it.
	 */
	| { readonly kind: 'open-conversations' }
	/** Goes round the Agent's modes until its screen names this one. */
	| { readonly kind: 'mode'; readonly mode: LiveInterfaceMode }
	/** Opens the Agent's own list of its models, which takes every key until it closes. */
	| { readonly kind: 'open-models' }
	/** Closes that list as it is. */
	| { readonly kind: 'close-models' }
	/** Chooses a model the open list shows, at one of its efforts; null for the effort the list puts it at. */
	| { readonly kind: 'choose-model'; readonly label: string; readonly effort: string | null }
	/** Chooses an option of the question the Agent asks, which answers it. */
	| {
			readonly kind: 'answer';
			readonly question: string;
			readonly option: number;
			readonly label: string;
	  }
	/** Answers the question the Agent asks in the person's own words. */
	| { readonly kind: 'write-in'; readonly question: string; readonly text: string }
	/** Passes over the question the Agent asks, and over none of those after it. */
	| { readonly kind: 'skip'; readonly question: string }
	/** Chooses an option of the confirmation the Agent shows for a command or a file write. */
	| {
			readonly kind: 'choose';
			readonly dialog: LiveInterfaceDialog;
			readonly subject: readonly string[];
			readonly option: number;
			readonly label: string;
	  }
	/** Approves or refuses what a subagent waits for. */
	| { readonly kind: 'approve' | 'deny'; readonly name: string; readonly call: string }
	/** Answers the Agent's question whether to trust its folder, shown with `subject`, by an option. */
	| { readonly kind: 'trust'; readonly subject: readonly string[]; readonly label: string }
	/**
	 * Runs one of the Agent's commands, by its name without the slash, with what follows the name, or
	 * with nothing; an Agent at work takes none.
	 */
	| { readonly kind: 'command'; readonly name: string; readonly arguments: string | null }
	/**
	 * Clears `text` from the Agent's own input box, as a refusal named it, while the box still holds
	 * just that.
	 */
	| { readonly kind: 'clear-input'; readonly text: string }
	/** Leaves the page the Agent shows in its input box's place, with the key the page names. */
	| { readonly kind: 'close-page' }
	/**
	 * Closes the question asked on the side that the Agent shows above its input box, which cancels
	 * one it still answers.
	 */
	| { readonly kind: 'close-side-question' };

/** One of Antigravity CLI's modes, which say how much it does without asking. */
export type LiveInterfaceMode = 'accept-edits' | 'auto' | 'default' | 'plan';

/** What a confirmation on the Agent's screen asks to allow. */
type LiveInterfaceDialog = 'command' | 'file-write';

/** What an option on the Agent's screen does, where the Session's reading of the screen knows. */
type LiveInterfaceMeaning =
	| 'allow'
	| 'allow-always'
	| 'allow-in-conversation'
	| 'deny'
	| 'exit'
	| 'trust'
	| 'write-in';

/** One option as the Agent draws it, in its order. */
export interface LiveInterfaceOption {
	/** The digit that chooses it; null where the Agent draws none. */
	readonly number: number | null;
	readonly label: string;
	/** What it does where the Session knows; null for one worded only by its label. */
	readonly meaning: LiveInterfaceMeaning | null;
	readonly writesSettings: boolean;
}

/** What a subagent waits for the person to approve: its name, the tool, and the call. */
export interface LiveInterfaceSubagentRequest {
	readonly name: string;
	readonly tool: string;
	/** The call as the Agent draws it, with the call's own line breaks. */
	readonly call: string;
}

/** One model in the Agent's list of them. */
interface LiveInterfaceModel {
	readonly label: string;
	/** The Agent's own words for it; null where it gives none. */
	readonly description: string | null;
	/** Whether the Agent answers with it now. */
	readonly current: boolean;
	/** Whether the list's marker is at it. */
	readonly marked: boolean;
}

/** The Agent's own list of its models while it is open, as its screen shows it. */
export interface LiveInterfaceModels {
	readonly choices: readonly LiveInterfaceModel[];
	/** Whether the Agent has more models than its window shows. */
	readonly more: boolean;
	/** The efforts the marked model can think with, in the Agent's order; empty where it has none. */
	readonly efforts: readonly string[];
	/** The one of them the list puts the marked model at; null where it has none. */
	readonly effort: string | null;
	/** Whether a choice is also saved to the Agent's settings. */
	readonly writesSettings: boolean;
}

/**
 * A question the person asked the Agent on the side, as `/btw` asks one, which the Agent answers
 * above its input box and outside the conversation: the question, cut short past 6 KiB, and the
 * answer's Markdown as the Agent's own record holds it, which is null while the Agent answers, and
 * where the Session does not read it whole from that record, though the Agent's screen shows it.
 */
export interface LiveInterfaceSideQuestion {
	readonly question: string;
	readonly state: 'answered' | 'answering';
	readonly answer: string | null;
}

/** What the Agent's screen shows, read whole. */
export type LiveInterfaceSurface =
	/** The input box, with what the screen shows around it. */
	| {
			readonly kind: 'main';
			/** Whether a turn is under way, which what only the background still does is not. */
			readonly busy: boolean;
			/** Whether the input box holds text, which a message would have to type over. */
			readonly draft: boolean;
			/** What a subagent waits for the person to approve; null where none does. */
			readonly subagent: LiveInterfaceSubagentRequest | null;
			/** The mode the Agent works in; null where the screen names none, as a narrow one. */
			readonly mode: LiveInterfaceMode | null;
			/** The model the Agent answers with, as drawn; null where the screen names none. */
			readonly model: string | null;
			/** The Agent's list of its models while it is open; null while it is not. */
			readonly models: LiveInterfaceModels | null;
			/**
			 * The question asked on the side that the Agent shows above its input box; absent while it
			 * shows none, or where the Session does not say, and while its list of models hides it.
			 */
			readonly sideQuestion?: LiveInterfaceSideQuestion | undefined;
	  }
	| {
			readonly kind: 'dialog';
			readonly dialog: LiveInterfaceDialog;
			/** The command or the file's path, a row each as the Agent draws them. */
			readonly subject: readonly string[];
			readonly options: readonly LiveInterfaceOption[];
	  }
	| {
			readonly kind: 'question';
			/** Which question of how many this is, both from 1. */
			readonly index: number;
			readonly total: number;
			readonly question: string;
			readonly options: readonly LiveInterfaceOption[];
			readonly skippable: boolean;
			/** Whether its box for an answer of the person's own is open. */
			readonly writing: boolean;
			/**
			 * The question asked on the side that the Agent shows above this one, as above its input
			 * box; an answer by number leaves it, and skipping or writing an answer closes it first.
			 */
			readonly sideQuestion?: LiveInterfaceSideQuestion | undefined;
	  }
	/** The Agent asks whether to trust its folder, a row each of it as the Agent draws it. */
	| {
			readonly kind: 'trust';
			readonly subject: readonly string[];
			readonly options: readonly LiveInterfaceOption[];
	  }
	/** The Agent's own list of its earlier conversations is open, which takes every key. */
	| { readonly kind: 'conversations' }
	/**
	 * A page the Agent shows in its input box's place, a subagent's or one of its own that a command
	 * opened, which takes every key until it closes. One `asking` about a subagent's call is answered
	 * there, with the key that would close another.
	 */
	| { readonly kind: 'page'; readonly asking: boolean };

/**
 * What the Session reads of the Agent's screen now: a surface; a screen it cannot read, which only
 * the terminal shows; no reading yet; or none at all, where it reads none of this Agent's screens or
 * cannot say.
 */
export type LiveInterfaceReading =
	| { readonly kind: 'read'; readonly surface: LiveInterfaceSurface }
	| { readonly kind: 'none' }
	| { readonly kind: 'pending' }
	| { readonly kind: 'unknown' };

/**
 * Why Orchbee did not do it, or stopped partway: the Session's reasons, the terminal no longer the
 * one the person saw, the Session out of reach, or text the terminal does not take, which is too long
 * or holds a control character.
 */
export type LiveInterfaceRefusal =
	| 'agent-gone'
	| 'busy'
	| 'draft-present'
	| 'no-effect'
	| 'not-delivered'
	| 'person-typed'
	| 'state-changed'
	| 'terminal-changed'
	| 'too-long'
	| 'turn-running'
	| 'unavailable'
	| 'unknown-screen'
	| 'unsendable'
	| 'unsupported';

/**
 * What came of an intent: the Agent's screen showed it done, Orchbee refused before a key that
 * mattered, or the keys went and their effect never showed, so it may or may not have happened.
 */
export type LiveInterfaceOutcome =
	| { readonly kind: 'confirmed' }
	| LiveRefused
	| { readonly kind: 'unknown' };

/**
 * A refusal, with the text the Agent's own input box holds where that is why and the Session names
 * it: as the box draws it, or null where the box shows only part of it.
 */
interface LiveRefused {
	readonly kind: 'refused';
	readonly reason: LiveInterfaceRefusal;
	readonly draftText?: string | null | undefined;
}

/** Carries out one intent on the screen of the Agent whose conversation this is. */
export type LiveInterfaceAct = (intent: LiveInterfaceIntent) => Promise<LiveInterfaceOutcome>;

export interface LiveConversationOptions {
	readonly activity: LiveConversationActivity;
	/**
	 * The conversation's ID, and the folder its Agent works in, from which it names files. A null ID
	 * opens the conversation of an Agent before its first message, which shows at once with nothing
	 * in it; its record, once the Agent writes one, reads into it.
	 */
	readonly context: { readonly id: string | null; readonly workspace: string | null };
	readonly source: AgentConversationSource;
	/**
	 * Acts on the Agent's screen for the person where the Session reads it; null where nothing can, so
	 * the conversation is only read. Only Antigravity CLI's conversation takes it.
	 */
	readonly act: LiveInterfaceAct | null;
	/**
	 * The records of the subagents the conversation started, of which it reads those whose states its
	 * own record leaves open; null leaves them open, as where only its last steps show.
	 */
	readonly subagents: LiveSubagentRecords | null;
	/**
	 * What `act` takes beyond the intents it always does: the Agent's commands, which a message that
	 * starts with one then runs, and an answer to its question whether to trust its folder, which a
	 * card then gives.
	 */
	readonly takes: LiveIntentsTaken;
}

/** The intents an act takes beyond those it always does. */
export interface LiveIntentsTaken {
	/** Clearing what the Agent's own input box holds, as a refusal named it. */
	readonly clearInput: boolean;
	/** Leaving a page the Agent shows in its input box's place. */
	readonly closePage: boolean;
	readonly commands: boolean;
	/**
	 * Asking the Agent a question on the side, as `/btw` does, which its screen then shows with the
	 * answer apart from the conversation, and closing that.
	 */
	readonly sideQuestions: boolean;
	readonly trust: boolean;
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
	sendQueuedNow(messageId: string): Promise<LiveActResult>;
	/**
	 * Clears `text` from the Agent's own input box, as a refusal named it, while the box still holds
	 * just that; null where the Session does not.
	 */
	readonly clearInput: ((text: string) => Promise<LiveAnswerResult>) | null;
	/** Changes one of the settings the conversation's controls show to one of its options. */
	setControl(controlId: string, optionId: string): Promise<LiveControlResult>;
	/** Opens the Agent's own list of a setting's values, done once the control has it. */
	openControl(controlId: string): Promise<LiveActResult>;
	/** Closes that list as it is, wherever it was opened. */
	closeControl(controlId: string): Promise<LiveActResult>;
	/** Leaves the list open for the person, who goes on choosing in it where the Agent draws it. */
	leaveControl(): void;
	/** Answers the request with this id while the Agent's screen still shows it. */
	answer(answer: PendingAnswer): Promise<LiveAnswerResult>;
	/** Takes the way out the Agent's screen offers instead of an answer. */
	dismiss(requestId: string): Promise<LiveAnswerResult>;
	/**
	 * Cancels the question asked on the side with this id, which the Agent answers: its screen closes
	 * it; null where no question is asked on the side.
	 */
	readonly cancelSideQuestion: ((questionId: string) => Promise<LiveActResult>) | null;
}

/**
 * Where what the Agent's screen asks of the person is dealt with: a card in the conversation, only
 * the terminal, nowhere for a screen that reads as asking nothing, or null where no reading says.
 */
export type LiveAskedIn = 'conversation' | 'terminal' | 'nowhere' | null;

/**
 * A screen the Agent shows that the conversation cannot show, which only the terminal shows: one
 * the Session cannot read, or a page in the Agent's input box's place. `command` is the command
 * the person sent from the conversation that opened it, as `/config`, or null for one the Agent
 * showed otherwise.
 */
export interface LiveUnreadScreen {
	readonly command: string | null;
	/**
	 * Closing it from the conversation, where it is a page that asks nothing and the Session closes
	 * pages; null elsewhere, as for a page that asks about a subagent's call, whose key answers that.
	 */
	readonly close: LivePageClose | null;
}

/**
 * Where closing a page of the Agent's from the conversation stands: it can be closed; a close is on
 * its way; the last one went and the page still shows, as one opened inside another does after its
 * key; or Orchbee refused it, for `reason`. A close the Agent's screen shows done leaves no page.
 */
export type LivePageClose =
	| { readonly kind: 'ready' }
	| { readonly kind: 'closing' }
	| { readonly kind: 'still-open' }
	| { readonly kind: 'refused'; readonly reason: LiveInterfaceRefusal };

/** The feed of a live conversation, with what the person can do through the Agent's terminal. */
export interface LiveConversationFeed extends ConversationFeed {
	/** Null where the conversation is only read. */
	readonly terminal: LiveTerminalActions | null;
	/** Where what the Agent's screen asks now is dealt with, which changes as `subscribe` says. */
	readonly askedIn: () => LiveAskedIn;
	/** The screen the Agent shows that the conversation cannot show; null while it shows none. */
	readonly unreadScreen: () => LiveUnreadScreen | null;
	/** Closes that screen where `unreadScreen` offers to, which then says how that stands. */
	readonly closeUnreadScreen: () => void;
	/**
	 * Whether the Agent's screen reads now as a page that asks nothing, which takes every key until
	 * it closes, and which `unreadScreen` offers to close once it lasts.
	 */
	readonly pageOpen: () => boolean;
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
	read(): string;
	/** Keeps `text` as the draft; empty text leaves none. */
	write(text: string): void;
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
 * What the window does with a message's files, links and code, whichever conversation shows, and
 * the files it picks for the next message.
 */
export type LiveConversationPorts = Pick<
	AgentConversationViewPorts,
	| 'copyPath'
	| 'highlight'
	| 'openFile'
	| 'openLink'
	| 'pickFiles'
	| 'probeFile'
	| 'recentCommands'
	| 'revealFile'
	| 'shortcutPlatform'
	| 'showHeading'
>;

/** The commands the person ran lately from a conversation's input box, the latest first. */
export type LiveRecentCommands = ConversationRecentCommands;

export interface AgentConversationLiveProps {
	readonly conversation: LiveConversation;
	/** The input box's draft, which only a conversation that sends through its terminal keeps. */
	readonly draft: LiveConversationDraft;
	readonly feed: LiveConversationFeed;
	/** Gives the conversation the keys: each new object asks again; null until one does. */
	readonly focusRequest: ConversationFocusRequest | null;
	/** Shows what shows on hover at all times, as on a touch screen. */
	readonly hoverless: boolean;
	/** Takes the input box's place where the conversation is only read. */
	readonly input: ReactNode;
	/** What the Agent draws itself, shown above what it asks of the person; null for none. */
	readonly island: ConversationIsland | null;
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
	/** The records of the conversation's subagents, whose conversations open from their cards. */
	readonly subagents: LiveSubagentRecords;
	/**
	 * Shows what the Agent draws itself in the conversation, for the person who asked to see why
	 * Orchbee could not act on it for them; null where what the Agent draws cannot show there.
	 */
	readonly showScreen: (() => void) | null;
	/** Shows the Agent's own list of models in the conversation, to choose from with the keys; null likewise. */
	readonly showModels: (() => void) | null;
	/** Shows the Agent's own input box in the conversation, to type to it directly; null likewise. */
	readonly typeInPlace: (() => void) | null;
	/**
	 * The files and folders where the Agent runs whose paths match `query`, for the person to name after
	 * `@`, each path below there; null where none can be listed, and a null port where nothing lists them.
	 */
	readonly findFiles: LiveFileFinder | null;
	/** The commands the Agent's `/` takes, for the person to choose after `/`; null where none are listed. */
	readonly commands: LiveCommandList | null;
	/**
	 * The Agent's earlier conversations in its folder, which the view lists itself for the person to go
	 * to one; null where they cannot be listed, which leaves the view no way to them.
	 */
	readonly earlier: LiveEarlierConversations | null;
}

/** A file or folder where the Agent runs, its path below there with forward slashes. */
export interface LiveFileMatch {
	readonly kind: 'file' | 'folder';
	readonly path: string;
}

/** Finds the files and folders where the Agent runs, the best first for `query`. */
export type LiveFileFinder = (
	query: string,
	signal: AbortSignal,
) => Promise<readonly LiveFileMatch[] | null>;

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

/** The root of the live conversation's chunk, which loads the first time a conversation shows. */
/**
 * What the Agent's screen asks of the person as cards, while no conversation of it shows yet, as
 * while it starts: read from each reading of its screen, answered through `act`.
 */
export interface LiveRequestCards {
	read(reading: LiveInterfaceReading): void;
	/** What the screen asks that a card shows. */
	pending(): readonly PendingRequest[];
	/** Where what the screen asks is dealt with now, as a conversation's are. */
	askedIn(): LiveAskedIn;
	answer(answer: PendingAnswer): Promise<LiveAnswerResult>;
	dismiss(requestId: string): Promise<LiveAnswerResult>;
	dispose(): void;
}

export interface AgentConversationLiveModule {
	readonly AgentConversationLive: (props: AgentConversationLiveProps) => ReactNode;
	/** The value of a model or mode before an Agent starts that leaves it to the Agent's own setting. */
	readonly agentOwnSetting: string;
	/** The view itself, for a conversation the window builds, as a new one's before its Agent starts. */
	readonly AgentConversationView: (props: AgentConversationViewProps) => ReactNode;
	readonly openLiveConversation: (options: LiveConversationOptions) => LiveConversation;
	/** Cards for what the Agent's screen asks, `changed` called as they change. */
	readonly openRequestCards: (
		act: LiveInterfaceAct,
		changed: () => void,
		trust: boolean,
	) => LiveRequestCards;
	/** Why Orchbee did not do what the person asked, in their words, which name the Agent `agent`. */
	readonly refusalText: (intl: IntlShape, reason: LiveInterfaceRefusal, agent: string) => string;
}
