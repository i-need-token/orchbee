import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { ConversationPickedFile } from '../../agent-conversation-view';
import type { WorkbenchAgentPanelViews } from '../model/WorkbenchAgentPanelViews';
import type { WorkbenchAgentStarts } from '../model/WorkbenchAgentStarts';
import type { WorkbenchConversationSessions } from '../model/WorkbenchConversationSessions';
import type { WorkbenchRecentCommands } from '../model/WorkbenchRecentCommands';
import type { WorkbenchStatusLineLook } from '../model/WorkbenchStatusLineLook';
import type {
	WorkbenchAgentLookups,
	WorkbenchConversationAgent,
} from './workbench-agent-conversations';
import type {
	WorkbenchAgentCatalogSource,
	WorkbenchAgentConversationStart,
} from './workbench-agent-start';
import type { WorkbenchAuthority } from './workbench-authority';
import type { WorkbenchClientBuild } from './workbench-client-build';

/**
 * What a Panel running an Agent needs to show the Agent's conversation in place of its terminal;
 * absent where no Server reads the conversations of the Agents in its terminals.
 */
export interface WorkbenchPanelAgentConversations {
	/** The Agents whose conversations their Panels can show, by the Panel's main Presentation ID. */
	readonly agents: ReadonlyMap<string, WorkbenchConversationAgent>;
	/** What a report on a screen of an Agent's says of this window; absent where nothing tells. */
	readonly clientBuild: WorkbenchClientBuild | undefined;
	/** This computer's dialog for picking files; absent where none shows, as in a browser. */
	readonly filePicker: WorkbenchConversationFilePicker | undefined;
	/** Keeps the window's notices clear of a conversation's controls until what it returns is called. */
	readonly keepClear: (controls: HTMLElement) => () => void;
	/** Asks the Session what an Agent offers, as its commands; absent where it answers nothing of it. */
	readonly lookups: WorkbenchAgentLookups | undefined;
	/** The machine the terminal, given by its Presentation, runs on, `local` for this computer. */
	readonly machineOf: (presentationId: TerminalPresentationId) => string;
	/**
	 * Opens an address in the person's browser or mail program, as a link of a message to mail, or to
	 * the web in a window that shows no pages itself; absent where nothing does.
	 */
	readonly openExternal: ((target: string) => void) | undefined;
	/** The commands the person ran lately from each Agent's conversations. */
	readonly recentCommands: WorkbenchRecentCommands;
	/**
	 * Stores a file a person added to a conversation's message on the machine of the terminal, given by
	 * its Presentation; absent where the Session keeps none there.
	 */
	readonly storeFile: WorkbenchAuthority['storeTerminalFile'];
	/** How the person has the Agents' status lines shown. */
	readonly statusLineLook: WorkbenchStatusLineLook;
	/** The conversations the Panels show, each read only while one does. */
	readonly sessions: WorkbenchConversationSessions;
	/**
	 * The pages of new conversations whose Agents have not started; absent where the Session holds no
	 * Agent's start for a person to start.
	 */
	readonly starts: WorkbenchPanelAgentStarts | undefined;
	readonly shortcutPlatform: KeyboardShortcutPlatform;
	/**
	 * Brings the terminal of this Presentation to the front, with its Agent's conversation where its
	 * Panel can show one; false where no Panel holds it any more.
	 */
	readonly showConversation: (presentationId: TerminalPresentationId) => boolean;
	/**
	 * Where the terminal a Panel shows stands, as the Session reads it now: the directory its shell
	 * reported, else its process's, else its Workspace's; null without an answer. Absent where nothing
	 * reads it.
	 */
	readonly terminalFolder:
		| ((panelId: string, presentationId: TerminalPresentationId) => Promise<string | null>)
		| undefined;
	/** Touch sizes, where what shows on hover shows at all times. */
	readonly touch: boolean;
	/** What each Panel running an Agent shows. */
	readonly views: WorkbenchAgentPanelViews;
}

/**
 * The files of this computer a conversation's next message names by their paths, picked in the
 * system's dialog, pasted or dropped, for an Agent that runs here and so can read them.
 */
export interface WorkbenchConversationFilePicker {
	/** Whether the terminal, given by its Presentation, runs on this computer. */
	readonly picksFor: (presentationId: TerminalPresentationId) => boolean;
	/**
	 * Shows the dialog, starting in `folder`, or in the folder of the terminal's Workspace where it
	 * is null; answers the files picked, or null for none.
	 */
	readonly pick: (
		presentationId: TerminalPresentationId,
		folder: string | null,
	) => Promise<readonly ConversationPickedFile[] | null>;
	/**
	 * Where the files of the paste or the drop being handled are on this computer, in their order,
	 * null for one that is nowhere on disk; null where it cannot be told. Call it while the event runs.
	 */
	readonly arriving: () => Promise<readonly (string | null)[] | null>;
}

/** What a Panel needs to show the page of a new conversation before its Agent starts. */
export interface WorkbenchPanelAgentStarts {
	/** The Agents of a machine, for those a new conversation there can start; undefined where none tells. */
	readonly catalogOn: (machine: string) => WorkbenchAgentCatalogSource | undefined;
	/** The folder a new Tab of the Workspace holding the Presentation starts in; null where unknown. */
	readonly folderOf: (presentationId: TerminalPresentationId) => string | null;
	/**
	 * Opens an earlier conversation of an Agent in a new Tab, where the Agent starts in it, for one of
	 * the machine new Tabs run on; absent while none can start there.
	 */
	readonly openConversation: WorkbenchAgentConversationStart | undefined;
	/** The machine a new Tab runs on, `local` for this computer. */
	readonly newTabMachine: string;
	/** Each draft's input box and start in this window. */
	readonly starts: WorkbenchAgentStarts;
}
