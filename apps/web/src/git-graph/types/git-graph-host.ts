import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';

import type { AgentStateLook } from '../../agent-state-glyph';
import type { FileTabChangeInput } from '../../file-overlay';
import type { FileResource } from '../../file-session';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from '../../source-control';

/** An Agent at work in a Workspace, as the graph shows it on the branch checked out there. */
export interface GraphPlaceAgent {
	readonly id: string;
	/** Which one it is and what it does, in words. */
	readonly label: string;
	readonly look: AgentStateLook;
}

/** A Workspace that stands in a working tree of the repository. */
export interface GraphPlace {
	readonly agents: readonly GraphPlaceAgent[];
	/** Whether it is the Workspace this graph belongs to. */
	readonly here: boolean;
	readonly name: string;
	readonly workspaceId: string;
}

/** The Workspaces that stand in working trees of the machine, by the tree's path however it is spelled. */
export type GraphPlaces = Pick<ReadonlyMap<string, GraphPlace>, 'get' | 'has'>;

/** The machine that has the repository, while the window has no connection to it. */
export interface GraphAwayMachine {
	/** What brings it back, in its button's words; null where nothing does, and once that is under way. */
	readonly act: { readonly label: string; readonly onPress: () => void } | null;
	readonly connecting: boolean;
	/** What the window calls it; null once it was deleted. */
	readonly name: string | null;
	/** Why it is not connected; null where there is no more to say. */
	readonly reason: string | null;
}

/** How a tab opens from the graph. */
export interface GraphTabOpening {
	/** Whether the tab takes the keys, or they stay where they are. */
	readonly focus: boolean;
	/** Whether the next one opened for a look takes its place. */
	readonly preview: boolean;
}

/** What the window gives a graph besides its repository. */
export interface GitGraphHost {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	/** Keeps the session open while Git changes something, whichever Workspace the window shows. */
	readonly gitSessions: SourceControlGitSessions;
	readonly notifications: SourceControlNotifications;
	/** Which platform's keys the graph answers to. */
	readonly platform: KeyboardShortcutPlatform;
	readonly unsavedFiles: SourceControlUnsavedFiles;
	/** Null where the machine has no worktree flows. */
	readonly worktrees: SourceControlWorktrees | null;
	copyText(text: string): Promise<boolean>;
	/** Opens a page in the browser; null where the window cannot. */
	readonly openLink: ((url: string) => void) | null;
	/** Opens changes in a tab, which reads them where the graph's reads its repository. */
	openChange(change: FileTabChangeInput, opening: GraphTabOpening): void;
	/** Opens a file as it is now in a tab. */
	openFile(file: FileResource, opening: GraphTabOpening): void;
	/** The same until some of it changed. */
	places(): GraphPlaces;
	/**
	 * Shows another repository in the graph's tab, which is that repository's from then on; where a
	 * tab shows it already, that one comes forward instead. `terminal` is the one whose files show the
	 * repository, by its Presentation, or null for the Workspace's own.
	 */
	showRepository(repository: string, terminal: string | null): void;
	/** Shows a Workspace. */
	showWorkspace(workspaceId: string): void;
	/** Calls back each time `places` may give something else. */
	subscribePlaces(listener: () => void): () => void;
}
