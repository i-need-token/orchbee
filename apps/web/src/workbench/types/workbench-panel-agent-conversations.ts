import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';

import type { WorkbenchAgentPanelViews } from '../model/WorkbenchAgentPanelViews';
import type { WorkbenchConversationSessions } from '../model/WorkbenchConversationSessions';
import type { WorkbenchRecentCommands } from '../model/WorkbenchRecentCommands';
import type {
	WorkbenchAgentLookups,
	WorkbenchConversationAgent,
} from './workbench-agent-conversations';
import type { WorkbenchTerminalIsland } from './workbench-terminal-surface';

/**
 * What a Panel running an Agent needs to show the Agent's conversation in place of its terminal;
 * absent where no Server reads the conversations of the Agents in its terminals.
 */
export interface WorkbenchPanelAgentConversations {
	/** The Agents whose conversations their Panels can show, by the Panel's main Presentation ID. */
	readonly agents: ReadonlyMap<string, WorkbenchConversationAgent>;
	/**
	 * Shows the Agent's terminal inside its Panel's conversation, for what the conversation cannot
	 * show or the person types to the Agent; absent where no terminal shows inside another view.
	 */
	readonly island: WorkbenchTerminalIsland | undefined;
	/** Asks the Session what an Agent offers, as its commands; absent where it answers nothing of it. */
	readonly lookups: WorkbenchAgentLookups | undefined;
	/** Opens a web address a message gives in the person's browser; absent where nothing does. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** The commands the person ran lately from each Agent's conversations. */
	readonly recentCommands: WorkbenchRecentCommands;
	/** The conversations the Panels show, each read only while one does. */
	readonly sessions: WorkbenchConversationSessions;
	readonly shortcutPlatform: KeyboardShortcutPlatform;
	/** Touch sizes, where what shows on hover shows at all times. */
	readonly touch: boolean;
	/** What each Panel running an Agent shows. */
	readonly views: WorkbenchAgentPanelViews;
}
