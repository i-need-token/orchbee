import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { ProductIconName } from '@orchbee/ui/components';
import type { ComponentType, PointerEvent, ReactElement } from 'react';

import type { explorerOverlayDecorations, FileExplorerProps } from '../file-explorer';
import type {
	SearchViewEditors,
	SearchViewFileOperations,
	SearchViewFindRequest,
	SearchViewQuestions,
	SearchViews,
	SearchViewsOptions,
} from '../file-search';
import type { FileChangeSide } from '../file-overlay';
import type { FileRecordStorage, FileResource, FileWorkspaceSession } from '../file-session';
import type { LocalHistoryCommands, TimelineFollowing } from '../file-timeline';
import type { OpenEditorsHost, OpenEditorsRequest } from '../open-editors';
import type {
	ScmBlame,
	scmOverlayChanges,
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlQuickInput,
	SourceControlTextFiles,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from '../source-control';
import type { UserSettingsControl } from '../user-settings';
import type { FileBarViewId } from './file-bar-layout';
import type { FileBarPlace, FileBarPlaces, FileBarPlacesOptions } from './FileBarPlaces';

/** One row of the toggles row's menu. */
export type FileBarRowMenuEntry =
	| {
			/** Checked while the view's toggle shows in the row. */
			readonly checked: boolean;
			/** The last toggle shown cannot be hidden. */
			readonly disabled: boolean;
			readonly id: FileBarViewId;
			readonly kind: 'toggle';
			readonly label: string;
			readonly run: () => void;
			readonly shortcut: string | undefined;
	  }
	| {
			/** Checked while the section shows in the active view. */
			readonly checked: boolean;
			/** A section that always shows. */
			readonly disabled: boolean;
			readonly id: string;
			readonly kind: 'section';
			readonly label: string;
			readonly run: () => void;
			readonly shortcut?: undefined;
	  }
	| {
			readonly disabled: boolean;
			/** What leads the row, as every command of a menu has its icon. */
			readonly icon: ProductIconName;
			readonly id: string;
			readonly kind: 'command';
			readonly label: string;
			readonly run: () => void;
			readonly shortcut: string | undefined;
	  }
	| { readonly id: string; readonly kind: 'separator' };

/** The Workbench's terminals, where the views' terminal commands act. */
export type FileBarTerminals = FileExplorerProps['terminals'];

/** The window's editors, where the Explorer's compare commands and Open With show files. */
export type FileBarFileEditors = FileExplorerProps['fileEditors'];

/**
 * What the views' file operations share with the window: the Explorer's clipboard, tabs and undo,
 * and the replace previews Search's replacements reach.
 */
export type FileBarFileOperations = FileExplorerProps['fileOperations'] & SearchViewFileOperations;

/** What floats over the column's band in the window's title bar. */
interface FileBarColumnTopRow {
	/**
	 * The place of the Sidebar's button while the list hides, after a desktop window's own buttons as
	 * far as they reach past the rail, over the band's start; null where nothing stands there.
	 */
	readonly leadingPlace: ReactElement | null;
	/** Whether the File Bar button and a desktop window's caption buttons float over the band's end. */
	readonly trailingPlaces: boolean;
}

/** What the Workbench tells the File Bar's column, which owns the views and their toggles. */
export interface FileBarColumnProps {
	readonly actionRuntime: ActionRuntime;
	/** The scope the views' Actions nest in while the column shows. */
	readonly actionScope: ActionScope;
	/** The file the overlay's active tab shows, as VS Code's active editor; null without tabs. */
	readonly activeFile: FileResource | null;
	/** What the overlay's active tab shows, whichever version of its file that is; null without one. */
	readonly activeSide: FileChangeSide | null;
	/** The view the column shows. */
	readonly activeView: FileBarViewId;
	/** The File Bar's Area menu as it opens, which a ⋯ ending the toggles row shows. */
	readonly areaMenu: () => readonly FileBarRowMenuEntry[];
	/** The latest ask of a command outside the Explorer, which takes it once; null before the first. */
	readonly explorerRequest: FileExplorerProps['request'];
	/** Where the Explorer's compare commands and Open With show files. */
	readonly fileEditors: FileBarFileEditors;
	/** What the Explorer's file operations share with the window. */
	readonly fileOperations: FileBarFileOperations;
	/** The sessions whose Git asks this window, which Source Control's operations keep. */
	readonly gitSessions: SourceControlGitSessions;
	/**
	 * Whether the keys are in the File Bar. The toggle of the current view stands raised only then, and
	 * lies flat otherwise, as the active Tab of a row the keys do not act on.
	 */
	readonly holdsKeys: boolean;
	/** Downloads to this computer, where the Explorer downloads items; null where it cannot. */
	readonly downloads: FileExplorerProps['downloads'];
	/** This computer's file manager, where the Explorer reveals items; null where it cannot. */
	readonly localFileHost: FileExplorerProps['localFileHost'];
	/** The window's commands on local history entries, which the timeline offers. */
	readonly localHistory: LocalHistoryCommands;
	/** Where the views report what VS Code would notify. */
	readonly notifications: FileExplorerProps['notifications'] & SourceControlNotifications;
	/** Selecting a view's toggle: the active view takes focus, another one shows. */
	readonly onSelectView: (view: FileBarViewId) => void;
	/** The shown Workspace's file tabs, which the Explorer's Open Editors lists; null outside one. */
	readonly openEditors: OpenEditorsHost | null;
	/** The latest ask for the Open Editors, which take it once; null before the first. */
	readonly openEditorsRequest: OpenEditorsRequest | null;
	/** Opens a page in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	/**
	 * A press on the toggles row, which a drag past the Tab Strip's threshold turns into moving the
	 * File Bar to the other side of the terminal area; null while the File Bar cannot move that way.
	 */
	readonly onRowPointerDown: ((event: PointerEvent<HTMLElement>) => void) | null;
	/** Shows the Search view searching the folders given as files to include: Find in Folder. */
	readonly findInFolders: FileExplorerProps['findInFolders'];
	/** Opens a file in the shown Workspace's overlay, where the views open their files. */
	readonly openFile: FileExplorerProps['openFile'];
	/** What the views show of the active Workspace's files; null while there are none to show. */
	readonly place: FileBarPlace | null;
	/** Which platform's keys the views answer to, as VS Code's lists do on it. */
	readonly platform: KeyboardShortcutPlatform;
	/** The window's modal dialog, where the views ask what VS Code asks in one. */
	readonly questions: SearchViewQuestions & SourceControlQuestions;
	/** Opens search editors from the Search view. */
	readonly searchEditors: SearchViewEditors;
	/**
	 * The latest ask of a command outside the Search view, such as Find in Files, which the view takes
	 * once; null before the first.
	 */
	readonly searchFind: SearchViewFindRequest | null;
	/** The window's Search view, which keeps what it shows while the column is gone. */
	readonly searchViews: SearchViews;
	/** The window's quick input, where the views ask what VS Code asks there. */
	readonly quickInput: SourceControlQuickInput;
	/** Runs an Action chosen from a view's context menu and says its refusal or failure. */
	readonly reportActionOutcome: FileExplorerProps['reportActionOutcome'];
	/** Gives the keys back to the current terminal, or to what covers it, as Escape in the views does. */
	readonly returnToTerminal: FileExplorerProps['returnToTerminal'];
	/** Shows the Explorer with a file selected: Reveal in Explorer View. */
	readonly revealInExplorer: (resource: FileResource) => void;
	/**
	 * The toggles row's menu as it opens, after a checkbox for each of the active view's `sections`: VS
	 * Code's activity bar menu with File Bar wording, a checkbox for each view's toggle, then moving
	 * and hiding the File Bar.
	 */
	readonly rowMenu: (sections: readonly FileBarRowMenuEntry[]) => readonly FileBarRowMenuEntry[];
	/** The user's settings, which the Explorer reads and answers into; without them it keeps defaults. */
	readonly settings: UserSettingsControl | undefined;
	/** The keys that run an Action now, which the views' context menus show beside their commands. */
	readonly shortcutLabelForAction: FileExplorerProps['shortcutLabelForAction'];
	/** Device-local storage for what the views remember between runs; without it they remember nothing. */
	readonly storage: FileRecordStorage | undefined;
	/**
	 * What the active view stands on: the File Bar's own sheet, set into the window's ground below the
	 * toggles row as an Area's is, while it docks in the layout; and the ground's tint it brings with it
	 * where it opens over the layout or fills the window, which is a raised surface already.
	 */
	readonly surface: 'ground' | 'sheet';
	/** Where the views' terminal commands open Tabs and type paths. */
	readonly terminals: FileBarTerminals;
	/** The overlay's text editors, where Source Control's Add to .gitignore writes. */
	readonly textFiles: SourceControlTextFiles;
	/** What the overlay's active tab is of, whose timeline the Explorer's timeline shows. */
	readonly timelineFollowing: TimelineFollowing;
	/** The view toggles the row shows, in its order. */
	readonly toggles: readonly FileBarViewId[];
	/**
	 * The column's own band in the window's title bar, which it has while it stands at the window's top,
	 * docked or filling the window; null wherever it starts below the title bar.
	 */
	readonly topRow: FileBarColumnTopRow | null;
	/** The files whose text is not on disk, which Source Control asks about before it stashes or commits. */
	readonly unsavedFiles: SourceControlUnsavedFiles;
	/** Each increase moves focus into the active view; zero asks for nothing. */
	readonly viewFocusRequest: number;
	/** Orchbee's worktree flows, which Source Control's Worktrees commands run. */
	readonly worktrees: SourceControlWorktrees | null;
}

/** What the Workbench tells Source Control's part of the window once the File Bar's chunk loaded. */
export interface FileBarGitSessionProps {
	/** The sessions whose Git asks this window: the held one, and those operations keep. */
	readonly gitSessions: SourceControlGitSessions;
	/** Where Source Control tells what VS Code's Git tells on its own. */
	readonly notifications: SourceControlNotifications;
	/** Opens a page in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** The window's quick input, where Git's questions show. */
	readonly quickInput: SourceControlQuickInput;
	/** The active Workspace's file session the File Bar holds; null while it holds none. */
	readonly session: FileWorkspaceSession | null;
	/** The user's settings, which the notices read and answer into; without them they keep defaults. */
	readonly settings: UserSettingsControl | undefined;
	/** Where an answer that ends a warning is kept; absent, only the run remembers it. */
	readonly storage: FileRecordStorage | undefined;
	/** The folders where the terminals of the session's Workspace stand on the session's machine. */
	readonly terminalFolders: (session: FileWorkspaceSession) => Promise<readonly string[]>;
	/** The overlay's text editors, where a warning adds to `.gitignore`. */
	readonly textFiles: SourceControlTextFiles;
}

/** What the File Bar's chunk gives the Workbench, which places it and decides when it shows. */
export interface FileBarModule {
	/** What Git's blame says of an editor's current line, which the overlay's info row starts with. */
	readonly Blame: typeof ScmBlame;
	/** What the views show and showed last, which the Workbench keeps for as long as the window. */
	readonly createPlaces: (options: FileBarPlacesOptions) => FileBarPlaces;
	/** A window's Search view, which the Workbench has follow the session the File Bar holds. */
	readonly createSearchViews: (options: Omit<SearchViewsOptions, 'changedFiles'>) => SearchViews;
	/** The column's content inside the Workbench's File Bar landmark, from its 36px row down. */
	readonly FileBarColumn: ComponentType<FileBarColumnProps>;
	/**
	 * Source Control's part of the window for the session the File Bar holds, shown or hidden, which
	 * the Workbench keeps while the chunk is loaded; it renders nothing.
	 */
	readonly FileBarGitSession: ComponentType<FileBarGitSessionProps>;
	/**
	 * Source Control's changes in a session, titled and ordered for `intl`'s locale, which the
	 * overlay's multi-diff and file tabs follow and change.
	 */
	readonly overlayChanges: typeof scmOverlayChanges;
	/** Git's decorations of a session's files, said in `intl`'s locale, which the overlay's tabs show. */
	readonly overlayGitDecorations: typeof explorerOverlayDecorations;
}
