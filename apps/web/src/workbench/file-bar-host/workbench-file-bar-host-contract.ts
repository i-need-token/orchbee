import type { ActionRuntime, ActionScope } from '@orchbee/actions';

import type { FileBarFileEditors, FileBarFileOperations, FileBarTerminals } from '../../file-bar';
import type { FileHover, FileHoverCard } from '../../file-hover';
import type {
	FileOverlayBreadcrumbs,
	FileOverlayEditorHost,
	FileOverlayListFolderImages,
	FileOverlayRenderBlame,
	FileOverlayRenderGitGraph,
	FileOverlayReplacePreviews,
	FileSaveQuestionProps,
	FileTabContents,
} from '../../file-overlay';
import type { SearchViewEditors, SearchViews } from '../../file-search';
import type {
	DesktopFileDownloads,
	DesktopFileHostPort,
	DesktopLocalFileHost,
	FileRecordStorage,
	FileSessionPort,
	FileWorkspaceSession,
} from '../../file-session';
import type { LocalHistoryCommands, TimelineFollowing } from '../../file-timeline';
import type { OpenEditorsHost } from '../../open-editors';
import type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlTextFiles,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from '../../source-control';
import type { UserSettingsControl } from '../../user-settings';
import type { WorkbenchLayoutStorage } from '../../workbench-layout-storage';
import type { WorkbenchNotificationCards } from '../components/workbench-notification-cards/WorkbenchNotificationCards';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import type { WorkbenchQuestionDialog } from '../components/workbench-question-dialog/WorkbenchQuestionDialog';
import type { WorkbenchQuickInputSurface } from '../components/workbench-search-surface/components/workbench-quick-input-surface/WorkbenchQuickInputSurface';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import type { WorkbenchFileBarMachineDeleted } from '../components/workbench-file-bar-machine-deleted/WorkbenchFileBarMachineDeleted';
import type { WorkspaceFileBarMenu } from '../components/workbench-sidebar/types/workbench-sidebar-types';
import type { ReadFileContentIcon } from '../contexts/file-content-icon-context';
import type { WorkbenchView } from '../hooks/useWorkbench';
import type { WorkbenchConfiguredCommandKeys } from '../model/workbench-configured-command-keys';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWorkspaceAgentOverviewView } from '../types/workbench-agent-overview';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchMachineMenu } from '../types/workbench-machine-menu';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import type { WorkbenchOwnViewTabs } from '../types/workbench-own-view-tabs';
import type { WorkbenchSearchGoToLine } from '../types/workbench-search';
import type { WorkbenchSearchProvider } from '../types/workbench-search-provider';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type { WorkbenchPanelTerminalFileLinks } from '../types/workbench-terminal-surface';
import type {
	WorkbenchScopedShortcutBinding,
	WorkbenchShortcutBindings,
} from '../utils/workbench-shortcuts';
import type { WorkbenchFileBarLayoutPlace, WorkbenchFileBarView } from './useWorkbenchFileBar';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { WorkbenchScopedShortcutEntry } from './workbench-scoped-shortcuts';
import type { OpenFilePage } from '../web-pages/FloatingPageOpener';
import type { WorkbenchTerminalPathDrops } from './WorkbenchTerminalPathDrops';
import type { WorkbenchTerminalSelections } from './WorkbenchTerminalSelections';

