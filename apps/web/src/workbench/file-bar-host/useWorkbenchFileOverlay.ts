import {
	createTypedActionRuntime,
	type ActionExecution,
	type ActionInvocationSource,
	type ActionMessageDescriptor,
	type ActionRuntime,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	fileOverlayMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';
import * as React from 'react';

import type { CodeEditorSearchSeed } from '../../code-editor';
import {
	dispatchFileOverlayEvent,
	encodeFileContentEditor,
	FILE_OVERLAY_ACTION_IDS,
	FileOverlayRegistry,
	fileContentTab,
	fileTabFile,
	fileTabId,
	fileTabSide,
	loadFileOverlay,
	readFileOverlayDiffView,
	unsavedListedTabs,
	writeFileOverlayDiffView,
	type ClosedFileTab,
	type FileChangeSide,
	type FileOverlayChanges,
	type FileOverlayCommandSource,
	type FileOverlayCommands,
	type FileOverlayDiffView,
	type FileOverlayEvent,
	type FileOverlayFrameDrop,
	type FileOverlayHandle,
	type FileOverlayMenuEntry,
	type FileOverlayModule,
	type FileOverlayOpenFile,
	type FileOverlayShortcutLabels,
	type FileOverlayPanelView,
	type FileOverlayStore,
	type FileOverlayTitleActions,
	type FileTab,
	type FileTabCommitMessageInput,
	type FileTabContentPort,
	type FileTabGitGraphInput,
	type FileTabGitOutputInput,
	type FileTabSearchEditorInput,
	type FileTabSearchFileInput,
	type FileTabSelection,
} from '../../file-overlay';
import type {
	DesktopLocalFileHost,
	FileRecordStorage,
	FileResource,
	FileSessionRegistry,
} from '../../file-session';
import type { FloatingFrameStorage } from '../../floating-frame';
import {
	findWorkbenchWorkspace,
	listWorkspaceDockedContexts,
	type WorkbenchWorkspace,
} from '../../project-workspace';
import {
	registerWorkbenchFileOverlayActions,
	type FileTabPickOptions,
	type FileTabPicker,
} from './registerWorkbenchFileOverlayActions';
import { pickFileTab } from './pickFileTab';
import { registerWorkbenchFileHistoryActions } from './registerWorkbenchFileHistoryActions';
import { registerWorkbenchFileTabCloseActions } from './registerWorkbenchFileTabCloseActions';
import { registerWorkbenchFileTabRowActions } from './registerWorkbenchFileTabRowActions';
import { useWorkbenchFileHistoryButtons } from './useWorkbenchFileHistoryButtons';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import { readDockedOwnViewInFront } from '../model/readDockedOwnViewInFront';
import { readFloatingRow } from '../model/readFloatingRow';
import { orderOwnViewRow } from '../model/workbench-own-view-row';
import { resolveWorkbenchRowInFront } from '../model/resolveWorkbenchRowInFront';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchFloatingFrame } from '../types/workbench-floating-frame';
import type { WorkbenchFocusRouting } from '../types/workbench-focus-routing';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import { useWorkbenchFileContents } from './useWorkbenchFileContents';
import { useWorkbenchFileOverlayMigration } from './useWorkbenchFileOverlayMigration';
import { useWorkbenchDockedOwnViews } from './useWorkbenchDockedOwnViews';
import { useWorkbenchFloatingOwnViews } from './useWorkbenchFloatingOwnViews';
import {
	buildFileOverlayTitleActions,
	buildFileTabMenuEntries,
	buildFileTabRowMenuEntries,
} from './file-overlay-menus';
import {
	buildOwnViewRowMenu,
	buildOwnViewTabRows,
	buildPanelFileTabRows,
	buildPanelTitleRows,
} from './file-tab-menu-rows';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import type { WorkbenchPanelFile, WorkbenchPanelFileFolder } from '../types/workbench-panel-file';
import { resolveWorkbenchFocusRegionFromTarget } from '../utils/workbench-focus-dom';
import type { WorkbenchScopedShortcutBinding } from '../utils/workbench-shortcuts';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import { useWorkbenchFileOverlayDrop } from './useWorkbenchFileOverlayDrop';
import { useWorkbenchFileOverlayReturnFocus } from './useWorkbenchFileOverlayReturnFocus';
import { createFileTabTargets } from './file-overlay-tab-targets';
import type { WorkbenchPanelFiles } from './WorkbenchPanelFiles';
import { workbenchQuickNavigateKeys } from './workbenchQuickNavigateKeys';

type FileOverlayLoad =
	| { readonly kind: 'failed' }
	| { readonly kind: 'idle' }
	| { readonly kind: 'ready'; readonly module: FileOverlayModule };

const IDLE_LOAD: FileOverlayLoad = { kind: 'idle' };

