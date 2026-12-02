import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarTerminals } from '../../file-bar';
import type { FileTabContentPort, FileTabSearchEditorFactory } from '../../file-overlay';
import {
	DEFAULT_SEARCH_EDITOR_CONFIG,
	searchBoxHistories,
	SearchEditor,
	type TextSearchSeed,
} from '../../file-search';
import {
	FileSessionRegistry,
	type DesktopHeldEdit,
	type FileRecordStorage,
} from '../../file-session';
import { WorkbenchNotificationCards } from '../components/workbench-notification-cards/WorkbenchNotificationCards';
import { useWorkbenchNotificationQueue } from '../components/workbench-notification-cards/hooks/useWorkbenchNotificationQueue';
import { WorkbenchQuestions } from '../components/workbench-question-dialog/model/WorkbenchQuestions';
import { WorkbenchQuestionDialog } from '../components/workbench-question-dialog/WorkbenchQuestionDialog';
import { WorkbenchQuickInputSurface } from '../components/workbench-search-surface/components/workbench-quick-input-surface/WorkbenchQuickInputSurface';
import { useWorkbenchQuickInputSessions } from '../components/workbench-search-surface/hooks/useWorkbenchQuickInputSessions';
import { resolveActiveTerminalPresentationId } from '../utils/resolveActiveTerminalPresentationId';
import { useWorkbenchBlame } from './useWorkbenchBlame';
import { useWorkbenchCodeEditor } from './useWorkbenchCodeEditor';
import { useWorkbenchCommitMessages } from './useWorkbenchCommitMessages';
import { useWorkbenchEditsElsewhere } from './useWorkbenchEditsElsewhere';
import { useWorkbenchExplorerCreate } from './useWorkbenchExplorerCreate';
import { useWorkbenchFileBar } from './useWorkbenchFileBar';
import { useWorkbenchFileBreadcrumbs } from './useWorkbenchFileBreadcrumbs';
import { useWorkbenchFileEditors } from './useWorkbenchFileEditors';
import { useWorkbenchFileLinks } from './useWorkbenchFileLinks';
import { useWorkbenchFileOverlay } from './useWorkbenchFileOverlay';
import { useWorkbenchFileSaves } from './useWorkbenchFileSaves';
import { useWorkbenchFileTabContents } from './useWorkbenchFileTabContents';
import { useWorkbenchFileTabPaths } from './useWorkbenchFileTabPaths';
import { useWorkbenchFindHistory } from './useWorkbenchFindHistory';
import { useWorkbenchGoneWorkspaces } from './useWorkbenchGoneWorkspaces';
import { useWorkbenchHeldEdits } from './useWorkbenchHeldEdits';
import { useWorkbenchListHovers } from './useWorkbenchListHovers';
import { useWorkbenchLocalHistory } from './useWorkbenchLocalHistory';
import { useWorkbenchMarkdownLinks } from './useWorkbenchMarkdownLinks';
import { useWorkbenchOpenEditors } from './useWorkbenchOpenEditors';
import { useWorkbenchQuickOpen } from './useWorkbenchQuickOpen';
import { useWorkbenchSaveQuestion } from './useWorkbenchSaveQuestion';
import { useWorkbenchSearchEditors } from './useWorkbenchSearchEditors';
import { useWorkbenchSearchUndo } from './useWorkbenchSearchUndo';
import { useWorkbenchSearchViews } from './useWorkbenchSearchViews';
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

const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * Everything of the File Bar a Workbench shows: the File Bar itself, each Workspace's file overlay
 * and its editors, the file sessions they share with terminal file links and Quick Open, drops of
 * files on terminals, the quick input and the notification cards.
 */
