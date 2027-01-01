import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarTerminals } from '../../file-bar';
import { FileHover, FileHoverCard } from '../../file-hover';
import type { FileTab, FileTabContentPort, FileTabSearchEditorFactory } from '../../file-overlay';
import {
	DEFAULT_SEARCH_EDITOR_CONFIG,
	searchBoxHistories,
	SearchEditor,
	type TextSearchSeed,
} from '../../file-search';
import {
	FileSessionRegistry,
	type FileRecordStorage,
	type FileWorkspaceSession,
} from '../../file-session';
import {
	WorkbenchFileBarMachineDeleted,
	type WorkbenchFileBarMachineDeletedState,
} from '../components/workbench-file-bar-machine-deleted/WorkbenchFileBarMachineDeleted';
import { WorkbenchNotificationCards } from '../components/workbench-notification-cards/WorkbenchNotificationCards';
import { useWorkbenchNotificationQueue } from '../components/workbench-notification-cards/hooks/useWorkbenchNotificationQueue';
import { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import { WorkbenchQuestionDialog } from '../components/workbench-question-dialog/WorkbenchQuestionDialog';
import { WorkbenchQuickInputSurface } from '../components/workbench-search-surface/components/workbench-quick-input-surface/WorkbenchQuickInputSurface';
import { useWorkbenchQuickInputSessions } from '../components/workbench-search-surface/hooks/useWorkbenchQuickInputSessions';
import { useWorkbenchFocusedTerminal } from '../hooks/useWorkbenchFocusedTerminal';
import { resolveActiveTerminalPresentationId } from '../utils/resolveActiveTerminalPresentationId';
import { useWorkbenchBlame } from './useWorkbenchBlame';
import { useWorkbenchCodeEditor } from './useWorkbenchCodeEditor';
import { useWorkbenchCommitMessages } from './useWorkbenchCommitMessages';
import { useWorkbenchExplorerCreate } from './useWorkbenchExplorerCreate';
import { useWorkbenchFileBar } from './useWorkbenchFileBar';
import { useWorkbenchFileBreadcrumbs } from './useWorkbenchFileBreadcrumbs';
import type { WorkbenchFileTabRetarget } from './useWorkbenchFileContents';
import { useWorkbenchFileEditors } from './useWorkbenchFileEditors';
import { useWorkbenchFilePages } from './useWorkbenchFilePages';
import { useWorkbenchFileLinks } from './useWorkbenchFileLinks';
import { useWorkbenchFileOverlay } from './useWorkbenchFileOverlay';
import { useWorkbenchFileSaves } from './useWorkbenchFileSaves';
import { useWorkbenchFileTabContents } from './useWorkbenchFileTabContents';
import { useWorkbenchFileTabPaths } from './useWorkbenchFileTabPaths';
import { useWorkbenchFindHistory } from './useWorkbenchFindHistory';
import { useWorkbenchFolderImages } from './useWorkbenchFolderImages';
import { useWorkbenchFrameKeys } from './useWorkbenchFrameKeys';
import { useWorkbenchGitGraphs } from './useWorkbenchGitGraphs';
import { useWorkbenchGoneWorkspaces } from './useWorkbenchGoneWorkspaces';
import { useWorkbenchHeldEdits } from './useWorkbenchHeldEdits';
import { useWorkbenchListHovers } from './useWorkbenchListHovers';
import { useWorkbenchLocalHistory } from './useWorkbenchLocalHistory';
import { useWorkbenchMarkdownLinks } from './useWorkbenchMarkdownLinks';
import { useWorkbenchOpenEditors } from './useWorkbenchOpenEditors';
import { useWorkbenchOpenGitGraph } from './useWorkbenchOpenGitGraph';
import { useWorkbenchOwnViewTabs } from './useWorkbenchOwnViewTabs';
import { useWorkbenchQuickOpen } from './useWorkbenchQuickOpen';
import { useWorkbenchSaveQuestion } from './useWorkbenchSaveQuestion';
import { useWorkbenchSearchEditors } from './useWorkbenchSearchEditors';
import { useWorkbenchSearchUndo } from './useWorkbenchSearchUndo';
import { useWorkbenchSearchViews } from './useWorkbenchSearchViews';
import { useWorkbenchSettingsFile } from './useWorkbenchSettingsFile';
import { useWorkbenchShowIn, type WorkbenchShowIn } from './useWorkbenchShowIn';
import { useWorkbenchSourceControlNotifications } from './useWorkbenchSourceControlNotifications';
import { useWorkbenchSourceControlWorktrees } from './useWorkbenchSourceControlWorktrees';
import { useWorkbenchTerminalFileLinks } from './useWorkbenchTerminalFileLinks';
import { useWorkbenchTextFiles } from './useWorkbenchTextFiles';
import { useWorkbenchTimelineFollowing } from './useWorkbenchTimelineFollowing';
import { useWorkbenchUnsavedFiles } from './useWorkbenchUnsavedFiles';
import { useWorkbenchWatchNotices } from './useWorkbenchWatchNotices';
import { useWorkbenchWorkspaceFileBarMenu } from './useWorkbenchWorkspaceFileBarMenu';
import { listUnsavedFiles } from './listUnsavedFiles';
import { readFileContentIcon } from './readFileContentIcon';
import { standingTerminals } from './standingTerminals';
import { THIS_COMPUTER } from './this-computer';
import { WorkbenchFileOperations } from './WorkbenchFileOperations';
import { workbenchOpenTexts } from './workbenchOpenTexts';
import type {
	WorkbenchFileBarHostOptions,
	WorkbenchFileBarHostView,
} from './workbench-file-bar-host-contract';
import { defaultWorkbenchScopedShortcutBindings } from './workbench-scoped-shortcuts';
import { WorkbenchGitSessions } from './WorkbenchGitSessions';
import { WorkbenchTerminalPathDrops } from './WorkbenchTerminalPathDrops';
import { WorkbenchTerminalSelections } from './WorkbenchTerminalSelections';

/**
 * Everything of the File Bar a Workbench shows: the File Bar itself, each Workspace's file overlay
 * and its editors, the file sessions they share with terminal file links and Quick Open, drops of
 * files on terminals, the quick input and the notification cards.
 */
export function useWorkbenchFileBarHost({
	actionRuntime,
	areaCommands,
	changeAreas,
	closeContent,
	configuredCommandKeys,
	openFileContent,
	openFilePage,
	updateFileContent,
	desktopFileHost,
	fileSessionPort,
	hostActionScope,
	layoutStorage,
	layoutPlace,
	machineMenu,
	nameWebPages,
	openExternal,
	otherMachines,
	projectWorkspaceRuntime,
	scopedShortcutBindings,
	shortcutBindings,
	shortcutLabelForAction,
	shortcutPlatform,
	tabListShown,
	terminalDirectory,
	userSettings,
	view,
}: WorkbenchFileBarHostOptions): WorkbenchFileBarHostView {
	const intl = useOrchbeeIntl();
	const quickInput = useWorkbenchQuickInputSessions();
	const notifications = useWorkbenchNotificationQueue();
	const [questions] = React.useState(() => new WorkbenchQuestions());
	const terminalPathDrops = React.useMemo(
		() => new WorkbenchTerminalPathDrops(actionRuntime, view.reportActionOutcome),
		[actionRuntime, view.reportActionOutcome],
	);
	const [terminalSelections] = React.useState(() => new WorkbenchTerminalSelections());
	const workspaceId =
		view.projectWorkspaceState.activeLocation.kind === 'workspace'
			? view.projectWorkspaceState.activeLocation.workspaceId
			: null;
	// The Client's file sessions, one per Workspace and one per terminal a File Bar follows, which the
	// File Bar's views, the overlay's tabs and terminal file links share.
	const sessions = React.useMemo(
		() => (fileSessionPort === undefined ? null : new FileSessionRegistry(fileSessionPort)),
		[fileSessionPort],
	);
	const gitSessions = React.useMemo(() => new WorkbenchGitSessions(sessions), [sessions]);
	// The machine that holds a Workspace's files now, which its file session follows, or that runs a
	// terminal.
	const machineOf = useMemoizedFn(
		(id: string): string => fileSessionPort?.machineOf(id) ?? THIS_COMPUTER,
	);
	// The machine a Workspace's tab of the files on a machine names, where it is not the Workspace's: a
	// tab is its machine and its file, so the same path on two machines opens two tabs.
	const tabMachineOf = useMemoizedFn((id: string, machine: string): string | undefined =>
		machine === machineOf(id) ? undefined : machine,
	);
	// That of a tab of a terminal's files, or of the Workspace's own for none.
	const tabMachine = useMemoizedFn(
		(id: string, terminal: string | null | undefined): string | undefined =>
			terminal === null || terminal === undefined
				? undefined
				: tabMachineOf(id, machineOf(terminal)),
	);
	const terminalsOn = useMemoizedFn(async (id: string, machine: string) => {
		const workspace = view.projectWorkspaceState.workspaces.find((each) => each.id === id);
		if (workspace === undefined) return [];
		const place = { machineOf, runtime: projectWorkspaceRuntime, terminalDirectory, workspace };
		return standingTerminals(place, machine);
	});
	// The File Bar shows the files of the terminal this window focuses in the active Workspace, where
	// the Session can name terminals, and the Workspace's own elsewhere. The Workspace follows its
	// first terminal on its own machine, so that terminal's files are the Workspace's own, which its
	// tabs keep however its terminals come and go.
	const { first, focused } = useWorkbenchFocusedTerminal(projectWorkspaceRuntime);
	const terminal =
		workspaceId === null ||
		focused === null ||
		fileSessionPort?.capabilities.has('files-terminal') !== true ||
		(focused === first && machineOf(focused) === machineOf(workspaceId))
			? null
			: focused;
	// What the device keeps of a Workspace goes by its Session and the machine that holds its files
	// now, which a Workspace that changes machine changes with it.
	const recordStorage = React.useMemo<FileRecordStorage | undefined>(() => {
		const session = fileSessionPort?.session ?? null;
		if (fileSessionPort === undefined || layoutStorage === undefined || session === null) {
			return undefined;
		}
		return {
			getItem: (key) => layoutStorage.getItem(key),
			scopeOf: (id) => ({ machine: fileSessionPort.machineOf(id), session }),
			setItem: (key, value) => layoutStorage.setItem(key, value),
		};
	}, [fileSessionPort, layoutStorage]);
	// The Workspaces the window lists, whose records on this device go as they do.
	const workspaceIds = React.useMemo(
		() => new Set(view.projectWorkspaceState.workspaces.map(({ id }) => id)),
		[view.projectWorkspaceState.workspaces],
	);
	// The File Bar's controls first take the full tier of the overlay off the File Bar; the overlay
	// needs the File Bar's side, so it is built after the File Bar.
	const uncoverFileBarViews = useMemoizedFn(() => fileOverlay.uncoverFileBar());
	const returnFocus = useMemoizedFn(() => fileOverlay.focusFront());
	// Find in Files searches for the selected text of the terminal with focus, as VS Code's terminal
	// Search Workspace does, and otherwise for what the overlay's text editor gives, as VS Code's
	// Find in Files does from its active editor.
	const searchSeed = useMemoizedFn((): TextSearchSeed | null => {
		const selected = terminalSelections.focused();
		if (selected !== null) return { kind: 'terminal', text: selected };
		return fileOverlay.searchSeed();
	});
	// The window's Search view and its search editors need the overlay's tabs, so they are built after
	// the File Bar.
	const searchHasResults = useMemoizedFn(
		() => (searchViews?.current?.search.state.fileCount ?? 0) > 0 || searchEditors.active(),
	);
	const goToSearchEditorMatch = useMemoizedFn((direction: 'next' | 'previous') =>
		searchEditors.goToMatch(direction),
	);
	// The overlay's save question saves and reverts through the tabs' content, which needs the overlay.
	const saveTabs = useMemoizedFn((tabs: Parameters<FileTabContentPort['save']>[0]) =>
		tabContent.save(tabs),
	);
	const revertTabs = useMemoizedFn((tabs: Parameters<FileTabContentPort['revert']>[0]) =>
		tabContent.revert(tabs),
	);
	const lateTabContent = React.useMemo<FileTabContentPort>(
		() => ({ revert: revertTabs, save: saveTabs }),
		[revertTabs, saveTabs],
	);
	// What Source Control's cards show needs the File Bar and the overlay, which are built after it.
	const openEditor = useMemoizedFn((...args: Parameters<typeof fileOverlay.openEditor>) =>
		fileOverlay.openEditor(...args),
	);
	const showSourceControl = useMemoizedFn(() => fileBar.showSourceControl());
	// A Workspace a card shows has its Actions by then, so its Hook comes after theirs.
	const showIn: WorkbenchShowIn = useMemoizedFn((...args) => showInWorkspace(...args));
	const sourceControlNotifications = useWorkbenchSourceControlNotifications({
		notifications,
		openEditor,
		showIn,
		showSourceControl,
		tabMachine,
	});
	// The overlay, which is built after the File Bar, shows editors that Source Control serves too.
	const [editorsShown, setEditorsShown] = React.useState(false);
	// A Workspace whose machine was deleted has no files to show, and its Change machine list moves it
	// to a machine that has. Git cannot say whether a deleted machine's folder is a linked worktree,
	// and the Server lets a change go ahead when Git cannot say, so the list offers every machine.
	const activeWorkspaceMachineDeleted = view.activeWorkspaceMachineDeleted;
	const machineDeleted = React.useMemo<WorkbenchFileBarMachineDeletedState | null>(
		() =>
			activeWorkspaceMachineDeleted && workspaceId !== null
				? { menu: machineMenu?.({ kind: 'workspace', workspaceId, worktree: false }) }
				: null,
		[activeWorkspaceMachineDeleted, machineMenu, workspaceId],
	);
	const fileBar = useWorkbenchFileBar({
		actionRuntime,
		actionScope: view.actionScope,
		closeSurfacesOverContent: view.closeSurfacesOverContent,
		editorsShown,
		focusTerminal: view.returnToTerminal,
		gitSessions,
		goToSearchEditorMatch,
		layoutPlace,
		machineDeleted,
		machineOf,
		mobile: view.mobileLayout,
		notifications: sourceControlNotifications,
		questions,
		reportActionOutcome: view.reportActionOutcome,
		returnFocus,
		rootReference: view.shortcutScopeReference,
		searchHasResults,
		searchSeed,
		sessions,
		shortcutLabelForAction,
		storage: layoutStorage,
		supplyFocusRegion: view.supplyFocusRegion,
		surfacesOverContent:
			tabListShown || view.sidebarPresentation === 'overlay' || view.sidebarPresentation === 'fill',
		terminal,
		terminalsOn,
		uncoverViews: uncoverFileBarViews,
		userSettings,
		workspaceId,
		workspaceIds,
		workspaceStorage: recordStorage,
	});
	const currentTerminal = useMemoizedFn(() =>
		resolveActiveTerminalPresentationId(projectWorkspaceRuntime),
	);
	// The Explorer's terminal commands: Insert Path into Terminal types into the current terminal, and Open in Integrated Terminal opens a Tab as New Tab does.
	const terminals = React.useMemo<FileBarTerminals>(
		() => ({
			insertPaths: (context, paths) =>
				terminalPathDrops.insertIntoCurrentTerminal(currentTerminal, paths, context.source),
			insertPathsAvailability: (paths) =>
				terminalPathDrops.currentTerminalAvailability(currentTerminal, paths),
			insertPathsTitle: () => terminalPathDrops.insertPathsTitle(currentTerminal),
			openTab: view.openTerminalTab,
		}),
		[currentTerminal, terminalPathDrops, view.openTerminalTab],
	);
	const fileBarShortcutBindings =
		scopedShortcutBindings ?? defaultWorkbenchScopedShortcutBindings(shortcutPlatform);
	useWorkbenchFrameKeys({
		configuredCommandKeys,
		desktopFileHost,
		scopedShortcutBindings: fileBarShortcutBindings,
		shortcutBindings,
		shortcutPlatform,
	});
	// The files of a Workspace that runs on another machine are there: they download to this computer,
	// and its file manager and Save As dialog do not reach them. So are those of a terminal that runs
	// there, which the File Bar shows while it follows that terminal, and its tabs.
	const localFileHost = view.activeWorkspaceElsewhere ? null : (desktopFileHost?.local ?? null);
	const fileBarElsewhere =
		terminal === null ? view.activeWorkspaceElsewhere : machineOf(terminal) !== THIS_COMPUTER;
	const fileBarLocalFileHost = fileBarElsewhere ? null : (desktopFileHost?.local ?? null);
	const downloads = fileBarLocalFileHost === null ? (desktopFileHost?.downloads ?? null) : null;
	// A tab keeps the machine it opened its files on, also once its terminal is gone.
	const tabElsewhere = useMemoizedFn(
		(tab: { readonly machine?: string | undefined }): boolean =>
			tab.machine !== undefined && tab.machine !== THIS_COMPUTER,
	);
	const heldEdits = desktopFileHost?.edits;
	const focusWindow = useMemoizedFn(() => {
		if (desktopFileHost === undefined) window.focus();
		else desktopFileHost.focusWindow();
	});
	// Declared below: the content behind a Workspace's tabs, which carries their unsaved text where
	// another Client moved the contents they show to other files.
	const retargetTabs = useMemoizedFn(
		(id: string, retargets: readonly WorkbenchFileTabRetarget[], machine: string | undefined) => {
			const store = fileOverlay.peekWorkspace(id);
			if (store === null) return;
			const contents = contentsOf(id, store);
			if (contents === null) store.dispatch({ moves: retargets, type: 'tabs-retargeted' });
			else contents.retargetTabs(retargets, machine);
		},
	);
	const fileOverlay = useWorkbenchFileOverlay({
		actionRuntime,
		actionScope: view.actionScope,
		afterMenu: view.afterMenu,
		areas: areaCommands,
		changeAreas,
		changes: () => fileBar.gitSession?.changes ?? null,
		coverTerminal: view.coverTerminal,
		elsewhere: tabElsewhere,
		fileBarOverContent: fileBar.overlay !== null,
		fileBarShown: fileBar.toggle.shown,
		fileOpened: fileBar.fileOpened,
		floatingFrame: view.floatingFrame,
		floatingWindows: view.floatingWindows,
		focusTerminal: view.returnToTerminal,
		focusWindow,
		localFileHost,
		machineOf,
		notifications,
		openFileContent,
		closeContent,
		updateFileContent,
		retargetTabs,
		quickInputSessions: quickInput,
		recordStorage,
		reportActionOutcome: view.reportActionOutcome,
		rootReference: view.shortcutScopeReference,
		runtime: projectWorkspaceRuntime,
		scopedShortcutBindings: fileBarShortcutBindings,
		sessions,
		shortcutLabelForAction,
		shortcutPlatform,
		storage: layoutStorage,
		supplyFocusRegion: view.supplyFocusRegion,
		tabContent: lateTabContent,
		tabMachine,
		tabRows: !view.mobileLayout,
		workspaceId,
		workspaces: view.projectWorkspaceState.workspaces,
	});
	if (editorsShown !== (fileOverlay.host !== null)) setEditorsShown(fileOverlay.host !== null);
	useWorkbenchCommitMessages({ fileOverlay, gitSessions, tabMachine: tabMachineOf });
	useWorkbenchListHovers({
		actionScope: view.actionScope,
		fileOverlay,
		keyboardScopes: view.keyboardScopeRegistry,
	});
	useWorkbenchFileTabPaths({
		actionScope: view.actionScope,
		fileOverlay,
		revealInExplorer: fileBar.revealInExplorer,
		sessions,
		workspaceId,
	});
	const breadcrumbs = useWorkbenchFileBreadcrumbs({
		actionRuntime,
		actionScope: view.actionScope,
		fileOverlay,
		reportActionOutcome: view.reportActionOutcome,
		sessions,
		storage: layoutStorage,
		workspaceId,
	});
	const listFolderImages = useWorkbenchFolderImages({
		actionScope: view.actionScope,
		fileOverlay,
		reportActionOutcome: view.reportActionOutcome,
		sessions,
		workspaceId,
	});
	const gitSession = fileBar.gitSession?.session ?? null;
	useWorkbenchExplorerCreate({
		actionScope: view.actionScope,
		askExplorer: fileBar.askExplorer,
		fileOverlay,
		session: gitSession,
		sessions,
		workspaceId,
	});
	React.useEffect(
		() => (gitSession === null ? undefined : gitSessions.show(gitSession)),
		[gitSession, gitSessions],
	);
	useWorkbenchWatchNotices({
		notifications,
		// A hidden File Bar without editors shows none of its session's files.
		session: fileBar.toggle.shown || editorsShown ? gitSession : null,
		storage: recordStorage,
	});
	const [fileHover] = React.useState(() => new FileHover(window));
	React.useEffect(() => fileHover.end, [fileHover]);
	const terminalFileLinks = useWorkbenchTerminalFileLinks({
		actionScope: view.actionScope,
		fileHover,
		machineOf,
		openFile: fileOverlay.openFile,
		sessions,
		terminalDirectory,
		workspaceId,
	});
	// The terminal whose files the shown tab of the active Workspace shows; null for its own.
	const shownTab = useMemoizedFn((): FileTab | null => {
		const tabs =
			workspaceId === null
				? undefined
				: fileOverlay.peekWorkspace(workspaceId)?.state.getState().tabs;
		return tabs?.tabs.find(({ id }) => id === tabs.activeId) ?? null;
	});
	useWorkbenchFileLinks({
		actionScope: view.actionScope,
		openFile: fileOverlay.openFile,
		sessions,
		shownTab,
		workspaceId,
	});
	// A tab's search editor searches as the Search view does, and writes its results in the language
	// the interface shows by then. A Workspace's search editors share what their boxes held before.
	const readIntl = useMemoizedFn(() => intl);
	const searchEditorsOf = useMemoizedFn((id: string): FileTabSearchEditorFactory => {
		const histories = searchBoxHistories();
		return (input) => {
			if (sessions === null) throw new Error('A search editor opened without file sessions.');
			return new SearchEditor({
				histories,
				hold: sessions.hold(id),
				intl: readIntl,
				openFile: fileOverlay.openFile,
				openTexts: () => openTexts(id),
				search: input.kind === 'search-editor' ? input.search : DEFAULT_SEARCH_EDITOR_CONFIG,
				workspaceId: id,
			});
		};
	});
	const fileTabContents = useWorkbenchFileTabContents({
		searchEditorsOf,
		sessions,
		store: fileOverlay.host?.store ?? null,
		workspaceId,
		workspaces: view.projectWorkspaceState.workspaces,
	});
	// The Explorer's clipboard, undo stacks and the tabs its operations move and close.
	const tabsOf = useMemoizedFn((id: string) => fileOverlay.workspaceTabs(id));
	const contentsOf = useMemoizedFn((...args: Parameters<typeof fileTabContents.peek>) =>
		fileTabContents.peek(...args),
	);
	const leaveText = useMemoizedFn((...args: Parameters<typeof saveQuestion.leaveText>) =>
		saveQuestion.leaveText(...args),
	);
	const filePages = useWorkbenchFilePages({
		actionScope: view.actionScope,
		fileOverlay,
		machineOf,
		openFilePage,
		workspaceId,
	});
	const fileEditors = useWorkbenchFileEditors({
		actionScope: view.actionScope,
		contentsOf,
		fileOverlay,
		filePages,
		leaveText,
		quickInput,
		tabMachine,
		workspaceId,
	});
	const fileOperations = React.useMemo(
		() =>
			new WorkbenchFileOperations({
				contentsOf,
				focusWindow,
				sessions,
				tabMachine: tabMachineOf,
				tabsOf,
			}),
		[contentsOf, focusWindow, sessions, tabMachineOf, tabsOf],
	);
	// A search reads the texts of the tabs that show the files of the machine it searches.
	const openTexts = useMemoizedFn((id: string, searched: string | null = null) => {
		const { store } = tabsOf(id);
		const machine = tabMachine(id, searched);
		return workbenchOpenTexts({
			peek: () => contentsOf(id, store),
			save: (document, resource, held) =>
				saveText({ document, resource, terminal: held, workspaceId: id }),
			shows: (tab) => tab.machine === machine,
			start: () => fileTabContents.of(id, store),
			store,
		});
	});
	const searchViews = useWorkbenchSearchViews(fileBar.search, {
		fileOperations,
		openTexts,
		storage: recordStorage,
		workspaceIds,
	});
	useWorkbenchFindHistory({ projectWorkspaceRuntime, storage: recordStorage, workspaceIds });
	const searchEditors = useWorkbenchSearchEditors({
		actionScope: view.actionScope,
		contentsOf: fileTabContents.of,
		fileOverlay,
		reportActionOutcome: view.reportActionOutcome,
		searchViews,
		sessions,
		workspaceId,
	});
	React.useEffect(() => () => fileOperations.dispose(), [fileOperations]);
	React.useEffect(() => {
		fileOperations.retain(workspaceIds);
	}, [fileOperations, workspaceIds]);
	const { recentFiles, searchFiles, searchGoToLine } = useWorkbenchQuickOpen({
		actionRuntime,
		actionScope: view.actionScope,
		fileOverlay,
		findText: fileBar.findText,
		notifications,
		openExternal,
		openTexts,
		quickInput,
		recordStorage,
		reportActionOutcome: view.reportActionOutcome,
		scopedShortcutBindings: fileBarShortcutBindings,
		searchFilesFromGoToFile: view.searchFilesFromGoToFile,
		sessions,
		shortcutBindings,
		shortcutLabelForAction,
		shortcutPlatform,
		workspaceId,
		workspaceIds,
	});
	const localHistory = useWorkbenchLocalHistory({
		actionRuntime,
		actionScope: view.actionScope,
		contentsOf,
		localFileHost: fileBarLocalFileHost,
		notifications,
		openFile: fileOverlay.openFile,
		questions,
		quickInput,
		recentFiles,
		sessions,
		tabMachine: tabMachineOf,
		tabsOf,
		workspaceId,
	});
	const timelineFollowing = useWorkbenchTimelineFollowing(workspaceId, tabsOf);
	const openEditors = useWorkbenchOpenEditors({
		actionScope: view.actionScope,
		changes: fileBar.gitSession?.changes ?? null,
		contentsOf,
		fileOverlay,
		reportActionOutcome: view.reportActionOutcome,
		shortcutLabelForAction,
		workspaceId,
	});
	const ownViewTabs = useWorkbenchOwnViewTabs({
		actionScope: view.actionScope,
		changes: fileBar.gitSession?.changes ?? null,
		fileOverlay,
		reportActionOutcome: view.reportActionOutcome,
		workspaceId,
	});
	const isGone = useMemoizedFn((id: string) => goneWorkspaces.isGone(id));
	const contentsIn = useMemoizedFn((id: string) => {
		const store = fileOverlay.peekWorkspace(id);
		return store === null ? null : contentsOf(id, store);
	});
	const {
		content: tabContent,
		saveText,
		saves: fileSaves,
	} = useWorkbenchFileSaves({
		actionScope: view.actionScope,
		areas: areaCommands,
		changes: fileBar.gitSession?.changes ?? null,
		contents: fileTabContents.shown,
		contentsOf: contentsIn,
		isGone,
		localFileHost,
		machineOf,
		moved: fileOperations.tabs.moved,
		notifications,
		openFile: fileOverlay.openFile,
		quickInput,
		recordStorage,
		sessions,
		showIn,
		storage: layoutStorage,
		typedRuntime: fileOverlay.typedRuntime,
		workspaceId,
		workspaceIds,
		workspaceTabs: tabsOf,
	});
	const textFiles = useWorkbenchTextFiles({
		actionScope: view.actionScope,
		contentsOf: fileTabContents.of,
		openFile: fileOverlay.openFile,
		saveText,
		sessions,
		tabMachine: tabMachineOf,
		tabsOf,
	});
	const unsavedFiles = useWorkbenchUnsavedFiles({
		fileOperations,
		save: tabContent.save,
		workspaceId,
	});
	const listUnsaved = useMemoizedFn(() =>
		listUnsavedFiles(fileOverlay.unsavedTabs, contentsOf, intl),
	);
	const dropWorkspace = useMemoizedFn((id: string) => {
		fileTabContents.drop(id);
		fileOverlay.dropWorkspace(id);
	});
	const goneWorkspaces = useWorkbenchGoneWorkspaces({
		drop: dropWorkspace,
		notifications,
		saves: fileSaves,
		subscribeTabs: fileOverlay.subscribeTabs,
		unsavedFiles: listUnsaved,
		unsavedTabs: fileOverlay.unsavedTabs,
		workspaces: view.projectWorkspaceState.workspaces,
	});
	const saveQuestion = useWorkbenchSaveQuestion({
		nameWebPages,
		operations: fileOperations,
		questions,
		quit: desktopFileHost?.quit,
		saves: fileSaves,
		subscribeTabs: fileOverlay.subscribeTabs,
		unsavedFiles: listUnsaved,
		unsavedTabs: fileOverlay.unsavedTabs,
	});
	// A close or a move of this window that a page refused asks here whether to leave it.
	const { leavePages } = saveQuestion;
	React.useLayoutEffect(
		() => projectWorkspaceRuntime.bindPageLeaveQuestion(leavePages),
		[leavePages, projectWorkspaceRuntime],
	);
	useWorkbenchHeldEdits({
		contentsOf,
		edits: heldEdits,
		goneWorkspaces,
		machineOf,
		startContents: fileTabContents.of,
		unsavedTabs: fileOverlay.unsavedTabs,
		workspaceTabs: tabsOf,
	});
	useWorkbenchSearchUndo({
		actionScope: view.actionScope,
		contents: fileTabContents.shown,
		fileOperations,
		notifications,
		questions,
		typedRuntime: fileOverlay.typedRuntime,
		workspaceId,
	});
	const markdownLinks = useWorkbenchMarkdownLinks({
		openExternal,
		revealInExplorer: fileBar.revealInExplorer,
		sessions,
		workspaceId,
	});
	const codeEditor = useWorkbenchCodeEditor({
		actionRuntime,
		actionScope: view.actionScope,
		heldLabels: configuredCommandKeys.heldLabels,
		markdownLinks,
		notifications,
		quickInput,
		reportActionOutcome: view.reportActionOutcome,
		shortcutBindings,
		shortcutLabelForAction,
		shortcutPlatform,
		storage: layoutStorage,
	});
	const workspaceMenu = useWorkbenchWorkspaceFileBarMenu({
		actionRuntime,
		actionScope: view.actionScope,
		activeWorkspaceId: workspaceId,
		fileBarSession: (fileBar.column ?? fileBar.overlay)?.session ?? null,
		graphs: sessions?.capabilities.has('files-graph') === true,
		reportActionOutcome: view.reportActionOutcome,
	});
	const renderBlame = useWorkbenchBlame({
		actionRuntime,
		gitSession: fileBar.gitSession,
		openExternal,
		view,
	});
	const replacePreviews = useMemoizedFn((id: string) => fileOperations.previews(id));
	const terminalFolders = useMemoizedFn(
		async ({ machine, workspaceId: id }: FileWorkspaceSession) => {
			const standing = await terminalsOn(id, machine);
			return standing.map(({ folder }) => folder);
		},
	);
	const worktrees = useWorkbenchSourceControlWorktrees({
		notifications: sourceControlNotifications,
		projectWorkspaceRuntime,
		view,
	});
	const {
		goTo: goToInGitGraph,
		renderGitGraph,
		setAgents: setGitGraphAgents,
	} = useWorkbenchGitGraphs({
		actionRuntime,
		fileOverlay,
		gitSessions,
		layoutStorage,
		machineOf,
		notifications: sourceControlNotifications,
		openExternal,
		otherMachines,
		recordStorage,
		repositories: fileBar.gitSession?.repositories ?? null,
		shortcutPlatform,
		unsavedFiles,
		view,
		workspaceId,
		worktrees,
	});
	const openGitGraphIn = useWorkbenchOpenGitGraph({
		actionScope: view.actionScope,
		fileOverlay,
		goTo: goToInGitGraph,
		machineOf,
		notifications,
		quickInput,
		reportActionOutcome: view.reportActionOutcome,
		sessions,
		showSourceControl,
		storage: recordStorage,
		tabMachine,
		terminal,
		workspaceId,
	});
	useWorkbenchSettingsFile({
		actionScope: view.actionScope,
		fileOverlay,
		machineOf,
		projectWorkspaceRuntime,
		registrationScope: hostActionScope,
		sessions,
		showIn,
		userSettings,
		workspaceId,
		workspaces: view.projectWorkspaceState.workspaces,
	});
	const showInWorkspace = useWorkbenchShowIn({
		activateWorkspace: view.activateWorkspace,
		workspaceId,
	});
	return {
		breadcrumbs,
		codeEditor,
		downloads,
		fileBar,
		fileEditors,
		fileHover,
		FileHoverCard,
		fileOperations,
		fileOverlay,
		fileTabContents: fileTabContents.shown,
		gitSessions,
		leaveWorkspaces: saveQuestion.leaveWorkspaces,
		listFolderImages,
		localFileHost: fileBarLocalFileHost,
		localHistory,
		MachineDeleted: WorkbenchFileBarMachineDeleted,
		NotificationCards: WorkbenchNotificationCards,
		notifications,
		openEditors,
		openGitGraphIn,
		ownViewTabs,
		terminalFileLinks,
		QuestionDialog: WorkbenchQuestionDialog,
		questions,
		quickInput,
		readFileContentIcon,
		QuickInputSurface: WorkbenchQuickInputSurface,
		recordStorage,
		renderBlame,
		renderGitGraph,
		replacePreviews,
		saveQuestion: saveQuestion.question,
		searchEditors,
		searchFiles,
		searchGoToLine,
		searchViews,
		setGitGraphAgents,
		sourceControlNotifications,
		terminalFolders,
		terminalPathDrops,
		terminals,
		terminalSelections,
		textFiles,
		timelineFollowing,
		unsavedFiles,
		workspaceMenu,
		worktrees,
	};
}