interface UseWorkbenchFileOverlayOptions {
	readonly actionRuntime: ActionRuntime;
	/**
	 * Whether the Workspaces' files show as contents of their Panels, as an authority that serves the
	 * Area commands lays them out: the overlay then draws no frame of its own, only each such Panel's
	 * view, the views this window alone holds, in the Workspace's floating window, and the save
	 * question.
	 */
	readonly areas: boolean;
	/** The Workbench's own scope, where the overlay's Actions resolve. */
	readonly actionScope: ActionScope;
	/** Source Control's changes in the active Workspace; null until the File Bar serves them. */
	readonly changes: () => FileOverlayChanges | null;
	/** Runs what a menu's row asks for once the menu has given the keys back. */
	readonly afterMenu: WorkbenchFocusRouting['afterMenu'];
	/** Marks the terminal covered while the shown overlay is open over it. */
	readonly coverTerminal: WorkbenchFocusRouting['coverTerminal'];
	/** Whether the File Bar shows over the terminal area, where it hides picture-in-picture. */
	readonly fileBarOverContent: boolean;
	/** Whether the File Bar shows, docked or over the content, from which a file is likely to open. */
	readonly fileBarShown: boolean;
	/**
	 * Called as a file opens: the File Bar open over the terminal area closes and answers whether it
	 * held the keys, which the file's tab then takes.
	 */
	readonly fileOpened: () => boolean;
	/** The shown Workspace's floating window; null outside a Workspace and where there are no Areas. */
	readonly floatingFrame: WorkbenchFloatingFrame | null;
	/** The floating windows, which show the views this window alone holds where there are Areas. */
	readonly floatingWindows: WorkbenchFloatingWindows;
	/** Gives keyboard focus back to the current terminal. */
	readonly focusTerminal: () => void;
	/** Brings the window to the front. */
	readonly focusWindow: () => void;
	/** The machine that holds a Workspace's files, by its id, or that runs a terminal, by its Presentation. */
	readonly machineOf: (id: string) => string;
	/** Opens a file content in a Panel, where the authority serves the Area commands. */
	readonly openFileContent: WorkbenchAuthority['openFileContent'];
	/**
	 * Closes a Panel's content as this window's own Close does, where a file content goes with the
	 * tab this window let go of.
	 */
	readonly closeContent: WorkbenchAuthority['close'];
	/** Changes a file content to show the file its tab moved to, where the authority serves Areas. */
	readonly updateFileContent: WorkbenchAuthority['updateFileContent'];
	/**
	 * Moves a Workspace's tabs to the files another Client moved their contents to, each with its
	 * unsaved text, as a move from within Orchbee moves them.
	 */
	readonly retargetTabs: Parameters<typeof useWorkbenchFileContents>[0]['retargetTabs'];
	/** This computer's file manager, which shows a tab's file; null where the files are not on it. */
	readonly localFileHost: DesktopLocalFileHost | null;
	/** Whether a tab shows the files of a terminal that runs on another computer than this one. */
	readonly elsewhere: (tab: FileTab) => boolean;
	/** Where a failed load of the overlay's chunk is reported. */
	readonly notifications: Pick<WorkbenchNotificationQueue, 'notify'>;
	/** The quick input, where the tab picker lists the tabs. */
	readonly quickInputSessions: Pick<WorkbenchQuickInputSessions, 'navigate' | 'pick'>;
	/** Where each Workspace's tabs persist, read as its overlay starts. */
	readonly recordStorage: FileRecordStorage | undefined;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench root, which places the overlay. */
	readonly rootReference: React.RefObject<HTMLElement | null>;
	/** The File Bar family's keys now, whose modifier keys the tab picker's quick navigate waits on. */
	readonly scopedShortcutBindings: readonly WorkbenchScopedShortcutBinding[];
	/** The Client's file sessions; null without a file backend. */
	readonly sessions: FileSessionRegistry | null;
	/** The keys that run an Action now, for the overlay's tooltips. */
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	/** The platform whose pointer and key conventions the overlay follows. */
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	/** Where how diffs show persists, read once as the Workbench starts. */
	readonly storage: FloatingFrameStorage | undefined;
	/** Adds the shown overlay to the region cycle. */
	readonly supplyFocusRegion: WorkbenchFocusRouting['supplyRegion'];
	/**
	 * The content behind the tabs, which saves and reverts them for the save question; absent while no
	 * view shows their content, so no tab can have unsaved edits.
	 */
	readonly tabContent?: FileTabContentPort | undefined;
	/**
	 * The machine a Workspace's tabs of a terminal's files, by its Presentation, or of its own for
	 * none, name where that is not the Workspace's: a tab is its machine and its file.
	 */
	readonly tabMachine: (
		workspaceId: string,
		terminal: string | null | undefined,
	) => string | undefined;
	/**
	 * Whether docked Areas draw their rows of Tabs, which then hold a new file made from their menu:
	 * not in the narrow layout, whose bar lists an Area's Tabs alone.
	 */
	readonly tabRows: boolean;
	/** The window's Workspaces and their terminals, whose Panels show file contents where they are laid out in Areas. */
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
	/** The window's Workspaces, whose overlays live while they exist. */
	readonly workspaces: readonly WorkbenchWorkspace[];
}

/** The shown Workspace's overlay, once its chunk has loaded. */
interface WorkbenchFileOverlayHost {
	readonly changeDiffView: (change: Partial<FileOverlayDiffView>) => void;
	readonly commands: FileOverlayCommands;
	readonly content: FileOverlayModule['FileOverlayHost'];
	readonly diffView: FileOverlayDiffView;
	readonly dispatch: (event: FileOverlayEvent) => void;
	readonly focusTerminal: () => void;
	readonly frameDrop: FileOverlayFrameDrop | null;
	/** The views of the Panels that show a file content; absent where Workspaces have no Areas. */
	readonly panelViews: readonly FileOverlayPanelView[] | undefined;
	readonly platform: WorkbenchShortcutPlatform;
	/** Receives how the Workbench gives the overlay the keys. */
	readonly reference: React.RefCallback<FileOverlayHandle>;
	readonly returnFocus: () => void;
	readonly shortcutLabels: FileOverlayShortcutLabels;
	readonly store: FileOverlayStore;
	readonly workspaceId: string;
}

/** A Tab in preview; `ids` holds it alone. */
interface WorkbenchFilePreviewTab {
	readonly ids: ReadonlySet<string>;
	/** Keeps it, as VS Code's Keep Open does, which a double-click on it asks for too. */
	readonly keep: (source: 'context-menu' | 'pointer') => void;
}

/** A Workspace's overlay tabs, whatever Workspace shows. */
export interface WorkbenchWorkspaceTabs {
	/** Applies an event to the Workspace's overlay and runs the effects it returns. */
	readonly dispatch: (event: FileOverlayEvent) => void;
	readonly store: FileOverlayStore;
}

/** Where an editor opens: whose files it reads, and the row of Tabs whose menu asked for it. */
interface WorkbenchEditorPlace extends Pick<FileTab, 'machine' | 'terminal'> {
	/** The Area of Tabs the asking row is of, as the Workbench names it; absent for any other ask. */
	readonly area?: string | undefined;
}