/** What the File Bar host takes from the Workbench on each render. */
export interface WorkbenchFileBarHostOptions {
	readonly actionRuntime: ActionRuntime;
	/** Whether the authority serves the Area commands, so that files show as contents of Panels. */
	readonly areaCommands: boolean;
	/** Moves a content to another place, where the authority serves the Area commands. */
	readonly changeAreas: WorkbenchAuthority['changeAreas'];
	/** Opens a file content in a Panel, where the authority serves the Area commands. */
	readonly openFileContent: WorkbenchAuthority['openFileContent'];
	/** Shows a file as a web page; null where the window opens no files as pages. */
	readonly openFilePage: OpenFilePage | null;
	/**
	 * Closes a Panel's content as this window's own Close does, where a file content goes with the
	 * tab this window let go of.
	 */
	readonly closeContent: WorkbenchAuthority['close'];
	/** Changes a file content to show the file its tab moved to, where the authority serves Areas. */
	readonly updateFileContent: WorkbenchAuthority['updateFileContent'];
	/** The keys configured commands hold, which run those commands in place of the editor's. */
	readonly configuredCommandKeys: WorkbenchConfiguredCommandKeys;
	/** What only Desktop does for the File Bar; absent outside Desktop. */
	readonly desktopFileHost: DesktopFileHostPort | undefined;
	/** Where the File Bar's file sessions come from; without it the File Bar opens none. */
	readonly fileSessionPort: FileSessionPort | undefined;
	/** The scope of the Actions that the host's own surfaces, such as Settings, run too. */
	readonly hostActionScope: ActionScope;
	readonly layoutStorage: WorkbenchLayoutStorage | undefined;
	readonly layoutPlace: WorkbenchFileBarLayoutPlace;
	/** Each level's Change machine list; absent where the Session changes no machine. */
	readonly machineMenu: WorkbenchMachineMenu | undefined;
	/** How a question about leaving names the web pages that ask before they are left. */
	readonly nameWebPages: (contentIds: readonly string[]) => string;
	/** Opens an external link in the person's browser; absent where no external browser port is wired. */
	readonly openExternal: ((target: string) => void) | undefined;
	/** The machines that hold files besides this computer; absent where the Session runs on none. */
	readonly otherMachines: WorkbenchOtherMachines | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** The File Bar family's keys now; without them, their platform defaults. */
	readonly scopedShortcutBindings: readonly WorkbenchScopedShortcutBinding[] | undefined;
	readonly shortcutBindings: WorkbenchShortcutBindings;
	/** The shortcut a menu shows for an Action, as VS Code's menus show keybindings. */
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	/** Whether the Tab list shows over the content, which the File Bar over the content gives way to. */
	readonly tabListShown: boolean;
	/** Where the terminal a Panel shows stands, which its relative file links start from. */
	readonly terminalDirectory: WorkbenchAuthority['terminalDirectory'];
	/** The user's settings, which the File Bar's views read and answer into. */
	readonly userSettings: UserSettingsControl | undefined;
	readonly view: Pick<
		WorkbenchView,
		| 'actionScope'
		| 'activateWorkspace'
		| 'activeWorkspaceElsewhere'
		| 'activeWorkspaceMachineDeleted'
		| 'afterMenu'
		| 'closeSurfacesOverContent'
		| 'coverTerminal'
		| 'floatingFrame'
		| 'floatingWindows'
		| 'keyboardScopeRegistry'
		| 'mobileLayout'
		| 'openTerminalTab'
		| 'projectWorkspaceState'
		| 'reportActionOutcome'
		| 'returnToTerminal'
		| 'searchFilesFromGoToFile'
		| 'shortcutScopeReference'
		| 'sidebarPresentation'
		| 'supplyFocusRegion'
		| 'terminalContext'
		| 'worktreeCommands'
	>;
}