export function useWorkbenchFileBarHost({
	actionRuntime,
	configuredCommandHeldLabels,
	desktopFileHost,
	fileSessionPort,
	layoutStorage,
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
	// The Client's file sessions, one per Workspace, which the File Bar's views, the overlay's tabs and
	// terminal file links share.
	const sessions = React.useMemo(
		() => (fileSessionPort === undefined ? null : new FileSessionRegistry(fileSessionPort)),
		[fileSessionPort],
	);
	const gitSessions = React.useMemo(() => new WorkbenchGitSessions(sessions), [sessions]);
	// What the device keeps of a Workspace goes by the Session and the machine that hold it.
	const recordStorage = React.useMemo<FileRecordStorage | undefined>(() => {
		const scope = fileSessionPort?.scope ?? null;
		if (layoutStorage === undefined || scope === null) return undefined;
		return {
			getItem: (key) => layoutStorage.getItem(key),
			scope,
			setItem: (key, value) => layoutStorage.setItem(key, value),
		};
	}, [fileSessionPort, layoutStorage]);
	// The File Bar's row controls first take the full tier of the overlay below off the File Bar; the
	// overlay needs the File Bar's side, so it is built after the File Bar.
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
	});
	// The overlay, which is built after the File Bar, shows editors that Source Control serves too.
	const [editorsShown, setEditorsShown] = React.useState(false);
	const fileBar = useWorkbenchFileBar({
		actionRuntime,
		actionScope: view.actionScope,
		closeSurfacesOverContent: view.closeSurfacesOverContent,
		editorsShown,
		focusTerminal: view.returnToTerminal,
		gitSessions,
		goToSearchEditorMatch,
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
		shortcutPlatform,
		storage: layoutStorage,
		supplyFocusRegion: view.supplyFocusRegion,
		surfacesOverContent:
			tabListShown || view.sidebarPresentation === 'overlay' || view.sidebarPresentation === 'fill',
		uncoverViews: uncoverFileBarViews,
		userSettings,
		workspaceId,
	});
	// The scrim covers the terminal a press on it gives the keys to, so files dropped there go to it.
	const currentTerminal = useMemoizedFn(() =>
		resolveActiveTerminalPresentationId(projectWorkspaceRuntime),
	);
	// The Explorer's terminal commands: Insert Path into Terminal types into the current terminal as a
	// drop on the scrim does, and Open in Integrated Terminal opens a Tab as New Tab does.
	const terminals = React.useMemo<FileBarTerminals>(
		() => ({
			insertPaths: (context, paths) =>
				terminalPathDrops.insertIntoCurrentTerminal(currentTerminal, paths, context.source),
			insertPathsAvailability: (paths) =>
				terminalPathDrops.currentTerminalAvailability(currentTerminal, paths),
			openTab: view.openTerminalTab,
		}),
		[currentTerminal, terminalPathDrops, view.openTerminalTab],
	);
	const fileBarShortcutBindings =
		scopedShortcutBindings ?? defaultWorkbenchScopedShortcutBindings(shortcutPlatform);
	const localFileHost = desktopFileHost?.local ?? null;
	const heldEdits = desktopFileHost?.edits;
	const editsWaitElsewhere = (): boolean => (heldEdits?.elsewhere().length ?? 0) > 0;
	const unsavedElsewhere = React.useSyncExternalStore(
		heldEdits?.subscribe ?? subscribeToNothing,
		editsWaitElsewhere,
		editsWaitElsewhere,
	);
	const focusWindow = useMemoizedFn(() => {
		if (desktopFileHost === undefined) window.focus();
		else desktopFileHost.focusWindow();
	});
	const place = useMemoizedFn(() => fileBar.gitSession?.changes?.place() ?? null);
	const fileOverlay = useWorkbenchFileOverlay({
		actionRuntime,
		actionScope: view.actionScope,
		changes: () => fileBar.gitSession?.changes ?? null,
		coverTerminal: view.coverTerminal,
		currentTerminal,
		fileBarDocked: fileBar.column !== null,
		fileBarPosition: fileBar.position,
		fileBarShown: fileBar.toggle.shown,
		fileOpened: fileBar.fileOpened,
		focusTerminal: view.returnToTerminal,
		focusWindow,
		localFileHost,
		notifications,
		quickInputSessions: quickInput,
		recordStorage,
		reportActionOutcome: view.reportActionOutcome,
		rootReference: view.shortcutScopeReference,
		scopedShortcutBindings: fileBarShortcutBindings,
		sessions,
		shortcutLabelForAction,
		shortcutPlatform,
		sidebarDocked: view.sidebarPresentation === 'docked',
		storage: layoutStorage,
		supplyFocusRegion: view.supplyFocusRegion,
		tabContent: lateTabContent,
		terminalContext: view.terminalContext,
		terminalPathDrops,
		unsavedElsewhere,
		workspaceId,
		workspaces: view.projectWorkspaceState.workspaces,
	});
	if (editorsShown !== (fileOverlay.host !== null)) setEditorsShown(fileOverlay.host !== null);
	useWorkbenchCommitMessages({ fileOverlay, gitSessions });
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
		place,
		reportActionOutcome: view.reportActionOutcome,
		sessions,
		storage: layoutStorage,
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
		// A hidden File Bar without editors keeps its session for the count badge alone.
		session: fileBar.toggle.shown || editorsShown ? gitSession : null,
		storage: recordStorage,
	});
	const openTerminalFile = useWorkbenchTerminalFileLinks({
		actionScope: view.actionScope,
		openFile: fileOverlay.openFile,
		sessions,
		terminalDirectory,
		workspaceId,
	});
	useWorkbenchFileLinks({
		actionScope: view.actionScope,
		openFile: fileOverlay.openFile,
		sessions,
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
	const fileEditors = useWorkbenchFileEditors({
		actionScope: view.actionScope,
		contentsOf,
		fileOverlay,
		leaveText,
		quickInput,
		workspaceId,
	});
	const downloads = desktopFileHost?.downloads ?? null;
	const fileOperations = React.useMemo(
		() => new WorkbenchFileOperations({ contentsOf, downloads, focusWindow, sessions, tabsOf }),
		[contentsOf, downloads, focusWindow, sessions, tabsOf],
	);
	const openTexts = useMemoizedFn((id: string) => {
		const { store } = tabsOf(id);
		return workbenchOpenTexts({
			peek: () => contentsOf(id, store),
			save: (document, resource) => saveText({ document, resource, workspaceId: id }),
			start: () => fileTabContents.of(id, store),
			store,
		});
	});
	const workspaceIds = React.useMemo(
		() => new Set(view.projectWorkspaceState.workspaces.map(({ id }) => id)),
		[view.projectWorkspaceState.workspaces],
	);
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
	const { recentFiles } = useWorkbenchQuickOpen({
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
		localFileHost,
		notifications,
		openFile: fileOverlay.openFile,
		questions,
		quickInput,
		recentFiles,
		sessions,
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
		changes: fileBar.gitSession?.changes ?? null,
		contents: fileTabContents.shown,
		contentsOf: contentsIn,
		isGone,
		localFileHost,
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
	});
	const textFiles = useWorkbenchTextFiles({
		actionScope: view.actionScope,
		contentsOf: fileTabContents.of,
		openFile: fileOverlay.openFile,
		saveText,
		sessions,
		tabsOf,
	});
	const unsavedFiles = useWorkbenchUnsavedFiles({
		fileOperations,
		save: tabContent.save,
		tabsOf,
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
	const openAsNew = useMemoizedFn((held: readonly DesktopHeldEdit[]): boolean => {
		const contents =
			workspaceId === null ? null : fileTabContents.of(workspaceId, tabsOf(workspaceId).store);
		for (const { edit } of held) contents?.restoreAsNew(edit);
		return contents !== null;
	});
	const editsElsewhere = useWorkbenchEditsElsewhere({
		edits: heldEdits,
		notifications,
		openAsNew,
		otherMachines,
	});
	const saveQuestion = useWorkbenchSaveQuestion({
		edits: heldEdits,
		elsewhere: editsElsewhere,
		operations: fileOperations,
		questions,
		quit: desktopFileHost?.quit,
		saves: fileSaves,
		subscribeTabs: fileOverlay.subscribeTabs,
		unsavedFiles: listUnsaved,
		unsavedTabs: fileOverlay.unsavedTabs,
	});
	useWorkbenchHeldEdits({
		contentsOf,
		edits: heldEdits,
		goneWorkspaces,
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
		heldLabels: configuredCommandHeldLabels,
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
		reportActionOutcome: view.reportActionOutcome,
	});
	const renderBlame = useWorkbenchBlame({
		actionRuntime,
		gitSession: fileBar.gitSession,
		openExternal,
		view,
	});
	const replacePreviews = useMemoizedFn((id: string) => fileOperations.previews(id));
	const worktrees = useWorkbenchSourceControlWorktrees({
		notifications: sourceControlNotifications,
		projectWorkspaceRuntime,
		view,
	});
	const showInWorkspace = useWorkbenchShowIn({
		activateWorkspace: view.activateWorkspace,
		workspaceId,
	});
	return {
		breadcrumbs,
		codeEditor,
		fileBar,
		fileEditors,
		fileOperations,
		fileOverlay,
		fileTabContents: fileTabContents.shown,
		gitSessions,
		leaveWorkspaces: saveQuestion.leaveWorkspaces,
		localFileHost,
		localHistory,
		NotificationCards: WorkbenchNotificationCards,
		notifications,
		openEditors,
		openTerminalFile,
		QuestionDialog: WorkbenchQuestionDialog,
		questions,
		quickInput,
		QuickInputSurface: WorkbenchQuickInputSurface,
		recordStorage,
		renderBlame,
		replacePreviews,
		saveQuestion: saveQuestion.question,
		searchEditors,
		searchViews,
		sourceControlNotifications,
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