export interface WorkbenchFileOverlayView {
	/** The file the shown overlay's active tab shows, as VS Code's active editor; null without tabs. */
	readonly activeFile: FileResource | null;
	/** What the shown overlay's active tab shows, whichever version of its file that is; null without one. */
	readonly activeSide: FileChangeSide | null;
	/**
	 * Has a tab that shows a repository's graph show another repository of its machine, in its place
	 * and state, read through `terminal` where one is named, and with the keys in it in the shown
	 * Workspace. Where a tab shows that graph already, that one comes forward instead.
	 */
	readonly changeGitGraph: (
		workspaceId: string,
		tabId: string,
		input: FileTabGitGraphInput,
		terminal?: string,
	) => void;
	/**
	 * Closes what the frame over the layout holds: every tab of the overlay, or the floating window's
	 * Tabs with the views this window alone holds in it.
	 */
	readonly closeFrame: () => void;
	/** Drops the overlay a Workspace that is gone left in memory, with the tabs of it. */
	readonly dropWorkspace: FileOverlayRegistry['drop'];
	/**
	 * Gives the last of the open overlay's breadcrumbs the keys, and opens its folder for `select`, once
	 * they show; nothing happens while they do not.
	 */
	readonly focusBreadcrumbs: (select: boolean) => void;
	/**
	 * Gives the keys to what shows in front, the open overlay's active tab or else the terminal, as VS
	 * Code gives them to its editor area.
	 */
	readonly focusFront: () => void;
	/** Gives the overlay's own row of tabs the keys; nothing happens while it shows no tabs. */
	readonly focusRow: () => void;
	/**
	 * The frame over the shown Workspace's layout: the overlay's own, or the floating window where
	 * Workspaces are laid out in Areas; null outside a Workspace.
	 */
	readonly frame: WorkbenchFloatingFrame | null;
	/** What the shown Workspace's overlay does with files dropped on it; null outside a Workspace. */
	readonly frameDrop: FileOverlayFrameDrop | null;
	/**
	 * The search seed while the shown overlay's text editor has the keys, or had them before Action
	 * search or a menu took them; null otherwise.
	 */
	readonly heldSearchSeed: () => CodeEditorSearchSeed | null;
	/**
	 * Present while the shown Workspace's overlay is not closed, or a Panel shows a file, and its chunk
	 * has loaded.
	 */
	readonly host: WorkbenchFileOverlayHost | null;
	/**
	 * Opens a commit's message, a repository's graph, what Git ran and wrote, or a search editor in a
	 * Workspace's overlay, pinned unless a preview is asked for, which leaves an open tab as it is, and
	 * with the keys in the shown one, as VS Code shows the message Git asks for. A file or a graph opens
	 * where `place` names, on the Workspace's machine and through its own files without one. Where files
	 * show in Panels, one that a row's menu asked for stands as a new Tab at the end of that row.
	 */
	readonly openEditor: (
		workspaceId: string,
		input:
			| FileTabCommitMessageInput
			| FileTabGitGraphInput
			| FileTabGitOutputInput
			| FileTabSearchEditorInput
			| FileTabSearchFileInput,
		preview?: boolean,
		place?: WorkbenchEditorPlace,
	) => void;
	/** Starts a new file in the shown Workspace's floating window. */
	readonly newUntitledFile: (source: FileOverlayCommandSource) => void;
	/**
	 * Starts a new file at the end of a docked Area's row of Tabs in the shown Workspace, as a view this
	 * window alone holds there until it is saved; in the floating window where no such row is drawn.
	 */
	readonly newUntitledFileIn: (area: string, source: FileOverlayCommandSource) => void;
	/** Opens a file in the shown Workspace's overlay, for the File Bar's views and terminal links. */
	readonly openFile: FileOverlayOpenFile;
	/** The menu of the blank space of the floating window's row while it holds only own views. */
	readonly ownViewRowMenu: () => readonly WorkbenchActionMenuCommand[];
	/** The rows the menu of a Tab adds for a view this window alone holds in the shown Workspace. */
	readonly ownViewRows: (tabId: string) => readonly WorkbenchActionMenuCommand[];
	/** The rows the menu of a Tab of the shown Workspace adds for the file its one Panel shows. */
	readonly panelTabRows: (
		content: Pick<WorkbenchPanelFile['content'], 'editor' | 'machine'>,
	) => readonly WorkbenchActionMenuCommand[];
	/**
	 * The rows a Panel's title bar adds to its menus for the file content the Panel shows, whose
	 * relative path starts from `folder`, as the title does.
	 */
	readonly panelTitleRows: (
		content: Pick<WorkbenchPanelFile['content'], 'editor' | 'machine'>,
		folder: WorkbenchPanelFileFolder | null,
	) => readonly WorkbenchActionMenuCommand[];
	/** The Panels that show file contents, as they tell of themselves, with where their views rest. */
	readonly panelFiles: WorkbenchPanelFiles;
	/** A Workspace's overlay once anything asked for it, even of one that is gone; null without one. */
	readonly peekWorkspace: FileOverlayRegistry['peek'];
	/**
	 * The Tab of the shown Workspace whose file the next one opened for a look replaces, where files
	 * show in Panels; null without one.
	 */
	readonly previewTab: WorkbenchFilePreviewTab | null;
	/**
	 * VS Code's save question, which a quit and a Workspace's close ask; null until the overlay's chunk
	 * has loaded.
	 */
	readonly SaveQuestion: FileOverlayModule['FileSaveQuestion'] | null;
	/**
	 * What Find in Files seeds its search from in the shown overlay's text editor, as VS Code's seeds
	 * from its active editor; null while the overlay is closed or shows no text editor.
	 */
	readonly searchSeed: () => CodeEditorSearchSeed | null;
	/** Hears each change to any Workspace's tabs. */
	readonly subscribeTabs: FileOverlayRegistry['subscribeTabs'];
	/**
	 * What the overlay's menus resolve and run Actions through, so an Action they offer that another
	 * hook registers, as the save conflict's, registers through it.
	 */
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/**
	 * Called as a File Bar control in the 36px row acts: the frame over the layout leaves the full tier
	 * for the tier it had before, so the File Bar it acts on shows.
	 */
	readonly uncoverFileBar: () => void;
	/** Every Workspace's tabs with unsaved edits, whatever Workspace shows. */
	readonly unsavedTabs: FileOverlayRegistry['unsavedTabs'];
	/**
	 * A Workspace's tabs, which follow the files the Explorer moves and deletes even once another
	 * Workspace shows.
	 */
	readonly workspaceTabs: (workspaceId: string) => WorkbenchWorkspaceTabs;
}

/** Without a view of the tabs' content no tab gains unsaved edits, so no save is ever asked of it. */
const NO_TAB_CONTENT: FileTabContentPort = {
	revert: () => undefined,
	save: (tabs) => Promise.resolve(tabs.map((tab) => tab.id)),
};

const subscribeToNothing = (): (() => void) => () => undefined;
const NO_TITLE_ACTIONS: FileOverlayTitleActions = { buttons: [], more: [] };
const noActiveInput = (): null => null;
const neverShown = (): boolean => false;

/** Whether an event opens a view a Panel's content can name, which then opens as one. */
function opensInPanel(
	event: FileOverlayEvent,
): event is Extract<FileOverlayEvent, { readonly type: 'file-opened' }> {
	return event.type === 'file-opened' && encodeFileContentEditor(event.input) !== null;
}

/** The overlay's Actions that name one tab. */
type FileOverlayTabActionId =
	| typeof WORKBENCH_ACTION_IDS.closeFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs
	| typeof WORKBENCH_ACTION_IDS.keepFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer
	| typeof WORKBENCH_ACTION_IDS.unpinFileOverlayTab;

/**
 * Keeps one file overlay per Workspace for this Workbench and tells the overlays what the Workbench
 * changes beneath them: the terminal the active Workspace shows, whether left-expand is offered, and
 * which Workspaces still exist. The active Workspace's overlay shows from its own chunk, which loads
 * the first time an overlay is not closed, or earlier once the File Bar shows.
 */