/** What the Workbench shows of the File Bar and passes to its terminals, sidebar and overlay. */
export interface WorkbenchFileBarHostView {
	/** What the overlay's breadcrumbs need. */
	readonly breadcrumbs: FileOverlayBreadcrumbs;
	readonly codeEditor: FileOverlayEditorHost;
	readonly fileBar: WorkbenchFileBarView;
	/** Where the Explorer's compare commands and Open With show files. */
	readonly fileEditors: FileBarFileEditors;
	/** What the window's card over a link to a file shows. */
	readonly fileHover: FileHover;
	/** The card that looks into the file of a link in a terminal or a conversation. */
	readonly FileHoverCard: typeof FileHoverCard;
	/** What the views' file operations share with the window: clipboard, tabs, undo and previews. */
	readonly fileOperations: FileBarFileOperations;
	readonly fileOverlay: WorkbenchFileOverlayView;
	/** The content behind the shown overlay's tabs; null while no view shows it. */
	readonly fileTabContents: FileTabContents | null;
	/** The sessions whose Git asks this window, which Git operations keep while they run. */
	readonly gitSessions: SourceControlGitSessions;
	/** Asks about the Workspaces' running file operations and unsaved files before they close. */
	readonly leaveWorkspaces: WorkbenchLeaveWorkspaces;
	/** Reads the images that the overlay's image preview steps through. */
	readonly listFolderImages: FileOverlayListFolderImages;
	/**
	 * Downloads to this computer, for the active Workspace's files on another machine; null where they
	 * are on this computer, or no Desktop reaches it.
	 */
	readonly downloads: DesktopFileDownloads | null;
	/**
	 * This computer's file manager, which reveals the active Workspace's files on this computer; null
	 * where they are on another machine, or no Desktop reaches it.
	 */
	readonly localFileHost: DesktopLocalFileHost | null;
	/** The window's commands on local history entries. */
	readonly localHistory: LocalHistoryCommands;
	/** What the File Bar shows in place of its views while the active Workspace's machine was deleted. */
	readonly MachineDeleted: typeof WorkbenchFileBarMachineDeleted;
	/** The cards above the floating status notice. */
	readonly NotificationCards: typeof WorkbenchNotificationCards;
	readonly notifications: WorkbenchNotificationQueue;
	/** The shown Workspace's file tabs, which the Explorer's Open Editors lists; null outside one. */
	readonly openEditors: OpenEditorsHost | null;
	/**
	 * Opens the graph of the repository whose files the File Bar shows as a new Tab at the end of an
	 * Area's row, as that row's New Tab menu asks; absent outside a Workspace and where the Session's
	 * Server draws no graphs.
	 */
	readonly openGitGraphIn: ((area: string) => void) | undefined;
	/** The Tabs of the views this window alone holds in the shown Workspace; null outside one. */
	readonly ownViewTabs: WorkbenchOwnViewTabs | null;
	/** Terminal file links, which open in the overlay; absent without file sessions. */
	readonly terminalFileLinks: WorkbenchPanelTerminalFileLinks | undefined;
	/** The modal dialog of the window's questions, such as Search's before Replace All and Undo. */
	readonly QuestionDialog: typeof WorkbenchQuestionDialog;
	readonly questions: WorkbenchQuestions;
	readonly quickInput: WorkbenchQuickInputSessions;
	/** The icon of a file content, which only the File Bar's editors can read. */
	readonly readFileContentIcon: ReadFileContentIcon;
	readonly QuickInputSurface: typeof WorkbenchQuickInputSurface;
	/** Where the File Bar's views keep what they remember of a Workspace; absent while nothing is kept. */
	readonly recordStorage: FileRecordStorage | undefined;
	/** Git's blame, which the overlay's info row starts with; null while the File Bar holds no session. */
	readonly renderBlame: FileOverlayRenderBlame | null;
	/** A tab's Git graph; null until the File Bar's chunk, which reads Git for it, has loaded. */
	readonly renderGitGraph: FileOverlayRenderGitGraph | null;
	/** A Workspace's replace previews, which follow its Search view's replacements. */
	readonly replacePreviews: (workspaceId: string) => FileOverlayReplacePreviews;
	/**
	 * What the save question asked before a quit or a Workspace's close shows, through the overlay's
	 * `SaveQuestion`.
	 */
	readonly saveQuestion: FileSaveQuestionProps;
	/** Opens search editors from the Search view. */
	readonly searchEditors: SearchViewEditors;
	/** Takes which Agents work in the Workspaces, which Git graphs show on the branches there. */
	readonly setGitGraphAgents: (agents: readonly WorkbenchWorkspaceAgentOverviewView[]) => void;
	/** Search's Files for the shown Workspace; null without one. */
	readonly searchFiles: WorkbenchSearchProvider | null;
	/** Go to Line of the shown overlay's text editor, which Search's leading `:` hands its text to. */
	readonly searchGoToLine: WorkbenchSearchGoToLine;
	/** The window's Search view; null until the File Bar's chunk loads. */
	readonly searchViews: SearchViews | null;
	/** The cards, with what the buttons of Source Control's show. */
	readonly sourceControlNotifications: SourceControlNotifications;
	/** The folders where the terminals of a session's Workspace stand on the session's machine. */
	readonly terminalFolders: (session: FileWorkspaceSession) => Promise<readonly string[]>;
	/** Drops of the File Bar's files on terminals. */
	readonly terminalPathDrops: WorkbenchTerminalPathDrops;
	/** The terminals' selected text, which Find in Files searches for from a focused one. */
	readonly terminalSelections: WorkbenchTerminalSelections;
	/** The Explorer's terminal commands. */
	readonly terminals: FileBarTerminals;
	/** The overlay's text editors, where Source Control's Add to .gitignore writes. */
	readonly textFiles: SourceControlTextFiles;
	/** What the shown overlay's active tab is of, whose timeline the Explorer's timeline shows. */
	readonly timelineFollowing: TimelineFollowing;
	/** The files whose text is not on disk, which Source Control asks about. */
	readonly unsavedFiles: SourceControlUnsavedFiles;
	/** The sidebar's Workspace menu items that show the File Bar's views. */
	readonly workspaceMenu: WorkspaceFileBarMenu;
	/** Orchbee's worktree flows, which Source Control runs; null where the authority has none. */
	readonly worktrees: SourceControlWorktrees | null;
}

/**
 * The Workbench's File Bar: its Hooks, Actions, shortcut rows, overlay tab model, quick input and
 * notification cards. `loadWorkbenchFileBarHost()` loads it as a chunk of its own, and a window
 * that does not offer the File Bar has none.
 */
export interface WorkbenchFileBarHost {
	/** The File Bar family's shortcuts at their platform defaults. */
	readonly defaultScopedShortcutBindings: (
		platform: WorkbenchShortcutPlatform,
	) => readonly WorkbenchScopedShortcutBinding[];
	/** The File Bar family's shortcuts, in declaration order, which Settings lists. */
	readonly scopedShortcuts: readonly WorkbenchScopedShortcutEntry[];
	/** The Hook that shows the File Bar; a Workbench calls it on every render, or never. */
	readonly useView: (options: WorkbenchFileBarHostOptions) => WorkbenchFileBarHostView;
}