export function useWorkbenchFileOverlay({
	actionRuntime,
	actionScope,
	afterMenu,
	areas,
	changes,
	coverTerminal,
	elsewhere,
	fileBarOverContent,
	fileBarShown,
	fileOpened,
	floatingFrame,
	floatingWindows,
	focusTerminal,
	focusWindow,
	localFileHost,
	machineOf,
	openFileContent,
	closeContent,
	updateFileContent,
	retargetTabs,
	notifications,
	quickInputSessions,
	recordStorage,
	reportActionOutcome,
	rootReference,
	scopedShortcutBindings,
	sessions,
	shortcutLabelForAction,
	shortcutPlatform,
	storage,
	supplyFocusRegion,
	tabContent = NO_TAB_CONTENT,
	runtime,
	tabMachine,
	tabRows,
	workspaceId,
	workspaces,
}: UseWorkbenchFileOverlayOptions): WorkbenchFileOverlayView {
	const intl = useOrchbeeIntl();
	const [registry] = React.useState(() => new FileOverlayRegistry(recordStorage, areas));
	// Declared below; a file content another Client shows here takes the keys through it.
	const focusFiles = useMemoizedFn((stands?: () => boolean) => focusOverlay(true, stands));
	const fileContents = useWorkbenchFileContents({
		areas,
		closeContent,
		floatingWindows,
		focusFiles,
		machineOf,
		notifications,
		openFileContent,
		registry,
		retargetTabs,
		runtime,
		sessions,
		updateFileContent,
		workspaceId,
		workspaces,
	});
	useWorkbenchFileOverlayMigration({
		areas,
		machineOf,
		notifications,
		openFileContent,
		recordStorage,
		runtime,
		workspaces,
	});
	// Every Workspace's diffs show as the person last chose.
	const [diffView, setDiffView] = React.useState<FileOverlayDiffView>(() =>
		readFileOverlayDiffView(storage),
	);
	const changeDiffView = useMemoizedFn((change: Partial<FileOverlayDiffView>) => {
		const next = { ...diffView, ...change };
		setDiffView(next);
		writeFileOverlayDiffView(storage, next);
	});
	const overlayReference = React.useRef<FileOverlayHandle>(null);
	// The Panel opens dispatched in this task, whose caller has not yet said whether they take the
	// keys.
	const unsaidPanelOpens = React.useRef(new Set<{ keys: boolean }>());
	// The overlay mounts once the change that shows it renders, after the Action that asked for the
	// keys with that change has returned; until then the ask waits, with the condition it stands on.
	const focusWaiting = React.useRef<{ readonly stands?: (() => boolean) | undefined } | null>(null);
	const [load, setLoad] = React.useState<FileOverlayLoad>(IDLE_LOAD);
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	// The active Workspace's overlay is created the first time anything asks for it.
	const store = workspaceId === null ? null : registry.store(workspaceId);
	useWorkbenchFloatingOwnViews({ areas, registry, store, windows: floatingWindows, workspaceId });
	useWorkbenchDockedOwnViews({
		registry,
		rows: areas && tabRows,
		runtime,
		windows: floatingWindows,
	});
	const isShown = React.useMemo(
		() => (store === null ? neverShown : () => store.state.getState().mode.kind !== 'closed'),
		[store],
	);
	const shown = React.useSyncExternalStore(
		store?.state.subscribe ?? subscribeToNothing,
		isShown,
		isShown,
	);
	// Where files show in Panels, the pages of the Workspace's files stay while none of them shows.
	const isHoldingFiles = React.useMemo(
		() =>
			store === null || !areas
				? neverShown
				: () => store.state.getState().tabs.tabs.some((tab) => tab.panel === true),
		[areas, store],
	);
	const holdsFiles = React.useSyncExternalStore(
		store?.state.subscribe ?? subscribeToNothing,
		isHoldingFiles,
		isHoldingFiles,
	);
	// A view of this window's own that a docked Area's row holds is drawn there, whatever the overlay's
	// own row shows.
	const isHoldingDocked = React.useMemo(
		() =>
			store === null || !areas
				? neverShown
				: () => store.state.getState().tabs.tabs.some((tab) => tab.area !== undefined),
		[areas, store],
	);
	const holdsDocked = React.useSyncExternalStore(
		store?.state.subscribe ?? subscribeToNothing,
		isHoldingDocked,
		isHoldingDocked,
	);
	// Where files show in Panels, the overlay opens over the terminal area for its own row alone.
	const isOpen = React.useMemo(
		() => (store === null ? neverShown : () => store.state.getState().mode.kind === 'open'),
		[store],
	);
	const open = React.useSyncExternalStore(
		store?.state.subscribe ?? subscribeToNothing,
		isOpen,
		isOpen,
	);
	const readActiveInput = React.useMemo(
		() =>
			store === null
				? noActiveInput
				: (): FileTab['input'] | null => {
						const { tabs } = store.state.getState();
						return tabs.tabs.find((tab) => tab.id === tabs.activeId)?.input ?? null;
					},
		[store],
	);
	const activeInput = React.useSyncExternalStore(
		store?.state.subscribe ?? subscribeToNothing,
		readActiveInput,
		readActiveInput,
	);
	// A diff names the working tree's file by its right side, as VS Code's modified side.
	const activeFile = activeInput === null ? null : (fileTabFile(activeInput)?.resource ?? null);
	const activeSide = React.useMemo(
		() => (activeInput === null ? null : fileTabSide(activeInput)),
		[activeInput],
	);
	// The row keeps the keys on its own tabs.
	const contentKeys = useMemoizedFn((target: FileOverlayStore): (() => void) | null => {
		if (target !== store) return null;
		const held = document.activeElement;
		// A view in front in a docked row hands its keys on as another tab becomes the active one.
		// While its own tab stays, the active one takes them wherever it shows, as a new file made
		// from another row's menu does. Once its tab is gone they go back as the terminal under it
		// would get them: to the view of this window's own that its row shows next, else to the
		// terminal of the Area's Tab.
		const docked = held?.closest('[data-slot="workbench-docked-own-view"]') ?? null;
		if (docked !== null) {
			const holder = target.state.getState().tabs.activeId;
			return () => {
				if (target.state.getState().tabs.tabs.some(({ id }) => id === holder)) focusOverlay(true);
				else focusTerminal();
			};
		}
		if (target.state.getState().mode.kind !== 'open') return null;
		if (resolveWorkbenchFocusRegionFromTarget(held) !== 'file-overlay') return null;
		if (held?.closest('[data-slot="file-tab-row"]') !== null) return null;
		return () => {
			if (target.state.getState().mode.kind === 'open') focusOverlay(true);
			else returnFocus();
		};
	});
	// Where files show in Panels, a file the File Bar opens becomes a content of its Workspace,
	// whose view takes the keys once it shows, unless the open's caller says right after
	// dispatching it, in the same task, that the keys stay, as a preview from the File Bar's tree
	// leaves them in the tree. A view a content cannot name, such as a new file's text, Git's
	// output or a commit's message, stays this window's own and opens in the overlay as before.
	const openInPanel = useMemoizedFn(
		async (
			id: string,
			event: Extract<FileOverlayEvent, { readonly type: 'file-opened' }>,
			reopened?: boolean,
		): Promise<void> => {
			const opening = { keys: true };
			unsaidPanelOpens.current.add(opening);
			queueMicrotask(() => unsaidPanelOpens.current.delete(opening));
			const shownHere = await fileContents.open(id, event, reopened);
			if (shownHere && opening.keys) askOverlayKeys(true);
		},
	);
	/**
	 * Opens closed files as contents again, each in the editor it closed in and where it stood: from the
	 * left, as each place counts the files before it, with the one that closed last in front at the end.
	 */
	const reopenInPanels = useMemoizedFn(
		async (id: string, tabsStore: FileOverlayStore, closed: readonly ClosedFileTab[]) => {
			const indexOf = (tab: ClosedFileTab): number =>
				fileContents.placeClosed(id, tab.id)?.index ?? Number.MAX_SAFE_INTEGER;
			const fromLeft = [...closed].sort((left, right) => indexOf(left) - indexOf(right));
			const last = closed.at(-1);
			for (const { editor, input, machine, terminal } of fromLeft) {
				if (editor === 'markdown-preview') {
					tabsStore.openings.note(input, machine, { markdownPreview: { fragment: null } });
				} else {
					tabsStore.openings.note(input, machine, { editor });
				}
				await openInPanel(
					id,
					{ input, machine, preview: false, terminal, type: 'file-opened' },
					true,
				);
			}
			if (last !== undefined && last !== fromLeft.at(-1)) {
				apply(id, tabsStore, { id: last.id, type: 'tab-activated' });
			}
		},
	);
	/**
	 * Applies an event to a Workspace's tabs, the files its Panels show among them: a file opens as a
	 * content, one whose tab the event shows comes to the front in its Panel, and so does the file a
	 * close asks about, which the person then sees behind the question.
	 */
	const apply = useMemoizedFn(
		(id: string, tabsStore: FileOverlayStore, event: FileOverlayEvent) => {
			if (areas && opensInPanel(event)) {
				void openInPanel(id, event);
				return;
			}
			if (areas && (event.type === 'tab-activated' || event.type === 'tab-selected')) {
				fileContents.show(id, event.id);
			}
			const asked = tabsStore.state.getState().tabs.pendingClose;
			dispatchFileOverlayEvent(tabsStore, event, {
				content: tabContent,
				contentKeys,
				focusTerminal,
				reopen: (closed) => void reopenInPanels(id, tabsStore, closed),
			});
			const { activeId, pendingClose } = tabsStore.state.getState().tabs;
			if (areas && asked === null && pendingClose !== null && activeId !== null) {
				fileContents.show(id, activeId);
			}
		},
	);
	const dispatch = useMemoizedFn((event: FileOverlayEvent) => {
		if (workspaceId !== null && store !== null) apply(workspaceId, store, event);
	});
	const ownFrame = React.useMemo(
		(): WorkbenchFloatingFrame | null =>
			store === null
				? null
				: {
						dispatch,
						getMode: () => store.state.getState().mode,
						subscribe: store.state.subscribe,
					},
		[dispatch, store],
	);
	const frame = areas ? floatingFrame : ownFrame;
	const uncoverFileBar = useMemoizedFn(() =>
		frame?.dispatch({ type: 'file-bar-control-activated' }),
	);
	const workspaceTabs = useMemoizedFn((id: string): WorkbenchWorkspaceTabs => {
		const tabsStore = registry.store(id);
		return { dispatch: (event) => apply(id, tabsStore, event), store: tabsStore };
	});
	// The overlay keeps one function across renders, whichever the Workbench passes.
	const returnToTerminal = useMemoizedFn(() => focusTerminal());
	const returnFocus = useWorkbenchFileOverlayReturnFocus(store, returnToTerminal);
	const openFile: FileOverlayOpenFile = useMemoizedFn((input, invocation) =>
		typedRuntime.execute(FILE_OVERLAY_ACTION_IDS.openFile, input, invocation),
	);
	const frameDrop = useWorkbenchFileOverlayDrop({
		actionScope,
		focusWindow,
		localFileHost,
		openFile,
		reportActionOutcome,
		sessions,
		store,
		workspaceId,
	});
	const invokeCloseOverlay = useMemoizedFn(() => {
		reportActionOutcome('button', () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.closeFileOverlay, undefined, {
				scope: actionScope,
				source: 'button',
			}),
		);
	});
	const invokeToggleFull = useMemoizedFn(() => {
		reportActionOutcome('button', () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.toggleFileOverlayFull, undefined, {
				scope: actionScope,
				source: 'button',
			}),
		);
	});
	const untitledName = useMemoizedFn((number: number) =>
		intl.formatMessage(fileOverlayMessages.untitledName, { number }),
	);
	// VS Code's tab bar opens the new file it is asked for at its end, where it was double-clicked.
	const invokeNewUntitledFile = useMemoizedFn((source: FileOverlayCommandSource) => {
		const input = { at: 'end' } as const;
		reportActionOutcome(source, () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab, input, {
				scope: actionScope,
				source,
			}),
		);
	});
	// A docked row's menu asks for the new file at that row's end.
	const invokeNewUntitledFileIn = useMemoizedFn(
		(area: string, source: FileOverlayCommandSource) => {
			const input = { area, at: 'end' } as const;
			reportActionOutcome(source, () =>
				typedRuntime.execute(WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab, input, {
					scope: actionScope,
					source,
				}),
			);
		},
	);
	// A docked Area of the shown Workspace whose row of Tabs is drawn holds a new file made from it.
	const rowHolds = useMemoizedFn((area: string): boolean => {
		if (!areas || !tabRows || workspaceId === null) return false;
		const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId);
		return workspace !== undefined && listWorkspaceDockedContexts(workspace).includes(area);
	});
	const invokeTabAction = useMemoizedFn(
		(
			actionId: FileOverlayTabActionId,
			tabId: string,
			source: FileOverlayCommandSource,
			withSelected?: boolean,
		) => {
			if (workspaceId === null) return;
			const input = { tabId, withSelected, workspaceId };
			reportActionOutcome(source, () =>
				typedRuntime.execute(actionId, input, { scope: actionScope, source }),
			);
		},
	);
	const selectTab = useMemoizedFn(
		(tabId: string, source: FileOverlayCommandSource, selection?: FileTabSelection) => {
			if (workspaceId === null) return;
			const input = { selection, tabId, workspaceId };
			reportActionOutcome(source, () =>
				typedRuntime.execute(WORKBENCH_ACTION_IDS.selectFileOverlayTab, input, {
					scope: actionScope,
					source,
				}),
			);
		},
	);
	// VS Code's button is disabled while the tab is the only one.
	const closeOtherTabs = useMemoizedFn((tabId: string, source: FileOverlayCommandSource) => {
		if (workspaceId === null) return;
		const actionId = WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs;
		const invocation = { scope: actionScope, source };
		const offered = typedRuntime.resolveAction(actionId, { tabId, workspaceId }, invocation);
		if (offered?.availability.kind === 'enabled') invokeTabAction(actionId, tabId, source);
	});
	const moveTabs = useMemoizedFn(
		(tabIds: readonly string[], before: string | null, source: FileOverlayCommandSource) => {
			if (workspaceId === null) return;
			const input = { before, tabIds, workspaceId };
			reportActionOutcome(source, () =>
				typedRuntime.execute(WORKBENCH_ACTION_IDS.moveFileOverlayTab, input, {
					scope: actionScope,
					source,
				}),
			);
		},
	);
	// A failed save says so on its own card.
	const saveTab = useMemoizedFn(async (tabId: string): Promise<boolean> => {
		if (workspaceId === null) return false;
		const { completion } = typedRuntime.execute(
			WORKBENCH_ACTION_IDS.saveFileOverlayTab,
			{ tabId, workspaceId },
			{ scope: actionScope, source: 'programmatic' },
		);
		return (await completion).kind === 'completed';
	});
	const menuOptions = (tabId: string | null, shownWorkspaceId: string) => {
		const { selected = [], tabs = [] } = store?.state.getState().tabs ?? {};
		return {
			formatMessage: (descriptor: MessageDescriptor, values: ActionMessageDescriptor['values']) =>
				intl.formatMessage(descriptor, values),
			report: (source: ActionInvocationSource, start: () => ActionExecution<unknown>) => {
				reportActionOutcome(source, start);
			},
			scope: actionScope,
			severalSelected: selected.length > 1,
			shortcutLabelForAction,
			tabId,
			typedRuntime,
			unsaved: tabs.find((tab) => tab.id === tabId)?.unsaved === true,
			workspaceId: shownWorkspaceId,
		};
	};
	const tabMenu = useMemoizedFn((tabId: string): readonly FileOverlayMenuEntry[] =>
		workspaceId === null ? [] : buildFileTabMenuEntries(menuOptions(tabId, workspaceId)),
	);
	// Two Panels may show one file, so its tab is read from the content and not from the file's place.
	const panelTabRows = useMemoizedFn(
		(
			content: Pick<WorkbenchPanelFile['content'], 'editor' | 'machine'>,
		): readonly WorkbenchActionMenuCommand[] => {
			if (workspaceId === null) return [];
			const file = fileContentTab(content, machineOf(workspaceId));
			return file === null
				? []
				: buildPanelFileTabRows({ ...menuOptions(file.id, workspaceId), others: [] });
		},
	);
	const panelTitleRows = useMemoizedFn(
		(
			content: Pick<WorkbenchPanelFile['content'], 'editor' | 'machine'>,
			folder: WorkbenchPanelFileFolder | null,
		): readonly WorkbenchActionMenuCommand[] => {
			if (workspaceId === null) return [];
			const file = fileContentTab(content, machineOf(workspaceId));
			return file === null
				? []
				: buildPanelTitleRows({
						...menuOptions(file.id, workspaceId),
						folder: folder?.machine === content.machine ? folder.path : undefined,
						others: [],
					});
		},
	);
	/**
	 * The row that moves a view of this window's own between the row of a docked Area and the floating
	 * window, so that either move has its way back: one a docked row holds goes into the window, and a
	 * new file in the window goes to the end of the row of the docked Area that last had the keys.
	 */
	const ownViewMoveRow = (tabId: string): WorkbenchActionMenuCommand | null => {
		if (workspaceId === null || store === null || !areas) return null;
		const tab = store.state.getState().tabs.tabs.find(({ id }) => id === tabId);
		if (tab === undefined || tab.panel === true) return null;
		const moveTo = (area: string | null) => (): void => {
			afterMenu(() => {
				store.dispatch({ area, ids: [tabId], type: 'tabs-docked' });
				dispatch({ id: tabId, type: 'tab-activated' });
				focusOverlay(true);
			});
		};
		if (tab.area !== undefined) {
			return {
				icon: 'open-in-window',
				id: 'move-float',
				kind: 'command',
				label: intl.formatMessage(workbenchMessages.floatingWindowMoveInto),
				onSelect: moveTo(null),
			};
		}
		const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId);
		if (!tabRows || tab.input.kind !== 'untitled' || workspace === undefined) return null;
		return {
			icon: 'layout',
			id: 'move-float',
			kind: 'command',
			label: intl.formatMessage(workbenchMessages.floatingWindowMoveOut),
			onSelect: moveTo(runtime.getCurrentDockedArea(workspace)),
		};
	};
	const ownViewRows = useMemoizedFn((tabId: string): readonly WorkbenchActionMenuCommand[] => {
		if (workspaceId === null) return [];
		const rows = buildOwnViewTabRows({ ...menuOptions(tabId, workspaceId), others: [] });
		const move = ownViewMoveRow(tabId);
		return move === null ? rows : [...rows, move];
	});
	const ownViewRowMenu = useMemoizedFn((): readonly WorkbenchActionMenuCommand[] =>
		workspaceId === null ? [] : buildOwnViewRowMenu(menuOptions(null, workspaceId)),
	);
	const rowMenu = useMemoizedFn((): readonly FileOverlayMenuEntry[] =>
		workspaceId === null ? [] : buildFileTabRowMenuEntries(menuOptions(null, workspaceId)),
	);
	const titleActions = useMemoizedFn(
		(tabId: string): FileOverlayTitleActions =>
			workspaceId === null
				? NO_TITLE_ACTIONS
				: buildFileOverlayTitleActions(menuOptions(tabId, workspaceId)),
	);
	const commands = React.useMemo<FileOverlayCommands>(
		() => ({
			closeOtherTabs,
			closeOverlay: invokeCloseOverlay,
			closeTab: (tabId, source) =>
				invokeTabAction(WORKBENCH_ACTION_IDS.closeFileOverlayTab, tabId, source),
			closeTabWithSelected: (tabId, source) =>
				invokeTabAction(WORKBENCH_ACTION_IDS.closeFileOverlayTab, tabId, source, true),
			keepTab: (tabId, source) =>
				invokeTabAction(WORKBENCH_ACTION_IDS.keepFileOverlayTab, tabId, source),
			moveTabs,
			newUntitledFile: invokeNewUntitledFile,
			revealTab: (tabId, source) =>
				invokeTabAction(WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer, tabId, source),
			rowMenu,
			saveTab,
			selectTab,
			tabMenu,
			titleActions,
			toggleFull: invokeToggleFull,
			unpinTab: (tabId, source) =>
				invokeTabAction(WORKBENCH_ACTION_IDS.unpinFileOverlayTab, tabId, source, true),
		}),
		[
			closeOtherTabs,
			invokeCloseOverlay,
			invokeNewUntitledFile,
			invokeTabAction,
			invokeToggleFull,
			moveTabs,
			rowMenu,
			saveTab,
			selectTab,
			tabMenu,
			titleActions,
		],
	);
	const keepPreview = useMemoizedFn((source: 'context-menu' | 'pointer') => {
		const preview = fileContents.preview;
		if (preview === null || workspaceId === null) return;
		const input = { tabId: preview.fileTabId, workspaceId };
		reportActionOutcome(source, () =>
			typedRuntime.execute(WORKBENCH_ACTION_IDS.keepFileOverlayTab, input, {
				scope: actionScope,
				source,
			}),
		);
	});
	const previewTabId = fileContents.preview?.tabId ?? null;
	const previewTab = React.useMemo(
		() => (previewTabId === null ? null : { ids: new Set([previewTabId]), keep: keepPreview }),
		[keepPreview, previewTabId],
	);
	// How many tab picks wait on the quick input; while one does, its current session is the picker.
	const tabPicks = React.useRef(0);
	const pickTab = useMemoizedFn(async (options: FileTabPickOptions): Promise<string | null> => {
		if (store === null) return null;
		tabPicks.current += 1;
		try {
			return await pickFileTab({
				...options,
				changes,
				closeTab: (tabId) => commands.closeTab(tabId, 'button'),
				intl,
				quickInput: quickInputSessions,
				state: store.state,
			});
		} finally {
			tabPicks.current -= 1;
		}
	});
	const tabPicker = React.useMemo<FileTabPicker>(
		() => ({
			navigate: (direction, quickNavigate) => quickInputSessions.navigate(direction, quickNavigate),
			pick: pickTab,
			showing: () => tabPicks.current > 0,
		}),
		[pickTab, quickInputSessions],
	);
	const unsavedLists = useMemoizedFn((): readonly string[] => {
		const tabs = store?.state.getState().tabs.tabs ?? [];
		return tabs
			.filter((tab) => unsavedListedTabs(tab, tabs, changes()).size > 0)
			.map(({ id }) => id);
	});
	const quickNavigateKeys = useMemoizedFn((actionId: string) =>
		workbenchQuickNavigateKeys(scopedShortcutBindings, actionId, shortcutPlatform),
	);
	const askOverlayKeys = useMemoizedFn((focus: boolean, stands?: () => boolean) => {
		const overlay = overlayReference.current;
		focusWaiting.current = focus && overlay === null ? { stands } : null;
		if (focus) overlay?.focus(stands);
	});
	const focusOverlay = useMemoizedFn((focus: boolean, stands?: () => boolean) => {
		for (const opening of unsaidPanelOpens.current) opening.keys = focus;
		unsaidPanelOpens.current.clear();
		askOverlayKeys(focus, stands);
	});
	const openEditor = useMemoizedFn(
		(...[id, input, preview, place]: Parameters<WorkbenchFileOverlayView['openEditor']>) => {
			const opened: Extract<FileOverlayEvent, { readonly type: 'file-opened' }> = {
				input,
				machine: place?.machine,
				preview: preview === true,
				terminal: place?.terminal,
				type: 'file-opened',
			};
			// Only what opens as a Panel's content stands in the row that asked for it: anything else
			// would dock there as a view of this window's own, which no row may be drawn for.
			const row = place?.area;
			const inRow = row !== undefined && areas && opensInPanel(opened);
			workspaceTabs(id).dispatch(inRow ? { ...opened, area: row } : opened);
			if (id !== workspaceId) return;
			fileOpened();
			focusOverlay(true);
		},
	);
	const changeGitGraph = useMemoizedFn(
		(...[id, tabId, input, terminal]: Parameters<WorkbenchFileOverlayView['changeGitGraph']>) => {
			const tabs = workspaceTabs(id);
			const openTabs = tabs.store.state.getState().tabs.tabs;
			const tab = openTabs.find((each) => each.id === tabId);
			if (tab === undefined) return;
			if (openTabs.some((each) => each.id === fileTabId(input, tab.machine))) {
				openEditor(id, input, false, { machine: tab.machine, terminal: terminal ?? tab.terminal });
				return;
			}
			tabs.dispatch({ id: tabId, input, terminal, type: 'git-graph-changed' });
			// The view that held the keys is gone with the graph it showed.
			if (id === workspaceId) focusOverlay(true);
		},
	);
	const readKeysBeside = (): boolean =>
		workspaceId !== null && floatingWindows.keysBeside(workspaceId);
	const keysBeside = React.useSyncExternalStore(
		floatingWindows.subscribe,
		readKeysBeside,
		readKeysBeside,
	);
	// The open overlay is in front for the keys while it has them; beside it, the layout is.
	const focusFront = useMemoizedFn(() => {
		if (store?.state.getState().mode.kind === 'open' && !readKeysBeside()) focusOverlay(true);
		else returnToTerminal();
	});
	const focusRow = useMemoizedFn(() => overlayReference.current?.focusRow());
	const focusBreadcrumbs = useMemoizedFn((select: boolean) =>
		overlayReference.current?.focusBreadcrumbs(select),
	);
	const searchSeed = useMemoizedFn(() => overlayReference.current?.searchSeed() ?? null);
	const heldSearchSeed = useMemoizedFn(() => overlayReference.current?.heldSearchSeed() ?? null);
	const attachOverlay = useMemoizedFn((overlay: FileOverlayHandle | null) => {
		overlayReference.current = overlay;
		const waiting = focusWaiting.current;
		if (overlay === null || waiting === null) return;
		focusWaiting.current = null;
		overlay.focus(waiting.stands);
	});
	React.useEffect(() => {
		registry.retain(new Set(workspaces.map((workspace) => workspace.id)));
	}, [registry, workspaces]);
	// The shown overlay takes its place in the region cycle after the File Bar: open, its active tab
	// takes the keys; shrunk, picture-in-picture does, unless a File Bar over the terminal area hides
	// it. A floating window takes its own place there.
	const reached = open || (shown && !fileBarOverContent);
	React.useEffect(() => {
		if (areas || !reached) return undefined;
		return supplyFocusRegion('file-overlay', focusRow);
	}, [areas, focusRow, reached, supplyFocusRegion]);
	// While the open overlay has the keys, the terminal takes none by itself, as when focus leaves for
	// nowhere, and the keyboard given back comes to the overlay rather than going beside it. Once the
	// person takes the keys into the layout beside the overlay, the terminal there takes them as
	// anywhere.
	React.useEffect(() => {
		if (!open || keysBeside) return undefined;
		return coverTerminal(() => {
			if (store?.state.getState().mode.kind !== 'open') return false;
			focusOverlay(true);
			return true;
		});
	}, [coverTerminal, focusOverlay, keysBeside, open, store]);
	// A view of this window's own that shows in the row of the docked Area the keys act on stands over
	// that Area's terminal in the same way: the keyboard given back comes to the view.
	const readDockedFront = (): string | null =>
		areas ? (readDockedOwnViewInFront(runtime, floatingWindows)?.tabId ?? null) : null;
	const subscribeDockedFront = useMemoizedFn((listener: () => void) => {
		const stops = [
			runtime.subscribe(listener),
			runtime.subscribeClientView(listener),
			floatingWindows.subscribe(listener),
			floatingWindows.docked.subscribe(listener),
		];
		return () => {
			for (const stop of stops) stop();
		};
	});
	const dockedFront = React.useSyncExternalStore(
		subscribeDockedFront,
		readDockedFront,
		readDockedFront,
	);
	const focusDockedFront = useMemoizedFn((): boolean => {
		const front = readDockedFront();
		if (front === null) return false;
		dispatch({ id: front, type: 'tab-activated' });
		focusOverlay(true);
		return true;
	});
	React.useEffect(() => {
		if (dockedFront === null || (open && !keysBeside)) return undefined;
		return coverTerminal(focusDockedFront);
	}, [coverTerminal, dockedFront, focusDockedFront, keysBeside, open]);
	const { placesOf } = fileContents;
	React.useEffect(() => {
		if (frame === null || store === null || workspaceId === null) return undefined;
		const { getState } = store.state;
		const floatingArea = areas ? () => floatingWindows.of(workspaceId).areaId : null;
		const targets = createFileTabTargets({
			areas:
				floatingArea === null
					? null
					: {
							floatingArea,
							dockedRow: (areaId) => {
								const row = floatingWindows.docked.of(areaId);
								const tabs = runtime.getTerminalContext(areaId)?.tabModel.getSnapshot().tabs ?? [];
								return row === null
									? tabs.map(({ id }) => id)
									: orderOwnViewRow(tabs, row.ownViews.tabs, row.rowOrder);
							},
							floatingRow: () => readFloatingRow(runtime, floatingWindows, workspaceId),
							places: () => placesOf(workspaceId),
						},
			getTabs: () => getState().tabs,
			workspaceId,
		});
		const common = {
			actionRuntime,
			dispatch,
			getState,
			scope: actionScope,
			targets,
			typedRuntime,
			workspaceId,
		};
		const registrations = [
			...registerWorkbenchFileOverlayActions({
				...common,
				elsewhere,
				fileOpened,
				focusOverlay,
				frame,
				localFileHost,
				machineOfTerminal: (terminal) => tabMachine(workspaceId, terminal),
				openings: store.openings,
				previews: registry,
				quickNavigateKeys,
				rowHolds,
				tabPicker,
				untitledName,
			}),
			...registerWorkbenchFileTabCloseActions({
				...common,
				floatingArea,
				focusOverlay,
				unsavedLists,
			}),
			...registerWorkbenchFileTabRowActions({
				...common,
				rowInFront: areas ? () => resolveWorkbenchRowInFront(runtime, floatingWindows) : null,
			}),
			...registerWorkbenchFileHistoryActions({
				dispatch,
				fileOpened,
				focusOverlay,
				scope: actionScope,
				store,
				typedRuntime,
				workspaceId,
			}),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [
		actionRuntime,
		actionScope,
		areas,
		dispatch,
		elsewhere,
		fileOpened,
		floatingWindows,
		focusOverlay,
		frame,
		localFileHost,
		placesOf,
		quickNavigateKeys,
		registry,
		rowHolds,
		runtime,
		store,
		tabMachine,
		tabPicker,
		typedRuntime,
		unsavedLists,
		untitledName,
		workspaceId,
	]);
	useWorkbenchFileHistoryButtons(rootReference, store !== null, (direction) => {
		if (store?.history.canGo(direction) !== true) return;
		const actionId =
			direction === 'back'
				? WORKBENCH_ACTION_IDS.goBackInFileOverlay
				: WORKBENCH_ACTION_IDS.goForwardInFileOverlay;
		reportActionOutcome('pointer', () =>
			typedRuntime.execute(actionId, undefined, { scope: actionScope, source: 'pointer' }),
		);
	});
	// The overlay's chunk draws the views of the Panels that show files too, and those that docked
	// rows hold, closed or not.
	const drawn = shown || holdsDocked || (fileContents.panelViews?.length ?? 0) > 0;
	// A failed load says so on a card, and tries again from its button or the next time an overlay
	// or a Panel's file shows.
	if (!drawn && load.kind === 'failed') setLoad(IDLE_LOAD);
	const reportLoadFailure = useMemoizedFn(() => {
		void notifications
			.notify({
				buttons: [intl.formatMessage(fileOverlayMessages.retry)],
				message: intl.formatMessage(fileOverlayMessages.loadFailed),
				severity: 'error',
			})
			.then((outcome) => {
				if (outcome.kind === 'chosen') setLoad(IDLE_LOAD);
			});
	});
	// The components load the first time an overlay or a Panel's file shows, or earlier once the File
	// Bar shows: a file is likely to open from it, and the File Bar over the content closes as one
	// opens, which would otherwise leave the terminal beneath showing, and taking presses, until they
	// load. Unsaved edits that come back to another Workspace's tabs, or wait for another machine, load
	// the save question too. Only a load that something shown waits for reports a failure; a failed
	// early load leaves the next try to what shows next.
	const [earlyLoadFailed, setEarlyLoadFailed] = React.useState(false);
	const hasUnsavedTabs = useMemoizedFn(() => registry.unsavedTabs().length > 0);
	const unsaved = React.useSyncExternalStore(
		registry.subscribeTabs,
		hasUnsavedTabs,
		hasUnsavedTabs,
	);
	const loadEarly = (fileBarShown || unsaved) && !earlyLoadFailed;
	React.useEffect(() => {
		if ((!drawn && !loadEarly) || load.kind !== 'idle') return undefined;
		let current = true;
		void loadFileOverlay().then(
			(module) => {
				if (current) setLoad({ kind: 'ready', module });
			},
			() => {
				if (!current) return;
				if (!drawn) {
					setEarlyLoadFailed(true);
					return;
				}
				// The keys stay where they are, so a later load cannot take them by surprise.
				focusWaiting.current = null;
				setLoad({ kind: 'failed' });
				reportLoadFailure();
			},
		);
		return () => {
			current = false;
		};
	}, [drawn, load.kind, loadEarly, reportLoadFailure]);
	const closeOverlayShortcutLabel = shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeFileOverlay);
	const toggleFullShortcutLabel = shortcutLabelForAction(
		WORKBENCH_ACTION_IDS.toggleFileOverlayFull,
	);
	const shortcutLabels = React.useMemo<FileOverlayShortcutLabels>(
		() => ({ closeOverlay: closeOverlayShortcutLabel, toggleFull: toggleFullShortcutLabel }),
		[closeOverlayShortcutLabel, toggleFullShortcutLabel],
	);
	const host =
		store === null || workspaceId === null || !(drawn || holdsFiles) || load.kind !== 'ready'
			? null
			: {
					changeDiffView,
					commands,
					content: load.module.FileOverlayHost,
					diffView,
					dispatch,
					focusTerminal: returnToTerminal,
					frameDrop,
					panelViews: fileContents.panelViews,
					platform: shortcutPlatform,
					reference: attachOverlay,
					returnFocus,
					shortcutLabels,
					store,
					workspaceId,
				};
	return {
		activeFile,
		activeSide,
		changeGitGraph,
		closeFrame: invokeCloseOverlay,
		dropWorkspace: registry.drop,
		focusBreadcrumbs,
		focusFront,
		focusRow,
		frame,
		frameDrop,
		heldSearchSeed,
		host,
		newUntitledFile: invokeNewUntitledFile,
		newUntitledFileIn: invokeNewUntitledFileIn,
		openEditor,
		openFile,
		ownViewRowMenu,
		ownViewRows,
		panelFiles: fileContents.panelFiles,
		panelTabRows,
		panelTitleRows,
		peekWorkspace: registry.peek,
		previewTab,
		SaveQuestion: load.kind === 'ready' ? load.module.FileSaveQuestion : null,
		searchSeed,
		subscribeTabs: registry.subscribeTabs,
		typedRuntime,
		uncoverFileBar,
		unsavedTabs: registry.unsavedTabs,
		workspaceTabs,
	};
}
