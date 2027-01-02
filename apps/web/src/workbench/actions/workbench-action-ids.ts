import type { ActionInputValidation, ActionSignature } from '@orchbee/actions';
import { z } from 'zod';
import {
	TerminalPresentationIdSchema,
	UserLaunchProfileSchema,
	WorkbenchAgentStartProviderSchema,
	WorkbenchLabelSchema,
	WorkbenchWebContentFileUrlSchema,
	type TerminalPresentationId,
	type UserLaunchProfile,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import type { ExplorerCreateActionCatalog } from '../../file-explorer-actions';
import type { FileOverlayActionCatalog, FileTabSelection } from '../../file-overlay';
import type { SearchEditorOpenActionCatalog } from '../../file-search-actions';
import type { GitGraphActionCatalog } from '../../git-graph-actions';
import type { WorkbenchSidebarScope } from '../../project-workspace';
import type { PanelFocusPosition } from '../components/workbench-panel-workspace/model/resolvePanelFocusByPosition';
import { isWorkbenchWorktreeFailureCause } from '../model/workbench-worktree-failure';
import {
	WORKBENCH_AGENT_START_PLACES,
	type WorkbenchAgentStartConversation,
	type WorkbenchAgentStartInput,
} from '../types/workbench-agent-start';
import type { WorkbenchAgentConfirmationAnswer } from '../types/workbench-agent-confirmations';
import { WORKBENCH_SEARCH_FILTERS, type WorkbenchSearchFilter } from '../types/workbench-search';
import type { WorkbenchProjectCreationReceipt } from '../types/workbench-project-folder-acquisition';
import type { WorkbenchWorktreeFailureCause } from '../types/workbench-worktrees';
import type {
	WorkbenchAreaDestination,
	WorkbenchAreaReference,
	WorkbenchContentDestination,
	WorkbenchTabDestination,
} from '../types/workbench-authority';
import type { WorkbenchProcessesView } from '../types/workbench-processes';
import type { WorkbenchWebContentProfileChoice } from '../types/workbench-web-contents';
import type { WorkbenchWebPageLogins, WorkbenchWebPagePicked } from '../types/workbench-web-pages';

export const WORKBENCH_ACTION_IDS = {
	chooseAgentConfirmation: 'workbench.agent.confirmation.choose',
	navigateAgent: 'workbench.agent.navigate',
	activateWorkspace: 'workbench.workspace.activate',
	createProject: 'workbench.project.create',
	newProject: 'workbench.project.new',
	createTerminal: 'workbench.terminal.create',
	createTerminalInCurrentDirectory: 'workbench.terminal.create-current-directory',
	decreaseTerminalFontSize: 'workbench.terminal.font-size.decrease',
	createWorkspace: 'workbench.workspace.create',
	setWorkspaceProject: 'workbench.workspace.set-project',
	setWorkspaceMachine: 'workbench.workspace.set-machine',
	setTabMachine: 'workbench.tab.set-machine',
	setTerminalMachine: 'workbench.panel.terminal.set-machine',
	setTerminalMachineConfirmed: 'workbench.panel.terminal.set-machine-confirmed',
	createWorkspaceProject: 'workbench.workspace.create-project',
	closeProjectWorkspaces: 'workbench.project.close-all',
	closeWorkspaceConfirmed: 'workbench.workspace.close-confirmed',
	closeTabConfirmed: 'workbench.tab.close-confirmed',
	closeTabSet: 'workbench.tab.set.close',
	closeFloatingArea: 'workbench.floating.close',
	floatPanel: 'workbench.panel.float',
	movePanelToNewTab: 'workbench.panel.move-to-new-tab',
	movePanelToTab: 'workbench.panel.move-to-tab',
	mergeFloatingArea: 'workbench.floating.merge',
	moveActiveContent: 'workbench.panel.content.move',
	moveContent: 'workbench.panel.content.move-to',
	moveActiveTab: 'workbench.tab.move',
	relocateTab: 'workbench.tab.relocate',
	closeArea: 'workbench.area.close',
	mergeArea: 'workbench.area.merge',
	relocateArea: 'workbench.area.relocate',
	resizeAreaSplit: 'workbench.area.split.resize',
	toggleMaximizeArea: 'workbench.area.maximize.toggle',
	clearBrowserProfileSignIns: 'workbench.browser-profile.sign-ins.clear',
	clearBrowserProfileSignInsConfirmed: 'workbench.browser-profile.sign-ins.clear-confirmed',
	closeWebPageDebugConnection: 'workbench.web-page.debug-connection.close',
	copyWebPageReference: 'workbench.web-page.reference.copy',
	copyWebPageUrl: 'workbench.web-page.copy-url',
	createBrowserProfile: 'workbench.browser-profile.create',
	createWebPage: 'workbench.web-page.create',
	deleteBrowserProfile: 'workbench.browser-profile.delete',
	goBackWebPage: 'workbench.web-page.go-back',
	goForwardWebPage: 'workbench.web-page.go-forward',
	openWebPageInSystemBrowser: 'workbench.web-page.open-in-system-browser',
	openProcessesPage: 'workbench.processes-page.open',
	turnProcessesPage: 'workbench.processes-page.turn',
	openUsagePage: 'workbench.usage-page.open',
	openService: 'workbench.service.open',
	openServiceInPage: 'workbench.service.open-in-page',
	openServiceInSystemBrowser: 'workbench.service.open-in-system-browser',
	copyServiceAddress: 'workbench.service.copy-address',
	stopService: 'workbench.service.stop',
	forwardPort: 'workbench.port.forward',
	stopForwardingPort: 'workbench.port.stop-forwarding',
	copyProcessCommand: 'workbench.process.copy-command',
	endProcess: 'workbench.process.end',
	reloadWebPage: 'workbench.web-page.reload',
	resetWebPageZoom: 'workbench.web-page.zoom.reset',
	sendWebPageReference: 'workbench.web-page.reference.send',
	setWebPageMachine: 'workbench.web-page.set-machine',
	setWebPageProfile: 'workbench.web-page.set-profile',
	stopWebPage: 'workbench.web-page.stop',
	toggleWebPageDevTools: 'workbench.web-page.devtools.toggle',
	zoomInWebPage: 'workbench.web-page.zoom.in',
	zoomOutWebPage: 'workbench.web-page.zoom.out',
	closePanelTarget: 'workbench.panel.target.close',
	closePanelTargetConfirmed: 'workbench.panel.target.close-confirmed',
	closeChildTerminalTarget: 'workbench.panel.child-terminal.target.close',
	closeChildTerminalTargetConfirmed: 'workbench.panel.child-terminal.target.close-confirmed',
	closeContentTarget: 'workbench.panel.content.target.close',
	closeContentTargetConfirmed: 'workbench.panel.content.target.close-confirmed',
	deleteWorkspace: 'workbench.workspace.delete',
	equalizeActivePanels: 'workbench.panel.active.equalize',
	toggleActiveAgentPanelView: 'workbench.panel.active.agent-view.toggle',
	focusActiveTerminal: 'workbench.focus.active-terminal',
	focusActivePanelDown: 'workbench.panel.active.focus-down',
	focusActivePanelLeft: 'workbench.panel.active.focus-left',
	focusActivePanelByPosition: 'workbench.panel.active.focus-by-position',
	focusActivePanelNext: 'workbench.panel.active.focus-next',
	focusActivePanelPrevious: 'workbench.panel.active.focus-previous',
	focusActivePanelRight: 'workbench.panel.active.focus-right',
	focusActivePanelUp: 'workbench.panel.active.focus-up',
	focusActivePanelVisible: 'workbench.panel.active.focus-visible',
	focusFileBar: 'workbench.file-bar.focus',
	focusLastPanel: 'workbench.panel.focus-last',
	focusNextRegion: 'workbench.focus.next-region',
	focusOpenEditors: 'workbench.file-bar.focus-open-editors',
	focusPreviousRegion: 'workbench.focus.previous-region',
	focusSidebar: 'workbench.focus.sidebar',
	focusTabStrip: 'workbench.focus.tab-strip',
	increaseTerminalFontSize: 'workbench.terminal.font-size.increase',
	openAgentStart: 'workbench.agent.start',
	startAgent: 'workbench.agent.start-provider',
	startAgentInTerminal: 'workbench.agent.start-in-terminal',
	openSearch: 'workbench.search.open',
	openSettings: 'workbench.settings.open',
	openSetting: 'workbench.settings.open-setting',
	openSettingsFile: 'workbench.settings.open-file',
	openShortcuts: 'workbench.shortcuts.open',
	updateClient: 'workbench.client.update',
	starRepository: 'workbench.repository.star',
	removeProject: 'workbench.project.dissolve',
	resetTerminalFontSize: 'workbench.terminal.font-size.reset',
	resizeActivePanelDown: 'workbench.panel.active.resize-down',
	resizeActivePanelLeft: 'workbench.panel.active.resize-left',
	resizeActivePanelRight: 'workbench.panel.active.resize-right',
	resizeActivePanelUp: 'workbench.panel.active.resize-up',
	renameProject: 'workbench.project.rename',
	reorderProject: 'workbench.project.reorder',
	reorderWorkspace: 'workbench.workspace.reorder',
	moveActiveTabBackward: 'workbench.tab.active.move-backward',
	moveActiveTabForward: 'workbench.tab.active.move-forward',
	closeActiveTab: 'workbench.tab.active.close',
	closeTabsAfterActive: 'workbench.tab.active.close-after',
	createTabAfterActive: 'workbench.tab.active.create-after',
	duplicateActiveTabs: 'workbench.tab.active.duplicate',
	moveActivePanelDown: 'workbench.panel.active.move-down',
	moveActivePanelLeft: 'workbench.panel.active.move-left',
	moveActivePanelRight: 'workbench.panel.active.move-right',
	moveActivePanelUp: 'workbench.panel.active.move-up',
	moveFileBarLeft: 'workbench.file-bar.move-left',
	moveFileBarRight: 'workbench.file-bar.move-right',
	setTabTitle: 'workbench.tab.title.set',
	renamePanel: 'workbench.panel.rename',
	selectNextTab: 'workbench.tab.select-next',
	selectPreviousTab: 'workbench.tab.select-previous',
	selectTabByPosition: 'workbench.tab.select-by-position',
	showExplorer: 'workbench.file-bar.show-explorer',
	showListHover: 'workbench.list.show-hover',
	showSearch: 'workbench.file-bar.show-search',
	showSourceControl: 'workbench.file-bar.show-source-control',
	switchSession: 'workbench.session.switch',
	closeActiveTerminal: 'workbench.terminal.active.close',
	createChildTerminal: 'workbench.panel.child-terminal.create',
	selectNextChildTerminal: 'workbench.panel.child-terminal.select-next',
	selectPreviousChildTerminal: 'workbench.panel.child-terminal.select-previous',
	toggleChildTerminal: 'workbench.panel.child-terminal.toggle',
	splitActivePanelAbove: 'workbench.panel.active.split-above',
	splitActivePanelBelow: 'workbench.panel.active.split-below',
	splitActivePanelLeft: 'workbench.panel.active.split-left',
	splitActivePanelRight: 'workbench.panel.active.split-right',
	swapActivePanelVisible: 'workbench.panel.active.swap-visible',
	toggleActivePanelMaximization: 'workbench.panel.active.maximization.toggle',
	toggleFileBar: 'workbench.file-bar.toggle',
	toggleFileBarPosition: 'workbench.file-bar.toggle-position',
	toggleFileOverlayFull: 'file-overlay.tier.toggle-full',
	toggleFileOverlayPreviewTabs: 'file-overlay.preview-tabs.toggle',
	acceptFileOverlayLocalChanges: 'file-overlay.conflict.accept-local',
	revertFileOverlayLocalChanges: 'file-overlay.conflict.revert-local',
	closeFileOverlay: 'file-overlay.overlay.close',
	closeAllFileOverlayTabs: 'file-overlay.tab.close-all',
	closeFileOverlayTab: 'file-overlay.tab.close',
	closeFileOverlayTabsToTheRight: 'file-overlay.tab.close-right',
	closeOtherFileOverlayTabs: 'file-overlay.tab.close-others',
	closeSavedFileOverlayTabs: 'file-overlay.tab.close-saved',
	compareFileOverlayTabWithSaved: 'file-overlay.tab.compare-with-saved',
	compareFileOverlayTabWithSelected: 'file-overlay.tab.compare-with-selected',
	compareSelectedFileOverlayTabs: 'file-overlay.tab.compare-selected',
	copyFileOverlayTabPath: 'file-overlay.tab.copy-path',
	copyFileOverlayTabRelativePath: 'file-overlay.tab.copy-relative-path',
	goBackInFileOverlay: 'file-overlay.history.back',
	goForwardInFileOverlay: 'file-overlay.history.forward',
	goToLastEditInFileOverlay: 'file-overlay.history.last-edit',
	keepFileOverlayTab: 'file-overlay.tab.keep',
	moveFileOverlayTab: 'file-overlay.tab.move',
	moveFileOverlayTabLeft: 'file-overlay.tab.move-left',
	moveFileOverlayTabRight: 'file-overlay.tab.move-right',
	moveFileOverlayTabToEnd: 'file-overlay.tab.move-to-end',
	moveFileOverlayTabToStart: 'file-overlay.tab.move-to-start',
	navigateNextInFileTabPicker: 'file-overlay.tab-picker.navigate-next',
	navigatePreviousInFileTabPicker: 'file-overlay.tab-picker.navigate-previous',
	newUntitledFileOverlayTab: 'file-overlay.tab.new-untitled',
	openFileOverlayTabInBrowser: 'file-overlay.tab.open-in-browser',
	openFileOverlayTabPreview: 'file-overlay.tab.open-preview',
	pinFileOverlayTab: 'file-overlay.tab.pin',
	quickOpenLeastRecentFileOverlayTab: 'file-overlay.tab.quick-open-least-recent',
	quickOpenPreviousFileOverlayTab: 'file-overlay.tab.quick-open-previous',
	reopenFileOverlayTab: 'file-overlay.tab.reopen',
	reopenFileOverlayTabWith: 'file-overlay.tab.reopen-with',
	revealFileOverlayTabInExplorer: 'file-overlay.tab.reveal-in-explorer',
	revealFileOverlayTabInOS: 'file-overlay.tab.reveal-in-os',
	revertFileOverlayTab: 'file-overlay.tab.revert',
	saveAllFileOverlayTabs: 'file-overlay.tab.save-all',
	saveFileOverlayTab: 'file-overlay.tab.save',
	saveFileOverlayTabAs: 'file-overlay.tab.save-as',
	saveFileOverlayTabWithoutFormatting: 'file-overlay.tab.save-without-formatting',
	selectFileOverlayTab: 'file-overlay.tab.select',
	selectFileOverlayTabByPosition: 'file-overlay.tab.select-by-position',
	selectFileOverlayTabForCompare: 'file-overlay.tab.select-for-compare',
	selectLastFileOverlayTab: 'file-overlay.tab.select-last',
	selectNextFileOverlayTab: 'file-overlay.tab.select-next',
	selectPreviousFileOverlayTab: 'file-overlay.tab.select-previous',
	showAllFileOverlayTabs: 'file-overlay.tab.show-all',
	showRecentFileOverlayTabs: 'file-overlay.tab.show-recent',
	unpinFileOverlayTab: 'file-overlay.tab.unpin',
	findInFiles: 'file-search.find-in-files',
	focusNextSearchResult: 'file-search.focus-next-result',
	focusPreviousSearchResult: 'file-search.focus-previous-result',
	replaceInFiles: 'file-search.replace-in-files',
	undoSearchReplace: 'file-search.replace.undo',
	goToFile: 'file-search.quick-open.show',
	navigateNextInQuickOpen: 'file-search.quick-open.navigate-next',
	navigatePreviousInQuickOpen: 'file-search.quick-open.navigate-previous',
	chooseSidebarScope: 'workbench.sidebar.scope.choose',
	toggleProjectExpansion: 'workbench.project.expansion.toggle',
	toggleRecentsExpansion: 'workbench.recents.expansion.toggle',
	toggleSidebar: 'workbench.sidebar.toggle',
	updateWorkspace: 'workbench.workspace.update',
	createWorktree: 'workbench.worktree.create',
	createFocusedPanelWorktree: 'workbench.worktree.active.create',
	openWorktree: 'workbench.worktree.open',
	openFocusedPanelWorktree: 'workbench.worktree.active.open',
	removeWorktree: 'workbench.worktree.remove',
	resumeWorktreeRemoval: 'workbench.worktree.resume-removal',
} as const;

/** The terminal whose Agent is answered for, and the answer. */
export interface WorkbenchAgentConfirmationChooseInput {
	readonly answer: WorkbenchAgentConfirmationAnswer;
	readonly presentationId: TerminalPresentationId;
}

/** The terminal an Agent starts in, which already runs, and the Agent. */
interface WorkbenchTerminalAgentStartInput {
	readonly presentationId: TerminalPresentationId;
	readonly providerId: WorkbenchAgentStartProvider;
}

export interface WorkbenchAgentNavigateInput {
	readonly presentationId: TerminalPresentationId;
	/** Opens a main terminal that runs no Agent, without asking that it runs one. */
	readonly terminal?: true | undefined;
	readonly workspaceId: string;
}

/** Where in the settings file the cursor goes: the place it cannot be read from. */
export interface WorkbenchSettingsFilePlace {
	readonly column: number;
	readonly line: number;
}

/**
 * The setting whose row Settings opens at, by the row's id, or the page of one `repository` in the
 * list that setting is, by the folder of its main checkout.
 */
export interface WorkbenchSettingOpenInput {
	readonly repository?: string | undefined;
	readonly settingId: string;
}

export interface WorkbenchProjectInput {
	readonly projectId: string;
}

interface WorkbenchProjectCreateInput {
	readonly path: string;
}

/** Where a new Project's folder comes from: one that exists, or one created for it. */
export interface WorkbenchProjectNewInput {
	readonly folder: 'existing' | 'new';
}

/** A Workspace, with the folder of the repository to read in place of where the Workspace stands. */
export interface WorkbenchWorktreeCreationInput {
	readonly directory?: string;
	readonly workspaceId: string;
}

/** A checkout the Workspace's menu offered to open, or one of the repository that holds a folder. */
export interface WorkbenchWorktreeCheckoutInput {
	readonly directory?: string;
	readonly path: string;
	readonly workspaceId: string;
}

/** A checkout Git listed where the focused Panel's terminal stands, read for that Panel. */
export interface WorkbenchFocusedPanelWorktreeCheckoutInput {
	readonly panelId: string;
	readonly path: string;
	readonly presentationId: string;
	readonly workspaceId: string;
}

/** The Workspace's own checkout as its menu showed it, which the confirmation repeats. */
export interface WorkbenchWorktreeRemovalInput {
	readonly branch: string | null;
	/** The folder Git was read in, in place of where the Workspace stands. */
	readonly directory?: string;
	readonly path: string;
	readonly terminalCount: number;
	readonly workspaceId: string;
}

/** A removal the authority reported as stopped where it may continue. */
export interface WorkbenchWorktreeResumeInput {
	readonly workspaceId?: string | undefined;
	readonly cause: WorkbenchWorktreeFailureCause;
	readonly operationId: string;
}

/** The Workspace a Worktree command opened. */
export interface WorkbenchWorktreeOpening {
	readonly workspaceId: string;
}

export interface WorkbenchWorkspaceInput {
	readonly workspaceId: string;
}

interface WorkbenchWorkspaceActivationInput extends WorkbenchWorkspaceInput {
	readonly creationReceipt?: WorkbenchProjectCreationReceipt | undefined;
}

/** Nothing for a default Workspace, a Project for a default one in it, or a recorded directory. */
type WorkbenchWorkspaceCreateInput =
	| void
	| { readonly projectId: string }
	| {
			readonly projectId: string;
			readonly path: string;
			/** The machine whose folder `path` is; absent for this computer. */
			readonly machine?: string | undefined;
	  }
	| {
			readonly projectId: string | null;
			readonly directoryId: string;
	  };

interface WorkbenchWorkspaceProjectInput extends WorkbenchWorkspaceInput {
	readonly projectId: string | null;
}
interface WorkbenchWorkspaceProjectCreateInput extends WorkbenchWorkspaceInput {
	readonly name: string;
}

/** Where remote nodes run, the machine a level changes to: `local` for this computer, else a saved machine. */
export interface WorkbenchWorkspaceMachineInput extends WorkbenchWorkspaceInput {
	readonly machine: string;
}

interface WorkbenchTabMachineInput {
	readonly machine: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

export interface WorkbenchTerminalMachineInput {
	readonly machine: string;
	/** The machine's name as its row shows it, which the question before a restart says. */
	readonly machineName: string;
	readonly panelId: string;
	/** The terminal by its Presentation, the Panel's main terminal or a child; absent, the main one. */
	readonly presentationId?: string | undefined;
	readonly tabId: string;
	readonly terminalContextId: string;
}

interface WorkbenchProjectRenameInput extends WorkbenchProjectInput {
	readonly name: string;
}

interface WorkbenchProjectReorderInput extends WorkbenchProjectInput {
	readonly beforeProjectId: string | null;
}

interface WorkbenchWorkspaceUpdateInput extends WorkbenchWorkspaceInput {
	readonly name: string;
}

/** A place in navigation: before a Workspace of `projectId`'s list, or at its end when null. */
interface WorkbenchWorkspaceReorderInput extends WorkbenchWorkspaceInput {
	readonly beforeWorkspaceId: string | null;
	/** The destination Project, or null for the Workspaces outside any Project. */
	readonly projectId: string | null;
}

export type WorkbenchPanelPosition = PanelFocusPosition;

export interface WorkbenchPanelPositionInput {
	readonly position: WorkbenchPanelPosition;
}

export type WorkbenchTabPosition = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** A tab by its place in a row counted from one: the Tab bar's, or the file overlay's tab row. */
export interface WorkbenchTabPositionInput {
	readonly position: WorkbenchTabPosition;
}

/** One or more distinct Tabs of one terminal context, named exactly. */
export type WorkbenchTabSetTargetInput =
	| undefined
	| {
			readonly tabIds: readonly string[];
			readonly terminalContextId: string;
			/**
			 * The whole that closes with every Tab of its context, a docked Area or the floating window,
			 * whose name the close question takes while the set still holds every Tab there.
			 */
			readonly whole?: 'area' | 'floating-window';
	  };

export type WorkbenchTabTitleInput =
	| undefined
	| {
			readonly kind: 'open';
			readonly tabId: string;
			readonly terminalContextId: string;
	  }
	| {
			readonly kind: 'commit';
			readonly tabId: string;
			readonly terminalContextId: string;
			readonly title: string | null;
	  };

/** A Panel named by its location, whichever Workspace shows it. */
export type WorkbenchPanelTargetInput = {
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
};

/** A whole Panel's move to a new Tab of an Area, placed as `WorkbenchContentDestination` says. */
export type WorkbenchPanelNewTabInput = WorkbenchPanelTargetInput & {
	readonly index?: number | undefined;
	readonly targetTerminalContextId: string;
};

/**
 * A whole Panel's move into another Tab, on `direction` of that Tab's Panel `targetPanelId`, or of all
 * its Panels together without one.
 */
export type WorkbenchPanelToTabInput = WorkbenchPanelTargetInput & {
	readonly direction: 'above' | 'below' | 'left' | 'right';
	readonly targetPanelId?: string | undefined;
	readonly targetTabId: string;
	readonly targetTerminalContextId: string;
};

/** One child terminal of a Panel named by its location, whichever Workspace shows it. */
export type WorkbenchChildTerminalTargetInput = WorkbenchPanelTargetInput & {
	readonly presentationId: string;
};

/**
 * One content of a Panel named by its location, whichever Workspace shows it: a file by its own
 * identity, a terminal by its main terminal's Presentation.
 */
export type WorkbenchContentTargetInput = WorkbenchPanelTargetInput & {
	readonly contentId: string;
};

/** A content's move, from where this Client last saw it. */
export type WorkbenchContentMoveInput = WorkbenchContentTargetInput & {
	readonly destination: WorkbenchContentDestination;
};

/**
 * One Tab's move out of its Area of Tabs, or a whole Tab Group's by its group, from where this Client
 * last saw it.
 */
export type WorkbenchTabRelocateInput = {
	readonly destination: WorkbenchTabDestination;
	readonly terminalContextId: string;
} & (
	| { readonly groupId: string; readonly tabId?: undefined }
	| { readonly groupId?: undefined; readonly tabId: string }
);

/** An Area of Tabs whose Tabs join the end of another's, and which then leaves. */
export interface WorkbenchAreaMergeInput {
	readonly targetTerminalContextId: string;
	readonly terminalContextId: string;
}

/** A whole Area of a Workspace, an Area of Tabs or the File Bar, and where it goes. */
export interface WorkbenchAreaRelocateInput {
	readonly area: WorkbenchAreaReference;
	readonly destination: WorkbenchAreaDestination;
	readonly workspaceId: string;
}

/** A new share for the first part of a split of a Workspace's layout, from the one this window saw. */
export interface WorkbenchAreaSplitRatioInput {
	readonly previousRatio: number;
	readonly ratio: number;
	readonly splitId: string;
	readonly workspaceId: string;
}

/** A docked Area of Tabs by its Terminal Context; absent, the one the window's keys act on. */
export type WorkbenchDockedAreaInput = void | { readonly terminalContextId: string };

/** A web page, by its content, in whichever Area of the window it is. */
export interface WorkbenchWebPageInput {
	readonly contentId: string;
}

/** A reference made to an element the person picked in a web page, on one line. */
export interface WorkbenchWebPageReferenceCopyInput {
	readonly reference: string;
}

/** An element the person picked in a web page, for the Agent of the terminal `presentationId`. */
export interface WorkbenchWebPageReferenceSendInput extends WorkbenchWebPageInput {
	readonly picked: WorkbenchWebPagePicked;
	readonly presentationId: string;
}

/**
 * Where a new page opens. Absent, a blank page in a new Tab at the end of the Area the window's keys
 * act on, on its Workspace's machine; in an Area, the same at the end of that Area of Tabs; after a
 * Panel, a blank page in a new Tab right after the Panel's Tab, on that Tab's machine; from a page,
 * an address that page's link or window opens, in a new Tab right after the page's Tab, with its
 * machine and profile, shown unless `background`.
 */
export type WorkbenchWebPageCreateInput =
	| void
	| {
			readonly kind: 'after-panel';
			readonly panelId: string;
			readonly tabId: string;
			readonly terminalContextId: string;
	  }
	| {
			readonly background: boolean;
			readonly contentId: string;
			readonly kind: 'from-page';
			readonly url: string;
	  }
	/** A new Tab at the end of the Area of Tabs, such as the floating window's. */
	| { readonly kind: 'in-area'; readonly terminalContextId: string };

/** A web page and the machine it is to run on: `local` or a saved machine. */
export interface WorkbenchWebPageMachineInput extends WorkbenchWebPageInput {
	readonly machine: string;
}

/** A web page and the profile it is to use: a Temporary one without an instance is a new blank one. */
export interface WorkbenchWebPageProfileInput extends WorkbenchWebPageInput {
	readonly profile: WorkbenchWebContentProfileChoice;
}

/** A page of ports and processes, by its content, and the category to turn it to. */
export interface WorkbenchProcessesPageTurnInput {
	readonly contentId: string;
	readonly view: WorkbenchProcessesView;
}

/** A port of a machine: `local`, or a saved machine. */
export interface WorkbenchPortInput {
	readonly machine: string;
	readonly port: number;
}

/** A process on a machine: its identifier and when it was created, which name no other process. */
export interface WorkbenchProcessInput {
	readonly created: string;
	readonly machine: string;
	readonly pid: number;
}

/** A service in a terminal, by the port it serves and the process that listens on it. */
export interface WorkbenchServiceInput extends WorkbenchPortInput, WorkbenchProcessInput {}

/** A service, and where it opens. */
export interface WorkbenchServiceOpeningInput extends WorkbenchServiceInput {
	/** The Workspace its page opens in, which the window goes to; absent for the one it shows. */
	readonly workspaceId?: string | undefined;
}

/** A service, and the web page that opens it. */
export interface WorkbenchServiceInPageInput extends WorkbenchServiceInput {
	readonly contentId: string;
}

/** A name for a new browser profile of the Session. */
export interface WorkbenchBrowserProfileCreateInput {
	readonly name: string;
}

/** A named browser profile of the Session. */
export interface WorkbenchBrowserProfileInput {
	readonly profileId: string;
}

/** A browser profile whose sign-ins Desktop keeps on this computer. */
export interface WorkbenchBrowserProfileSignInsInput {
	readonly profile: WorkbenchWebPageLogins;
}

/** Such a profile, and the pages that use it which asked before they were left, as Desktop named them. */
export interface WorkbenchBrowserProfileSignInsLeaveInput extends WorkbenchBrowserProfileSignInsInput {
	readonly contentIds: readonly string[];
}

/** The floating window's Area of Tabs, by its Terminal Context. */
export interface WorkbenchFloatingAreaInput {
	readonly terminalContextId: string;
}

/**
 * What an Agent row's Close ends: a main terminal with its child terminals, which is its whole
 * Panel, or one child terminal alone.
 */
export type WorkbenchAgentCloseInput = WorkbenchPanelTargetInput & {
	readonly main: boolean;
	readonly presentationId: string;
};

export type WorkbenchPanelNameInput =
	| undefined
	| {
			readonly kind: 'open';
			readonly panelId: string;
			readonly tabId: string;
			readonly terminalContextId: string;
	  }
	| {
			readonly kind: 'commit';
			readonly panelId: string;
			readonly tabId: string;
			readonly terminalContextId: string;
			readonly presentationId: string;
			readonly title: string;
	  };

export interface WorkbenchTerminalCreateInput {
	readonly directoryId?: string | undefined;
	readonly groupId: string | null;
	readonly index?: number | undefined;
	/** A saved launch profile to start with once, as the authority's Tab creation describes. */
	readonly profile?: UserLaunchProfile | undefined;
	/** The Area of Tabs the Tab joins; absent, the one the keys act on. */
	readonly terminalContextId?: string | undefined;
}

/**
 * A child terminal of a Panel of the active Tab, the focused one without `panelId`, started with a
 * saved launch profile or an Agent as its first command, else with the default launch profile.
 */
export type WorkbenchChildTerminalCreateInput = void | {
	readonly agentStart?: WorkbenchAgentStartProvider | undefined;
	readonly panelId?: string | undefined;
	readonly profile?: UserLaunchProfile | undefined;
};

/** An Agent a created terminal runs first; without it the terminal starts its shell. */
export type WorkbenchAgentStartOption = void | { readonly agentStart: WorkbenchAgentStartProvider };

export interface WorkbenchSearchOpenInput {
	readonly filter: WorkbenchSearchFilter;
}

/** One file overlay tab, named with the Workspace whose overlay holds it. */
export interface WorkbenchFileOverlayTabTargetInput {
	/**
	 * What in a list of the tabs names it: the keys, from which Close Editor spares the sticky tabs, or a
	 * button or menu. Where that closes the active tab, the one shown next takes the keys.
	 */
	readonly list?: 'keys' | 'pointer' | undefined;
	/**
	 * More tabs an Action that acts on several takes after it, whether or not they are selected, as a list
	 * of the tabs names the rows selected in it.
	 */
	readonly others?: readonly string[] | undefined;
	readonly tabId: string;
	/**
	 * Takes the tabs selected with it as well, where it is selected, in an Action that acts on several, as
	 * a tab's menu and buttons do.
	 */
	readonly withSelected?: boolean | undefined;
	readonly workspaceId: string;
}

/** A named file overlay tab, or the active one without input. */
export type WorkbenchFileOverlayTabInput = undefined | WorkbenchFileOverlayTabTargetInput;

/** File overlay tabs and the place in their row that they move to. */
export interface WorkbenchFileOverlayTabMoveInput {
	/** The tab they stand before once moved; null for the row's end. */
	readonly before: string | null;
	readonly tabIds: readonly string[];
	readonly workspaceId: string;
}

/** How a file overlay tab opens from a list of the tabs, as VS Code opens an editor from one. */
interface WorkbenchFileOverlayTabOpening {
	/** Whether the tab takes the keys. */
	readonly focus: boolean;
	/** Whether a preview tab stays open from now on. */
	readonly pinned: boolean;
}

/** A file overlay tab that shows, and what that makes of the tabs selected before it. */
export interface WorkbenchFileOverlayTabSelectInput extends WorkbenchFileOverlayTabTargetInput {
	/** Absent, the tab only shows, and the keys stay where they are. */
	readonly open?: WorkbenchFileOverlayTabOpening | undefined;
	/** Absent, the tab is the only one selected. */
	readonly selection?: FileTabSelection | undefined;
}

/**
 * Where a new file's tab opens: right of the active tab without input, else at the end of a row, the
 * overlay's own or, with `area`, that of the docked Area of Tabs it names by its terminal context.
 */
export type WorkbenchNewUntitledFileInput = void | {
	readonly area?: string | undefined;
	readonly at: 'end';
};

/**
 * The Workbench's Actions, with the file overlay's, those that open a search editor or a Git graph
 * and the Explorer's New File and New Folder, which it registers for the shown Workspace.
 */
export interface WorkbenchActionCatalog
	extends
		ExplorerCreateActionCatalog,
		FileOverlayActionCatalog,
		GitGraphActionCatalog,
		SearchEditorOpenActionCatalog {
	readonly [WORKBENCH_ACTION_IDS.setWorkspaceProject]: ActionSignature<WorkbenchWorkspaceProjectInput>;
	readonly [WORKBENCH_ACTION_IDS.setWorkspaceMachine]: ActionSignature<WorkbenchWorkspaceMachineInput>;
	readonly [WORKBENCH_ACTION_IDS.setTabMachine]: ActionSignature<WorkbenchTabMachineInput>;
	readonly [WORKBENCH_ACTION_IDS.setTerminalMachine]: ActionSignature<WorkbenchTerminalMachineInput>;
	readonly [WORKBENCH_ACTION_IDS.setTerminalMachineConfirmed]: ActionSignature<WorkbenchTerminalMachineInput>;
	readonly [WORKBENCH_ACTION_IDS.createWorkspaceProject]: ActionSignature<WorkbenchWorkspaceProjectCreateInput>;
	readonly [WORKBENCH_ACTION_IDS.closeProjectWorkspaces]: ActionSignature<WorkbenchProjectInput>;
	readonly [WORKBENCH_ACTION_IDS.closeWorkspaceConfirmed]: ActionSignature<WorkbenchWorkspaceInput>;
	readonly [WORKBENCH_ACTION_IDS.closeTabConfirmed]: ActionSignature<WorkbenchTabSetTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.closeTabSet]: ActionSignature<WorkbenchTabSetTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.closePanelTarget]: ActionSignature<WorkbenchPanelTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.closePanelTargetConfirmed]: ActionSignature<WorkbenchPanelTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.closeChildTerminalTarget]: ActionSignature<WorkbenchChildTerminalTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.closeChildTerminalTargetConfirmed]: ActionSignature<WorkbenchChildTerminalTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.closeContentTarget]: ActionSignature<WorkbenchContentTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.closeContentTargetConfirmed]: ActionSignature<WorkbenchContentTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.chooseAgentConfirmation]: ActionSignature<WorkbenchAgentConfirmationChooseInput>;
	readonly [WORKBENCH_ACTION_IDS.navigateAgent]: ActionSignature<WorkbenchAgentNavigateInput>;
	readonly [WORKBENCH_ACTION_IDS.activateWorkspace]: ActionSignature<WorkbenchWorkspaceActivationInput>;
	readonly [WORKBENCH_ACTION_IDS.createProject]: ActionSignature<
		WorkbenchProjectCreateInput,
		WorkbenchProjectCreationReceipt
	>;
	readonly [WORKBENCH_ACTION_IDS.newProject]: ActionSignature<WorkbenchProjectNewInput>;
	readonly [WORKBENCH_ACTION_IDS.createChildTerminal]: ActionSignature<WorkbenchChildTerminalCreateInput>;
	readonly [WORKBENCH_ACTION_IDS.closeFloatingArea]: ActionSignature<WorkbenchFloatingAreaInput>;
	readonly [WORKBENCH_ACTION_IDS.floatPanel]: ActionSignature<WorkbenchPanelTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.movePanelToNewTab]: ActionSignature<WorkbenchPanelNewTabInput>;
	readonly [WORKBENCH_ACTION_IDS.movePanelToTab]: ActionSignature<WorkbenchPanelToTabInput>;
	readonly [WORKBENCH_ACTION_IDS.mergeFloatingArea]: ActionSignature<WorkbenchFloatingAreaInput>;
	readonly [WORKBENCH_ACTION_IDS.moveActiveContent]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveContent]: ActionSignature<WorkbenchContentMoveInput>;
	readonly [WORKBENCH_ACTION_IDS.moveActiveTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.relocateTab]: ActionSignature<WorkbenchTabRelocateInput>;
	readonly [WORKBENCH_ACTION_IDS.closeArea]: ActionSignature<WorkbenchDockedAreaInput>;
	readonly [WORKBENCH_ACTION_IDS.mergeArea]: ActionSignature<WorkbenchAreaMergeInput>;
	readonly [WORKBENCH_ACTION_IDS.relocateArea]: ActionSignature<WorkbenchAreaRelocateInput>;
	readonly [WORKBENCH_ACTION_IDS.resizeAreaSplit]: ActionSignature<WorkbenchAreaSplitRatioInput>;
	readonly [WORKBENCH_ACTION_IDS.toggleMaximizeArea]: ActionSignature<WorkbenchDockedAreaInput>;
	readonly [WORKBENCH_ACTION_IDS.clearBrowserProfileSignIns]: ActionSignature<WorkbenchBrowserProfileSignInsInput>;
	readonly [WORKBENCH_ACTION_IDS.clearBrowserProfileSignInsConfirmed]: ActionSignature<WorkbenchBrowserProfileSignInsLeaveInput>;
	readonly [WORKBENCH_ACTION_IDS.closeWebPageDebugConnection]: ActionSignature<WorkbenchWebPageInput>;
	/** Copies a reference made to an element picked in a page, which may be gone since. */
	readonly [WORKBENCH_ACTION_IDS.copyWebPageReference]: ActionSignature<WorkbenchWebPageReferenceCopyInput>;
	readonly [WORKBENCH_ACTION_IDS.copyWebPageUrl]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.createBrowserProfile]: ActionSignature<
		WorkbenchBrowserProfileCreateInput,
		string
	>;
	readonly [WORKBENCH_ACTION_IDS.createWebPage]: ActionSignature<WorkbenchWebPageCreateInput>;
	readonly [WORKBENCH_ACTION_IDS.deleteBrowserProfile]: ActionSignature<WorkbenchBrowserProfileInput>;
	readonly [WORKBENCH_ACTION_IDS.goBackWebPage]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.goForwardWebPage]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.openWebPageInSystemBrowser]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.openProcessesPage]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.turnProcessesPage]: ActionSignature<WorkbenchProcessesPageTurnInput>;
	readonly [WORKBENCH_ACTION_IDS.openUsagePage]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.openService]: ActionSignature<WorkbenchServiceOpeningInput>;
	readonly [WORKBENCH_ACTION_IDS.openServiceInPage]: ActionSignature<WorkbenchServiceInPageInput>;
	readonly [WORKBENCH_ACTION_IDS.openServiceInSystemBrowser]: ActionSignature<WorkbenchServiceInput>;
	readonly [WORKBENCH_ACTION_IDS.copyServiceAddress]: ActionSignature<WorkbenchServiceInput>;
	readonly [WORKBENCH_ACTION_IDS.stopService]: ActionSignature<WorkbenchServiceInput>;
	readonly [WORKBENCH_ACTION_IDS.forwardPort]: ActionSignature<WorkbenchPortInput>;
	readonly [WORKBENCH_ACTION_IDS.stopForwardingPort]: ActionSignature<WorkbenchPortInput>;
	readonly [WORKBENCH_ACTION_IDS.copyProcessCommand]: ActionSignature<WorkbenchProcessInput>;
	readonly [WORKBENCH_ACTION_IDS.endProcess]: ActionSignature<WorkbenchProcessInput>;
	readonly [WORKBENCH_ACTION_IDS.reloadWebPage]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.resetWebPageZoom]: ActionSignature<WorkbenchWebPageInput>;
	/**
	 * Types a reference to an element picked in a page into an Agent's input, with no Enter, once the
	 * Agent waits there; the keyboard goes with it.
	 */
	readonly [WORKBENCH_ACTION_IDS.sendWebPageReference]: ActionSignature<WorkbenchWebPageReferenceSendInput>;
	readonly [WORKBENCH_ACTION_IDS.setWebPageMachine]: ActionSignature<WorkbenchWebPageMachineInput>;
	readonly [WORKBENCH_ACTION_IDS.setWebPageProfile]: ActionSignature<WorkbenchWebPageProfileInput>;
	readonly [WORKBENCH_ACTION_IDS.stopWebPage]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.toggleWebPageDevTools]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.zoomInWebPage]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.zoomOutWebPage]: ActionSignature<WorkbenchWebPageInput>;
	readonly [WORKBENCH_ACTION_IDS.createTerminal]: ActionSignature<WorkbenchTerminalCreateInput>;
	readonly [WORKBENCH_ACTION_IDS.createTerminalInCurrentDirectory]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.decreaseTerminalFontSize]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.createWorkspace]: ActionSignature<WorkbenchWorkspaceCreateInput>;
	readonly [WORKBENCH_ACTION_IDS.deleteWorkspace]: ActionSignature<WorkbenchWorkspaceInput>;
	readonly [WORKBENCH_ACTION_IDS.equalizeActivePanels]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.toggleActiveAgentPanelView]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusActiveTerminal]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusActivePanelDown]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusActivePanelLeft]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusActivePanelByPosition]: ActionSignature<WorkbenchPanelPositionInput>;
	readonly [WORKBENCH_ACTION_IDS.focusActivePanelNext]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusActivePanelPrevious]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusActivePanelRight]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusActivePanelUp]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusActivePanelVisible]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusFileBar]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusLastPanel]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusNextRegion]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusOpenEditors]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusPreviousRegion]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusSidebar]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusTabStrip]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.increaseTerminalFontSize]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.openAgentStart]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.startAgent]: ActionSignature<WorkbenchAgentStartInput>;
	/** Starts an Agent in a terminal that already runs, at its shell's idle prompt. */
	readonly [WORKBENCH_ACTION_IDS.startAgentInTerminal]: ActionSignature<WorkbenchTerminalAgentStartInput>;
	readonly [WORKBENCH_ACTION_IDS.openSearch]: ActionSignature<WorkbenchSearchOpenInput>;
	readonly [WORKBENCH_ACTION_IDS.openSettings]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.openSetting]: ActionSignature<WorkbenchSettingOpenInput>;
	readonly [WORKBENCH_ACTION_IDS.openSettingsFile]: ActionSignature<
		WorkbenchSettingsFilePlace | undefined
	>;
	readonly [WORKBENCH_ACTION_IDS.openShortcuts]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.updateClient]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.starRepository]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.removeProject]: ActionSignature<WorkbenchProjectInput>;
	readonly [WORKBENCH_ACTION_IDS.resetTerminalFontSize]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.resizeActivePanelDown]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.resizeActivePanelLeft]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.resizeActivePanelRight]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.resizeActivePanelUp]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.renameProject]: ActionSignature<WorkbenchProjectRenameInput>;
	readonly [WORKBENCH_ACTION_IDS.reorderProject]: ActionSignature<WorkbenchProjectReorderInput>;
	readonly [WORKBENCH_ACTION_IDS.reorderWorkspace]: ActionSignature<WorkbenchWorkspaceReorderInput>;
	readonly [WORKBENCH_ACTION_IDS.moveActiveTabBackward]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveActiveTabForward]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.closeActiveTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.closeTabsAfterActive]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.createTabAfterActive]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.duplicateActiveTabs]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveActivePanelDown]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveActivePanelLeft]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveActivePanelRight]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveActivePanelUp]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveFileBarLeft]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveFileBarRight]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.setTabTitle]: ActionSignature<WorkbenchTabTitleInput>;
	readonly [WORKBENCH_ACTION_IDS.renamePanel]: ActionSignature<WorkbenchPanelNameInput>;
	readonly [WORKBENCH_ACTION_IDS.selectNextChildTerminal]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.selectPreviousChildTerminal]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.toggleChildTerminal]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.selectNextTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.selectPreviousTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.selectTabByPosition]: ActionSignature<WorkbenchTabPositionInput>;
	readonly [WORKBENCH_ACTION_IDS.showExplorer]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.showListHover]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.showSearch]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.showSourceControl]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.switchSession]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.closeActiveTerminal]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.splitActivePanelAbove]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.splitActivePanelBelow]: ActionSignature<WorkbenchAgentStartOption>;
	readonly [WORKBENCH_ACTION_IDS.splitActivePanelLeft]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.splitActivePanelRight]: ActionSignature<WorkbenchAgentStartOption>;
	readonly [WORKBENCH_ACTION_IDS.swapActivePanelVisible]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.toggleActivePanelMaximization]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.toggleFileBar]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.toggleFileBarPosition]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.toggleFileOverlayFull]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.toggleFileOverlayPreviewTabs]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.acceptFileOverlayLocalChanges]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.revertFileOverlayLocalChanges]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.closeFileOverlay]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.closeFileOverlayTab]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.closeFileOverlayTabsToTheRight]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSaved]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSelected]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.compareSelectedFileOverlayTabs]: ActionSignature<WorkbenchFileOverlayTabTargetInput>;
	readonly [WORKBENCH_ACTION_IDS.copyFileOverlayTabPath]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.goBackInFileOverlay]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.goForwardInFileOverlay]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.goToLastEditInFileOverlay]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.openFileOverlayTabInBrowser]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.openFileOverlayTabPreview]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.keepFileOverlayTab]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.moveFileOverlayTab]: ActionSignature<WorkbenchFileOverlayTabMoveInput>;
	readonly [WORKBENCH_ACTION_IDS.moveFileOverlayTabLeft]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveFileOverlayTabRight]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveFileOverlayTabToEnd]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.moveFileOverlayTabToStart]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.findInFiles]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusNextSearchResult]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.focusPreviousSearchResult]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.replaceInFiles]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.undoSearchReplace]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.goToFile]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.navigateNextInFileTabPicker]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.navigateNextInQuickOpen]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.navigatePreviousInQuickOpen]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.navigatePreviousInFileTabPicker]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab]: ActionSignature<WorkbenchNewUntitledFileInput>;
	readonly [WORKBENCH_ACTION_IDS.pinFileOverlayTab]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.quickOpenLeastRecentFileOverlayTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.quickOpenPreviousFileOverlayTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.reopenFileOverlayTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.reopenFileOverlayTabWith]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.revertFileOverlayTab]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.saveAllFileOverlayTabs]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.saveFileOverlayTab]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.saveFileOverlayTabAs]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.saveFileOverlayTabWithoutFormatting]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.selectFileOverlayTab]: ActionSignature<WorkbenchFileOverlayTabSelectInput>;
	readonly [WORKBENCH_ACTION_IDS.selectFileOverlayTabByPosition]: ActionSignature<WorkbenchTabPositionInput>;
	readonly [WORKBENCH_ACTION_IDS.selectFileOverlayTabForCompare]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.selectLastFileOverlayTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.selectNextFileOverlayTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.selectPreviousFileOverlayTab]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.showAllFileOverlayTabs]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.showRecentFileOverlayTabs]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.unpinFileOverlayTab]: ActionSignature<WorkbenchFileOverlayTabInput>;
	readonly [WORKBENCH_ACTION_IDS.chooseSidebarScope]: ActionSignature<WorkbenchSidebarScope>;
	readonly [WORKBENCH_ACTION_IDS.toggleProjectExpansion]: ActionSignature<WorkbenchProjectInput>;
	readonly [WORKBENCH_ACTION_IDS.toggleRecentsExpansion]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.toggleSidebar]: ActionSignature<void>;
	readonly [WORKBENCH_ACTION_IDS.updateWorkspace]: ActionSignature<WorkbenchWorkspaceUpdateInput>;
	readonly [WORKBENCH_ACTION_IDS.createWorktree]: ActionSignature<
		WorkbenchWorktreeCreationInput,
		WorkbenchWorktreeOpening
	>;
	readonly [WORKBENCH_ACTION_IDS.createFocusedPanelWorktree]: ActionSignature<
		WorkbenchAgentStartOption,
		WorkbenchWorktreeOpening
	>;
	readonly [WORKBENCH_ACTION_IDS.openWorktree]: ActionSignature<
		WorkbenchWorktreeCheckoutInput,
		WorkbenchWorktreeOpening
	>;
	readonly [WORKBENCH_ACTION_IDS.openFocusedPanelWorktree]: ActionSignature<
		WorkbenchFocusedPanelWorktreeCheckoutInput,
		WorkbenchWorktreeOpening
	>;
	readonly [WORKBENCH_ACTION_IDS.removeWorktree]: ActionSignature<WorkbenchWorktreeRemovalInput>;
	readonly [WORKBENCH_ACTION_IDS.resumeWorktreeRemoval]: ActionSignature<WorkbenchWorktreeResumeInput>;
}

const AGENT_CONFIRMATION_ANSWERS: readonly WorkbenchAgentConfirmationAnswer[] = [
	'agent-type',
	'no',
	'off',
	'run',
];

export const workbenchAgentConfirmationChooseInput: ActionInputValidation<WorkbenchAgentConfirmationChooseInput> =
	{
		name: 'WorkbenchAgentConfirmationChooseInput',
		parse: (input) => {
			const failed = {
				code: 'expected-workbench-agent-confirmation-choose-input',
				success: false,
			} as const;
			if (!isRecord(input)) return failed;
			const presentationId = TerminalPresentationIdSchema.safeParse(input['presentationId']);
			const answer = AGENT_CONFIRMATION_ANSWERS.find((candidate) => candidate === input['answer']);
			return presentationId.success && answer !== undefined
				? { data: { answer, presentationId: presentationId.data }, success: true }
				: failed;
		},
	};

export const workbenchAgentNavigateInput: ActionInputValidation<WorkbenchAgentNavigateInput> = {
	name: 'WorkbenchAgentNavigateInput',
	parse: (input) => {
		if (
			!isRecord(input) ||
			typeof input['workspaceId'] !== 'string' ||
			(input['terminal'] !== undefined && input['terminal'] !== true)
		) {
			return { code: 'expected-workbench-agent-navigate-input', success: false };
		}
		const presentationId = TerminalPresentationIdSchema.safeParse(input['presentationId']);
		return presentationId.success
			? {
					data: {
						presentationId: presentationId.data,
						...(input['terminal'] === true ? { terminal: true as const } : {}),
						workspaceId: input['workspaceId'],
					},
					success: true,
				}
			: { code: 'expected-workbench-agent-navigate-input', success: false };
	},
};

export const workbenchSettingOpenInput: ActionInputValidation<WorkbenchSettingOpenInput> = {
	name: 'WorkbenchSettingOpenInput',
	parse: (input) =>
		isRecord(input) && isId(input['settingId'])
			? {
					data: {
						...(isId(input['repository']) ? { repository: input['repository'] } : {}),
						settingId: input['settingId'],
					},
					success: true,
				}
			: { code: 'expected-workbench-setting-open-input', success: false },
};

export const workbenchSettingsFileOpenInput: ActionInputValidation<
	WorkbenchSettingsFilePlace | undefined
> = {
	name: 'WorkbenchSettingsFileOpenInput',
	parse: (input) => {
		if (input === undefined) return { data: undefined, success: true };
		return isRecord(input) && isTextPosition(input['column']) && isTextPosition(input['line'])
			? { data: { column: input['column'], line: input['line'] }, success: true }
			: { code: 'expected-workbench-settings-file-open-input', success: false };
	},
};

function isRecord(input: unknown): input is Readonly<Record<string, unknown>> {
	return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function isId(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0;
}

/** A line or a column of a text, counted from one. */
function isTextPosition(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function webContentProfileChoice(input: unknown): WorkbenchWebContentProfileChoice | null {
	if (!isRecord(input)) return null;
	switch (input['kind']) {
		case 'default':
			return { kind: 'default' };
		case 'named':
			return isId(input['profileId']) ? { kind: 'named', profileId: input['profileId'] } : null;
		case 'temporary': {
			const { temporaryId } = input;
			if (temporaryId === undefined) return { kind: 'temporary' };
			return isId(temporaryId) ? { kind: 'temporary', temporaryId } : null;
		}
		default:
			return null;
	}
}

function isWorkbenchSearchFilter(input: unknown): input is WorkbenchSearchFilter {
	return WORKBENCH_SEARCH_FILTERS.some((filter) => filter === input);
}

export const workbenchTerminalCreateInput: ActionInputValidation<WorkbenchTerminalCreateInput> = {
	name: 'WorkbenchTerminalCreateInput',
	parse: (input) => {
		if (input === undefined) {
			return { success: true, data: { groupId: null } };
		}
		if (
			!isRecord(input) ||
			!(
				input['directoryId'] === undefined ||
				(typeof input['directoryId'] === 'string' && input['directoryId'].length > 0)
			) ||
			!(input['groupId'] === null || typeof input['groupId'] === 'string') ||
			!(
				input['index'] === undefined ||
				(typeof input['index'] === 'number' &&
					Number.isInteger(input['index']) &&
					input['index'] >= 0)
			) ||
			!(input['terminalContextId'] === undefined || isId(input['terminalContextId']))
		) {
			return { success: false, code: 'expected-terminal-create-input' };
		}
		const profile =
			input['profile'] === undefined
				? undefined
				: UserLaunchProfileSchema.safeParse(input['profile']);
		if (profile?.success === false) {
			return { success: false, code: 'expected-terminal-create-input' };
		}
		return {
			success: true,
			data: {
				...(input['directoryId'] === undefined ? {} : { directoryId: input['directoryId'] }),
				groupId: input['groupId'],
				...(input['index'] === undefined ? {} : { index: input['index'] }),
				...(profile === undefined ? {} : { profile: profile.data }),
				...(input['terminalContextId'] === undefined
					? {}
					: { terminalContextId: input['terminalContextId'] }),
			},
		};
	},
};

export const workbenchChildTerminalCreateInput: ActionInputValidation<WorkbenchChildTerminalCreateInput> =
	{
		name: 'WorkbenchChildTerminalCreateInput',
		parse: (input) => {
			if (input === undefined) return { success: true, data: undefined };
			const failed = { success: false, code: 'expected-child-terminal-create-input' } as const;
			if (!isRecord(input)) return failed;
			const agentStart =
				input['agentStart'] === undefined
					? undefined
					: WorkbenchAgentStartProviderSchema.safeParse(input['agentStart']);
			const profile =
				input['profile'] === undefined
					? undefined
					: UserLaunchProfileSchema.safeParse(input['profile']);
			const panelId = input['panelId'];
			if (
				agentStart?.success === false ||
				profile?.success === false ||
				(agentStart !== undefined && profile !== undefined) ||
				!(panelId === undefined || (typeof panelId === 'string' && panelId.length > 0))
			) {
				return failed;
			}
			return {
				success: true,
				data: {
					...(agentStart === undefined ? {} : { agentStart: agentStart.data }),
					...(panelId === undefined ? {} : { panelId }),
					...(profile === undefined ? {} : { profile: profile.data }),
				},
			};
		},
	};

export const workbenchAgentStartOption: ActionInputValidation<WorkbenchAgentStartOption> = {
	name: 'WorkbenchAgentStartOption',
	parse: (input) => {
		if (input === undefined) return { success: true, data: undefined };
		const agentStart = isRecord(input)
			? WorkbenchAgentStartProviderSchema.safeParse(input['agentStart'])
			: null;
		return agentStart?.success === true
			? { success: true, data: { agentStart: agentStart.data } }
			: { success: false, code: 'expected-workbench-agent-start-option' };
	},
};

export const workbenchTerminalAgentStartInput: ActionInputValidation<WorkbenchTerminalAgentStartInput> =
	{
		name: 'WorkbenchTerminalAgentStartInput',
		parse: (input) => {
			const failed = {
				code: 'expected-workbench-terminal-agent-start',
				success: false,
			} as const;
			if (!isRecord(input)) return failed;
			const presentationId = TerminalPresentationIdSchema.safeParse(input['presentationId']);
			const providerId = WorkbenchAgentStartProviderSchema.safeParse(input['providerId']);
			return presentationId.success && providerId.success
				? {
						data: { presentationId: presentationId.data, providerId: providerId.data },
						success: true,
					}
				: failed;
		},
	};

function agentStartConversation(input: unknown): WorkbenchAgentStartConversation | null {
	if (!isRecord(input)) return null;
	const { besideTabId, folder, id } = input;
	return isId(besideTabId) && isId(id) && (folder === null || isId(folder))
		? { besideTabId, folder, id }
		: null;
}

export const workbenchAgentStartInput: ActionInputValidation<WorkbenchAgentStartInput> = {
	name: 'WorkbenchAgentStartInput',
	parse: (input) => {
		if (!isRecord(input)) return { success: false, code: 'expected-workbench-agent-start' };
		const providerId = WorkbenchAgentStartProviderSchema.safeParse(input['providerId']);
		const place = WORKBENCH_AGENT_START_PLACES.find((candidate) => candidate === input['place']);
		const { terminalContextId, workspaceId } = input;
		const conversation =
			input['conversation'] === undefined
				? undefined
				: agentStartConversation(input['conversation']);
		if (
			!providerId.success ||
			place === undefined ||
			conversation === null ||
			(conversation !== undefined &&
				(place !== 'new-tab' || terminalContextId !== undefined || workspaceId !== undefined)) ||
			(workspaceId !== undefined &&
				(place !== 'new-tab' || typeof workspaceId !== 'string' || workspaceId === '')) ||
			(terminalContextId !== undefined &&
				(place !== 'new-tab' || workspaceId !== undefined || !isId(terminalContextId)))
		) {
			return { success: false, code: 'expected-workbench-agent-start' };
		}
		return {
			success: true,
			data: {
				...(conversation === undefined ? {} : { conversation }),
				place,
				providerId: providerId.data,
				...(terminalContextId === undefined ? {} : { terminalContextId }),
				...(workspaceId === undefined ? {} : { workspaceId }),
			},
		};
	},
};

export const workbenchSearchOpenInput: ActionInputValidation<WorkbenchSearchOpenInput> = {
	name: 'WorkbenchSearchOpenInput',
	parse: (input) =>
		isRecord(input) && isWorkbenchSearchFilter(input['filter'])
			? {
					success: true,
					data: { filter: input['filter'] },
				}
			: { success: false, code: 'expected-workbench-search-filter' },
};

export const workbenchPanelPositionInput: ActionInputValidation<WorkbenchPanelPositionInput> = {
	name: 'WorkbenchPanelPositionInput',
	parse: (input) =>
		isRecord(input) && isWorkbenchPanelPosition(input['position'])
			? {
					data: { position: input['position'] },
					success: true,
				}
			: { code: 'expected-workbench-panel-position-input', success: false },
};

export const workbenchTabPositionInput: ActionInputValidation<WorkbenchTabPositionInput> = {
	name: 'WorkbenchTabPositionInput',
	parse: (input) =>
		isRecord(input) && isWorkbenchTabPosition(input['position'])
			? {
					data: { position: input['position'] },
					success: true,
				}
			: { code: 'expected-workbench-tab-position-input', success: false },
};

export const workbenchTabSetTargetInput: ActionInputValidation<WorkbenchTabSetTargetInput> = {
	name: 'WorkbenchTabSetTargetInput',
	parse: (input) => {
		if (input === undefined) return { data: undefined, success: true };
		if (!isRecord(input))
			return { code: 'expected-workbench-tab-set-target-input', success: false };
		const { tabIds, terminalContextId, whole } = input;
		return Array.isArray(tabIds) &&
			tabIds.length > 0 &&
			tabIds.every((tabId): tabId is string => typeof tabId === 'string' && tabId.length > 0) &&
			new Set(tabIds).size === tabIds.length &&
			typeof terminalContextId === 'string' &&
			terminalContextId.length > 0 &&
			(whole === undefined || whole === 'area' || whole === 'floating-window')
			? {
					data: {
						tabIds: [...tabIds],
						terminalContextId,
						...(whole === undefined ? {} : { whole }),
					},
					success: true,
				}
			: { code: 'expected-workbench-tab-set-target-input', success: false };
	},
};

function fileOverlayTabTarget(input: unknown): WorkbenchFileOverlayTabTargetInput | null {
	if (!isRecord(input)) return null;
	const { list, others, tabId, withSelected, workspaceId } = input;
	if (!isId(tabId) || !isId(workspaceId)) return null;
	if (list !== undefined && list !== 'keys' && list !== 'pointer') return null;
	if (withSelected !== undefined && typeof withSelected !== 'boolean') return null;
	if (others !== undefined && !(Array.isArray(others) && others.every(isId))) return null;
	return { list, others, tabId, withSelected, workspaceId };
}

function fileOverlayTabOpening(input: unknown): WorkbenchFileOverlayTabOpening | null {
	if (!isRecord(input)) return null;
	const { focus, pinned } = input;
	return typeof focus === 'boolean' && typeof pinned === 'boolean' ? { focus, pinned } : null;
}

export const workbenchFileOverlayTabTargetInput: ActionInputValidation<WorkbenchFileOverlayTabTargetInput> =
	{
		name: 'WorkbenchFileOverlayTabTargetInput',
		parse: (input) => {
			const target = fileOverlayTabTarget(input);
			return target === null
				? { code: 'expected-workbench-file-overlay-tab-target-input', success: false }
				: { data: target, success: true };
		},
	};

export const workbenchFileOverlayTabMoveInput: ActionInputValidation<WorkbenchFileOverlayTabMoveInput> =
	{
		name: 'WorkbenchFileOverlayTabMoveInput',
		parse: (input) => {
			const { before, tabIds, workspaceId } = isRecord(input) ? input : {};
			return (before === null || isId(before)) &&
				Array.isArray(tabIds) &&
				tabIds.every(isId) &&
				isId(workspaceId)
				? { data: { before, tabIds, workspaceId }, success: true }
				: { code: 'expected-workbench-file-overlay-tab-move-input', success: false };
		},
	};

export const workbenchFileOverlayTabSelectInput: ActionInputValidation<WorkbenchFileOverlayTabSelectInput> =
	{
		name: 'WorkbenchFileOverlayTabSelectInput',
		parse: (input) => {
			const target = fileOverlayTabTarget(input);
			const { open: opening, selection } = isRecord(input) ? input : {};
			const open = opening === undefined ? undefined : fileOverlayTabOpening(opening);
			return target !== null &&
				open !== null &&
				(selection === undefined ||
					selection === 'extend' ||
					selection === 'keep' ||
					selection === 'toggle')
				? { data: { ...target, open, selection }, success: true }
				: { code: 'expected-workbench-file-overlay-tab-select-input', success: false };
		},
	};

export const workbenchFileOverlayTabInput: ActionInputValidation<WorkbenchFileOverlayTabInput> = {
	name: 'WorkbenchFileOverlayTabInput',
	parse: (input) => {
		if (input === undefined) return { data: undefined, success: true };
		const target = fileOverlayTabTarget(input);
		return target === null
			? { code: 'expected-workbench-file-overlay-tab-input', success: false }
			: { data: target, success: true };
	},
};

export const workbenchNewUntitledFileInput: ActionInputValidation<WorkbenchNewUntitledFileInput> = {
	name: 'WorkbenchNewUntitledFileInput',
	parse: (input) => {
		if (input === undefined) return { data: undefined, success: true };
		const area = isRecord(input) && input['at'] === 'end' ? input['area'] : null;
		if (area === undefined) return { data: { at: 'end' }, success: true };
		return typeof area === 'string'
			? { data: { area, at: 'end' }, success: true }
			: { code: 'expected-workbench-new-untitled-file-input', success: false };
	},
};

export const workbenchTabTitleInput: ActionInputValidation<WorkbenchTabTitleInput> = {
	name: 'WorkbenchTabTitleInput',
	parse: (input) => {
		if (input === undefined) return { data: undefined, success: true };
		if (
			!isRecord(input) ||
			(input['kind'] !== 'open' && input['kind'] !== 'commit') ||
			typeof input['tabId'] !== 'string' ||
			input['tabId'].length === 0 ||
			typeof input['terminalContextId'] !== 'string' ||
			input['terminalContextId'].length === 0
		) {
			return { code: 'expected-workbench-tab-title-input', success: false };
		}
		if (input['kind'] === 'open') {
			return {
				data: {
					kind: 'open' as const,
					tabId: input['tabId'],
					terminalContextId: input['terminalContextId'],
				},
				success: true,
			};
		}
		if (!(input['title'] === null || typeof input['title'] === 'string')) {
			return { code: 'expected-workbench-tab-title-input', success: false };
		}
		return {
			data: {
				kind: 'commit' as const,
				tabId: input['tabId'],
				terminalContextId: input['terminalContextId'],
				title: input['title'],
			},
			success: true,
		};
	},
};

export const workbenchPanelTargetInput: ActionInputValidation<WorkbenchPanelTargetInput> = {
	name: 'WorkbenchPanelTargetInput',
	parse: (input) => {
		if (
			!isRecord(input) ||
			typeof input['panelId'] !== 'string' ||
			typeof input['tabId'] !== 'string' ||
			typeof input['terminalContextId'] !== 'string'
		)
			return { success: false, code: 'expected-panel-target-input' };
		return {
			success: true,
			data: {
				panelId: input['panelId'],
				tabId: input['tabId'],
				terminalContextId: input['terminalContextId'],
			},
		};
	},
};

export const workbenchChildTerminalTargetInput: ActionInputValidation<WorkbenchChildTerminalTargetInput> =
	{
		name: 'WorkbenchChildTerminalTargetInput',
		parse: (input) => {
			const panel = workbenchPanelTargetInput.parse(input);
			if (!panel.success || !isRecord(input) || typeof input['presentationId'] !== 'string')
				return { success: false, code: 'expected-child-terminal-target-input' };
			return { success: true, data: { ...panel.data, presentationId: input['presentationId'] } };
		},
	};

export const workbenchContentTargetInput: ActionInputValidation<WorkbenchContentTargetInput> = {
	name: 'WorkbenchContentTargetInput',
	parse: (input) => {
		const panel = workbenchPanelTargetInput.parse(input);
		if (!panel.success || !isRecord(input) || typeof input['contentId'] !== 'string')
			return { success: false, code: 'expected-content-target-input' };
		return { success: true, data: { ...panel.data, contentId: input['contentId'] } };
	},
};

/** Whether `value` is left out or names a boundary among an Area's Tabs. */
function isBoundary(value: unknown): value is number | undefined {
	return (
		value === undefined || (typeof value === 'number' && Number.isInteger(value) && value >= 0)
	);
}

/** A move's destination as `WorkbenchContentDestination` spells it, else null. */
function parseContentDestination(value: unknown): WorkbenchContentDestination | null {
	if (!isRecord(value)) return null;
	const { direction, index, tabId, targetPanelId, terminalContextId } = value;
	if (terminalContextId !== undefined && typeof terminalContextId !== 'string') return null;
	const context = terminalContextId === undefined ? {} : { terminalContextId };
	switch (value['kind']) {
		case 'float':
			return { kind: 'float' };
		case 'new-tab':
			if (!isBoundary(index)) return null;
			return { kind: 'new-tab', ...context, ...(index === undefined ? {} : { index }) };
		case 'split':
			if (
				typeof tabId !== 'string' ||
				(targetPanelId !== undefined && typeof targetPanelId !== 'string') ||
				(direction !== 'above' &&
					direction !== 'below' &&
					direction !== 'left' &&
					direction !== 'right')
			)
				return null;
			return {
				direction,
				kind: 'split',
				tabId,
				...context,
				...(targetPanelId === undefined ? {} : { targetPanelId }),
			};
		default:
			return null;
	}
}

function isDirection(value: unknown): value is 'above' | 'below' | 'left' | 'right' {
	return value === 'above' || value === 'below' || value === 'left' || value === 'right';
}

function parseAreaReference(value: unknown): WorkbenchAreaReference | null {
	if (!isRecord(value)) return null;
	if (value['kind'] === 'file-bar') return { kind: 'file-bar' };
	const { terminalContextId } = value;
	return value['kind'] === 'tabs' && isId(terminalContextId)
		? { kind: 'tabs', terminalContextId }
		: null;
}

/** A Tab's destination as `WorkbenchTabDestination` spells it, else null. */
function parseTabDestination(value: unknown): WorkbenchTabDestination | null {
	if (!isRecord(value)) return null;
	const { direction, index, target, terminalContextId } = value;
	switch (value['kind']) {
		case 'float':
			return { kind: 'float' };
		case 'area':
			if (!isId(terminalContextId) || !isBoundary(index)) return null;
			return { kind: 'area', terminalContextId, ...(index === undefined ? {} : { index }) };
		case 'new-area': {
			if (!isDirection(direction)) return null;
			if (target === undefined) return { direction, kind: 'new-area' };
			const reference = parseAreaReference(target);
			return reference === null ? null : { direction, kind: 'new-area', target: reference };
		}
		default:
			return null;
	}
}

export const workbenchTabRelocateInput: ActionInputValidation<WorkbenchTabRelocateInput> = {
	name: 'WorkbenchTabRelocateInput',
	parse: (input) => {
		if (!isRecord(input)) return { success: false, code: 'expected-tab-relocate-input' };
		const { groupId, tabId, terminalContextId } = input;
		const destination = parseTabDestination(input['destination']);
		if (!isId(terminalContextId) || destination === null)
			return { success: false, code: 'expected-tab-relocate-input' };
		if (isId(tabId) && groupId === undefined)
			return { success: true, data: { destination, tabId, terminalContextId } };
		if (isId(groupId) && tabId === undefined)
			return { success: true, data: { destination, groupId, terminalContextId } };
		return { success: false, code: 'expected-tab-relocate-input' };
	},
};

/** An Area's destination as `WorkbenchAreaDestination` spells it, else null. */
function parseAreaDestination(value: unknown): WorkbenchAreaDestination | null {
	if (!isRecord(value)) return null;
	const { direction, splitId, target } = value;
	switch (value['kind']) {
		case 'float':
			return { kind: 'float' };
		case 'split-edge':
			return isDirection(direction) && isId(splitId)
				? { direction, kind: 'split-edge', splitId }
				: null;
		case 'layout':
			return { kind: 'layout' };
		case 'edge': {
			if (!isDirection(direction)) return null;
			if (target === undefined) return { direction, kind: 'edge' };
			const reference = parseAreaReference(target);
			return reference === null ? null : { direction, kind: 'edge', target: reference };
		}
		default:
			return null;
	}
}

export const workbenchAreaMergeInput: ActionInputValidation<WorkbenchAreaMergeInput> = {
	name: 'WorkbenchAreaMergeInput',
	parse: (input) => {
		if (!isRecord(input)) return { success: false, code: 'expected-area-merge-input' };
		const { targetTerminalContextId, terminalContextId } = input;
		return isId(targetTerminalContextId) && isId(terminalContextId)
			? { success: true, data: { targetTerminalContextId, terminalContextId } }
			: { success: false, code: 'expected-area-merge-input' };
	},
};

export const workbenchAreaRelocateInput: ActionInputValidation<WorkbenchAreaRelocateInput> = {
	name: 'WorkbenchAreaRelocateInput',
	parse: (input) => {
		if (!isRecord(input)) return { success: false, code: 'expected-area-relocate-input' };
		const area = parseAreaReference(input['area']);
		const destination = parseAreaDestination(input['destination']);
		const { workspaceId } = input;
		return area === null || destination === null || !isId(workspaceId)
			? { success: false, code: 'expected-area-relocate-input' }
			: { success: true, data: { area, destination, workspaceId } };
	},
};

export const workbenchAreaSplitRatioInput: ActionInputValidation<WorkbenchAreaSplitRatioInput> = {
	name: 'WorkbenchAreaSplitRatioInput',
	parse: (input) => {
		if (!isRecord(input)) return { success: false, code: 'expected-area-split-ratio-input' };
		const { previousRatio, ratio, splitId, workspaceId } = input;
		const share = (value: unknown): value is number =>
			typeof value === 'number' && value > 0 && value < 1;
		return share(previousRatio) && share(ratio) && isId(splitId) && isId(workspaceId)
			? { success: true, data: { previousRatio, ratio, splitId, workspaceId } }
			: { success: false, code: 'expected-area-split-ratio-input' };
	},
};

export const workbenchDockedAreaInput: ActionInputValidation<WorkbenchDockedAreaInput> = {
	name: 'WorkbenchDockedAreaInput',
	parse: (input) => {
		if (input === undefined) return { success: true, data: undefined };
		return isRecord(input) && isId(input['terminalContextId'])
			? { success: true, data: { terminalContextId: input['terminalContextId'] } }
			: { success: false, code: 'expected-docked-area-input' };
	},
};

export const workbenchWebPageInput: ActionInputValidation<WorkbenchWebPageInput> = {
	name: 'WorkbenchWebPageInput',
	parse: (input) =>
		isRecord(input) && isId(input['contentId'])
			? { success: true, data: { contentId: input['contentId'] } }
			: { success: false, code: 'expected-web-page-input' },
};

/** Text on one line that would press no key of its own where it is typed. */
const ONE_LINE = /^[^\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]*$/u;

/**
 * An element picked in a page as Desktop names it: an `http` or `https` address of printable ASCII or
 * a file's, an identifier for its role, a path of tags, and a name on one line.
 */
function webPagePicked(input: unknown): WorkbenchWebPagePicked | null {
	if (!isRecord(input)) return null;
	const { address, name, path, pickId, role } = input;
	return typeof address === 'string' &&
		(/^https?:\/\/[!-~]+$/u.test(address) ||
			WorkbenchWebContentFileUrlSchema.safeParse(address).success) &&
		typeof name === 'string' &&
		ONE_LINE.test(name) &&
		typeof path === 'string' &&
		/^[a-z][a-z0-9-]*(?: > [a-z][a-z0-9-]*)*$/u.test(path) &&
		typeof pickId === 'number' &&
		Number.isSafeInteger(pickId) &&
		pickId > 0 &&
		typeof role === 'string' &&
		/^[A-Za-z][A-Za-z0-9-]*$/u.test(role)
		? { address, name, path, pickId, role }
		: null;
}

export const workbenchWebPageReferenceCopyInput: ActionInputValidation<WorkbenchWebPageReferenceCopyInput> =
	{
		name: 'WorkbenchWebPageReferenceCopyInput',
		parse: (input) =>
			isRecord(input) && isId(input['reference']) && ONE_LINE.test(input['reference'])
				? { success: true, data: { reference: input['reference'] } }
				: { success: false, code: 'expected-web-page-reference-input' },
	};

export const workbenchWebPageReferenceSendInput: ActionInputValidation<WorkbenchWebPageReferenceSendInput> =
	{
		name: 'WorkbenchWebPageReferenceSendInput',
		parse: (input) => {
			const picked = isRecord(input) ? webPagePicked(input['picked']) : null;
			return isRecord(input) &&
				isId(input['contentId']) &&
				isId(input['presentationId']) &&
				picked !== null
				? {
						success: true,
						data: {
							contentId: input['contentId'],
							picked,
							presentationId: input['presentationId'],
						},
					}
				: { success: false, code: 'expected-web-page-reference-input' };
		},
	};

export const workbenchWebPageMachineInput: ActionInputValidation<WorkbenchWebPageMachineInput> = {
	name: 'WorkbenchWebPageMachineInput',
	parse: (input) =>
		isRecord(input) && isId(input['contentId']) && isId(input['machine'])
			? { success: true, data: { contentId: input['contentId'], machine: input['machine'] } }
			: { success: false, code: 'expected-web-page-machine-input' },
};

export const workbenchWebPageProfileInput: ActionInputValidation<WorkbenchWebPageProfileInput> = {
	name: 'WorkbenchWebPageProfileInput',
	parse: (input) => {
		const profile = isRecord(input) ? webContentProfileChoice(input['profile']) : null;
		return isRecord(input) && isId(input['contentId']) && profile !== null
			? { success: true, data: { contentId: input['contentId'], profile } }
			: { success: false, code: 'expected-web-page-profile-input' };
	},
};

export const workbenchBrowserProfileCreateInput: ActionInputValidation<WorkbenchBrowserProfileCreateInput> =
	{
		name: 'WorkbenchBrowserProfileCreateInput',
		parse: (input) =>
			isRecord(input) && isId(input['name'])
				? { success: true, data: { name: input['name'] } }
				: { success: false, code: 'expected-browser-profile-create-input' },
	};

export const workbenchBrowserProfileInput: ActionInputValidation<WorkbenchBrowserProfileInput> = {
	name: 'WorkbenchBrowserProfileInput',
	parse: (input) =>
		isRecord(input) && isId(input['profileId'])
			? { success: true, data: { profileId: input['profileId'] } }
			: { success: false, code: 'expected-browser-profile-input' },
};

/** Default, or a named profile by its identity; null for anything else, Temporary included. */
function webPageLogins(value: unknown): WorkbenchWebPageLogins | null {
	if (!isRecord(value)) return null;
	if (value['kind'] === 'default') return { kind: 'default' };
	return value['kind'] === 'named' && isId(value['profileId'])
		? { kind: 'named', profileId: value['profileId'] }
		: null;
}

export const workbenchBrowserProfileSignInsInput: ActionInputValidation<WorkbenchBrowserProfileSignInsInput> =
	{
		name: 'WorkbenchBrowserProfileSignInsInput',
		parse: (input) => {
			const profile = isRecord(input) ? webPageLogins(input['profile']) : null;
			return profile === null
				? { success: false, code: 'expected-browser-profile-sign-ins-input' }
				: { success: true, data: { profile } };
		},
	};

export const workbenchBrowserProfileSignInsLeaveInput: ActionInputValidation<WorkbenchBrowserProfileSignInsLeaveInput> =
	{
		name: 'WorkbenchBrowserProfileSignInsLeaveInput',
		parse: (input) => {
			const profile = isRecord(input) ? webPageLogins(input['profile']) : null;
			const contentIds = isRecord(input) ? input['contentIds'] : undefined;
			return profile !== null &&
				Array.isArray(contentIds) &&
				contentIds.length > 0 &&
				contentIds.every(isId)
				? { success: true, data: { contentIds: [...contentIds], profile } }
				: { success: false, code: 'expected-browser-profile-sign-ins-leave-input' };
		},
	};

export const workbenchWebPageCreateInput: ActionInputValidation<WorkbenchWebPageCreateInput> = {
	name: 'WorkbenchWebPageCreateInput',
	parse: (input) => {
		if (input === undefined) return { success: true, data: undefined };
		if (isRecord(input) && input['kind'] === 'after-panel') {
			const { panelId, tabId, terminalContextId } = input;
			if (isId(panelId) && isId(tabId) && isId(terminalContextId)) {
				return { success: true, data: { kind: 'after-panel', panelId, tabId, terminalContextId } };
			}
		}
		if (isRecord(input) && input['kind'] === 'from-page') {
			const { background, contentId, url } = input;
			if (typeof background === 'boolean' && isId(contentId) && typeof url === 'string') {
				return { success: true, data: { background, contentId, kind: 'from-page', url } };
			}
		}
		if (isRecord(input) && input['kind'] === 'in-area' && isId(input['terminalContextId'])) {
			return {
				success: true,
				data: { kind: 'in-area', terminalContextId: input['terminalContextId'] },
			};
		}
		return { success: false, code: 'expected-web-page-create-input' };
	},
};

export const workbenchProcessesPageTurnInput: ActionInputValidation<WorkbenchProcessesPageTurnInput> =
	{
		name: 'WorkbenchProcessesPageTurnInput',
		parse: (input) => {
			const { contentId, view } = isRecord(input) ? input : {};
			return isId(contentId) && (view === 'ports' || view === 'processes')
				? { success: true, data: { contentId, view } }
				: { success: false, code: 'expected-processes-page-turn-input' };
		},
	};

/** The numbers of the ports a program can listen on. */
function isPort(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 65_535;
}

export const workbenchPortInput: ActionInputValidation<WorkbenchPortInput> = {
	name: 'WorkbenchPortInput',
	parse: (input) => {
		const { machine, port } = isRecord(input) ? input : {};
		return isId(machine) && isPort(port)
			? { success: true, data: { machine, port } }
			: { success: false, code: 'expected-port-input' };
	},
};

export const workbenchProcessInput: ActionInputValidation<WorkbenchProcessInput> = {
	name: 'WorkbenchProcessInput',
	parse: (input) => {
		const { created, machine, pid } = isRecord(input) ? input : {};
		return typeof created === 'string' &&
			/^\d+$/u.test(created) &&
			isId(machine) &&
			typeof pid === 'number' &&
			Number.isSafeInteger(pid) &&
			pid > 0
			? { success: true, data: { created, machine, pid } }
			: { success: false, code: 'expected-process-input' };
	},
};

export const workbenchServiceInput: ActionInputValidation<WorkbenchServiceInput> = {
	name: 'WorkbenchServiceInput',
	parse: (input) => {
		const port = workbenchPortInput.parse(input);
		const process = workbenchProcessInput.parse(input);
		return port.success && process.success
			? { success: true, data: { ...port.data, ...process.data } }
			: { success: false, code: 'expected-service-input' };
	},
};

export const workbenchServiceOpeningInput: ActionInputValidation<WorkbenchServiceOpeningInput> = {
	name: 'WorkbenchServiceOpeningInput',
	parse: (input) => {
		const { workspaceId } = isRecord(input) ? input : {};
		const service = workbenchServiceInput.parse(input);
		return (workspaceId === undefined || isId(workspaceId)) && service.success
			? { success: true, data: { ...service.data, workspaceId } }
			: { success: false, code: 'expected-service-opening-input' };
	},
};

export const workbenchServiceInPageInput: ActionInputValidation<WorkbenchServiceInPageInput> = {
	name: 'WorkbenchServiceInPageInput',
	parse: (input) => {
		const { contentId } = isRecord(input) ? input : {};
		const service = workbenchServiceInput.parse(input);
		return isId(contentId) && service.success
			? { success: true, data: { ...service.data, contentId } }
			: { success: false, code: 'expected-service-in-page-input' };
	},
};

export const workbenchContentMoveInput: ActionInputValidation<WorkbenchContentMoveInput> = {
	name: 'WorkbenchContentMoveInput',
	parse: (input) => {
		const content = workbenchContentTargetInput.parse(input);
		const destination = isRecord(input) ? parseContentDestination(input['destination']) : null;
		if (!content.success || destination === null)
			return { success: false, code: 'expected-content-move-input' };
		return { success: true, data: { ...content.data, destination } };
	},
};

export const workbenchPanelNewTabInput: ActionInputValidation<WorkbenchPanelNewTabInput> = {
	name: 'WorkbenchPanelNewTabInput',
	parse: (input) => {
		const panel = workbenchPanelTargetInput.parse(input);
		const index = isRecord(input) ? input['index'] : undefined;
		if (
			!panel.success ||
			!isRecord(input) ||
			typeof input['targetTerminalContextId'] !== 'string' ||
			!isBoundary(index)
		)
			return { success: false, code: 'expected-panel-new-tab-input' };
		return {
			success: true,
			data: {
				...panel.data,
				...(index === undefined ? {} : { index }),
				targetTerminalContextId: input['targetTerminalContextId'],
			},
		};
	},
};

export const workbenchPanelToTabInput: ActionInputValidation<WorkbenchPanelToTabInput> = {
	name: 'WorkbenchPanelToTabInput',
	parse: (input) => {
		const panel = workbenchPanelTargetInput.parse(input);
		if (!panel.success || !isRecord(input))
			return { success: false, code: 'expected-panel-to-tab-input' };
		const { direction, targetPanelId, targetTabId, targetTerminalContextId } = input;
		if (
			(targetPanelId !== undefined && typeof targetPanelId !== 'string') ||
			typeof targetTabId !== 'string' ||
			typeof targetTerminalContextId !== 'string' ||
			!isDirection(direction)
		)
			return { success: false, code: 'expected-panel-to-tab-input' };
		return {
			success: true,
			data: {
				...panel.data,
				direction,
				...(targetPanelId === undefined ? {} : { targetPanelId }),
				targetTabId,
				targetTerminalContextId,
			},
		};
	},
};

export const workbenchFloatingAreaInput: ActionInputValidation<WorkbenchFloatingAreaInput> = {
	name: 'WorkbenchFloatingAreaInput',
	parse: (input) =>
		isRecord(input) && typeof input['terminalContextId'] === 'string'
			? { success: true, data: { terminalContextId: input['terminalContextId'] } }
			: { success: false, code: 'expected-floating-area-input' },
};

export const workbenchPanelNameInput: ActionInputValidation<WorkbenchPanelNameInput> = {
	name: 'WorkbenchPanelNameInput',
	parse: (input) => {
		if (input === undefined) return { success: true, data: undefined };
		if (
			!isRecord(input) ||
			typeof input['panelId'] !== 'string' ||
			typeof input['tabId'] !== 'string' ||
			typeof input['terminalContextId'] !== 'string'
		)
			return { success: false, code: 'expected-panel-name-input' };
		const target = {
			panelId: input['panelId'],
			tabId: input['tabId'],
			terminalContextId: input['terminalContextId'],
		};
		if (input['kind'] === 'open') return { success: true, data: { ...target, kind: 'open' } };
		if (
			input['kind'] === 'commit' &&
			typeof input['presentationId'] === 'string' &&
			typeof input['title'] === 'string'
		)
			return {
				success: true,
				data: {
					...target,
					kind: 'commit',
					presentationId: input['presentationId'],
					title: input['title'],
				},
			};
		return { success: false, code: 'expected-panel-name-input' };
	},
};

function isWorkbenchPanelPosition(input: unknown): input is WorkbenchPanelPosition {
	return (
		input === 1 ||
		input === 2 ||
		input === 3 ||
		input === 4 ||
		input === 5 ||
		input === 6 ||
		input === 7 ||
		input === 8 ||
		input === 9 ||
		input === 10
	);
}

function isWorkbenchTabPosition(input: unknown): input is WorkbenchTabPosition {
	return (
		input === 1 ||
		input === 2 ||
		input === 3 ||
		input === 4 ||
		input === 5 ||
		input === 6 ||
		input === 7 ||
		input === 8 ||
		input === 9
	);
}

export const workbenchProjectInput: ActionInputValidation<WorkbenchProjectInput> = {
	name: 'WorkbenchProjectInput',
	parse: (input) =>
		isRecord(input) && typeof input['projectId'] === 'string'
			? { success: true, data: { projectId: input['projectId'] } }
			: { success: false, code: 'expected-workbench-project-input' },
};

const sidebarScopeSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('all') }),
	z.strictObject({ kind: z.literal('project'), projectId: z.string() }),
	z.strictObject({ kind: z.literal('recents') }),
]);

export const workbenchSidebarScopeInput: ActionInputValidation<WorkbenchSidebarScope> = {
	name: 'WorkbenchSidebarScopeInput',
	parse: (input) => {
		const parsed = sidebarScopeSchema.safeParse(input);
		return parsed.success
			? { success: true, data: parsed.data }
			: { success: false, code: 'expected-workbench-sidebar-scope-input' };
	},
};

const workspaceActivationSchema = z
	.object({
		workspaceId: z.string(),
		creationReceipt: z
			.strictObject({
				directoryId: z.string().min(1),
				path: z.string().min(1),
				presentationId: z.string().min(1),
				projectId: z.string().min(1).nullable(),
				terminalContextId: z.string().min(1),
				workspaceId: z.string().min(1),
			})
			.optional(),
	})
	.refine(
		(input) =>
			input.creationReceipt === undefined ||
			input.creationReceipt.workspaceId === input.workspaceId,
	);

export const workbenchWorkspaceActivationInput: ActionInputValidation<WorkbenchWorkspaceActivationInput> =
	{
		name: 'WorkbenchWorkspaceActivationInput',
		parse: (input) => {
			const result = workspaceActivationSchema.safeParse(input);
			return result.success
				? { data: result.data, success: true }
				: { code: 'expected-workbench-workspace-activation-input', success: false };
		},
	};

export const workbenchProjectCreateInput: ActionInputValidation<WorkbenchProjectCreateInput> = {
	name: 'WorkbenchProjectCreateInput',
	parse: (input) =>
		isRecord(input) && typeof input['path'] === 'string' && input['path'].trim().length > 0
			? { success: true, data: { path: input['path'].trim() } }
			: { success: false, code: 'expected-workbench-project-create-input' },
};

export const workbenchProjectNewInput: ActionInputValidation<WorkbenchProjectNewInput> = {
	name: 'WorkbenchProjectNewInput',
	parse: (input) =>
		isRecord(input) && (input['folder'] === 'existing' || input['folder'] === 'new')
			? { success: true, data: { folder: input['folder'] } }
			: { success: false, code: 'expected-workbench-project-new-input' },
};

export const workbenchProjectRenameInput: ActionInputValidation<WorkbenchProjectRenameInput> = {
	name: 'WorkbenchProjectRenameInput',
	parse: (input) =>
		isRecord(input) &&
		typeof input['name'] === 'string' &&
		WorkbenchLabelSchema.safeParse(input['name']).success &&
		typeof input['projectId'] === 'string'
			? {
					success: true,
					data: {
						name: input['name'],
						projectId: input['projectId'],
					},
				}
			: { success: false, code: 'expected-workbench-project-rename-input' },
};

export const workbenchProjectReorderInput: ActionInputValidation<WorkbenchProjectReorderInput> = {
	name: 'WorkbenchProjectReorderInput',
	parse: (input) =>
		isRecord(input) &&
		typeof input['projectId'] === 'string' &&
		(input['beforeProjectId'] === null || typeof input['beforeProjectId'] === 'string')
			? {
					success: true,
					data: {
						beforeProjectId: input['beforeProjectId'],
						projectId: input['projectId'],
					},
				}
			: { success: false, code: 'expected-workbench-project-reorder-input' },
};

/** The folder a Worktree command reads Git in, if any; null for one that is none. */
function worktreeDirectory(
	input: Readonly<Record<string, unknown>>,
): { readonly directory?: string } | null {
	const directory = input['directory'];
	if (directory === undefined) return {};
	return typeof directory === 'string' ? { directory } : null;
}

export const workbenchWorktreeCreationInput: ActionInputValidation<WorkbenchWorktreeCreationInput> =
	{
		name: 'WorkbenchWorktreeCreationInput',
		parse: (input) => {
			const directory = isRecord(input) ? worktreeDirectory(input) : null;
			return isRecord(input) && directory !== null && typeof input['workspaceId'] === 'string'
				? { success: true, data: { ...directory, workspaceId: input['workspaceId'] } }
				: { success: false, code: 'expected-workbench-worktree-creation-input' };
		},
	};

export const workbenchWorktreeCheckoutInput: ActionInputValidation<WorkbenchWorktreeCheckoutInput> =
	{
		name: 'WorkbenchWorktreeCheckoutInput',
		parse: (input) => {
			const directory = isRecord(input) ? worktreeDirectory(input) : null;
			return isRecord(input) &&
				directory !== null &&
				typeof input['path'] === 'string' &&
				typeof input['workspaceId'] === 'string'
				? {
						success: true,
						data: { ...directory, path: input['path'], workspaceId: input['workspaceId'] },
					}
				: { success: false, code: 'expected-workbench-worktree-checkout-input' };
		},
	};

export const workbenchFocusedPanelWorktreeCheckoutInput: ActionInputValidation<WorkbenchFocusedPanelWorktreeCheckoutInput> =
	{
		name: 'WorkbenchFocusedPanelWorktreeCheckoutInput',
		parse: (input) =>
			isRecord(input) &&
			typeof input['panelId'] === 'string' &&
			typeof input['path'] === 'string' &&
			typeof input['presentationId'] === 'string' &&
			typeof input['workspaceId'] === 'string'
				? {
						success: true,
						data: {
							panelId: input['panelId'],
							path: input['path'],
							presentationId: input['presentationId'],
							workspaceId: input['workspaceId'],
						},
					}
				: { success: false, code: 'expected-workbench-focused-panel-worktree-checkout-input' },
	};

export const workbenchWorktreeRemovalInput: ActionInputValidation<WorkbenchWorktreeRemovalInput> = {
	name: 'WorkbenchWorktreeRemovalInput',
	parse: (input) => {
		const directory = isRecord(input) ? worktreeDirectory(input) : null;
		return isRecord(input) &&
			directory !== null &&
			(input['branch'] === null || typeof input['branch'] === 'string') &&
			typeof input['path'] === 'string' &&
			typeof input['terminalCount'] === 'number' &&
			Number.isSafeInteger(input['terminalCount']) &&
			input['terminalCount'] >= 0 &&
			typeof input['workspaceId'] === 'string'
			? {
					success: true,
					data: {
						...directory,
						branch: input['branch'],
						path: input['path'],
						terminalCount: input['terminalCount'],
						workspaceId: input['workspaceId'],
					},
				}
			: { success: false, code: 'expected-workbench-worktree-removal-input' };
	},
};

export const workbenchWorktreeResumeInput: ActionInputValidation<WorkbenchWorktreeResumeInput> = {
	name: 'WorkbenchWorktreeResumeInput',
	parse: (input) =>
		isRecord(input) &&
		isWorkbenchWorktreeFailureCause(input['cause']) &&
		typeof input['operationId'] === 'string' &&
		(input['workspaceId'] === undefined || typeof input['workspaceId'] === 'string')
			? {
					success: true,
					data: {
						cause: input['cause'],
						operationId: input['operationId'],
						workspaceId: input['workspaceId'],
					},
				}
			: { success: false, code: 'expected-workbench-worktree-resume-input' },
};

export const workbenchWorkspaceInput: ActionInputValidation<WorkbenchWorkspaceInput> = {
	name: 'WorkbenchWorkspaceInput',
	parse: (input) =>
		isRecord(input) && typeof input['workspaceId'] === 'string'
			? {
					success: true,
					data: {
						workspaceId: input['workspaceId'],
					},
				}
			: { success: false, code: 'expected-workbench-workspace-input' },
};

export const workbenchWorkspaceReorderInput: ActionInputValidation<WorkbenchWorkspaceReorderInput> =
	{
		name: 'WorkbenchWorkspaceReorderInput',
		parse: (input) =>
			isRecord(input) &&
			(input['beforeWorkspaceId'] === null || typeof input['beforeWorkspaceId'] === 'string') &&
			(input['projectId'] === null || typeof input['projectId'] === 'string') &&
			typeof input['workspaceId'] === 'string'
				? {
						success: true,
						data: {
							beforeWorkspaceId: input['beforeWorkspaceId'],
							projectId: input['projectId'],
							workspaceId: input['workspaceId'],
						},
					}
				: { success: false, code: 'expected-workbench-workspace-reorder-input' },
	};

const workspaceCreateSchema = z.union([
	z.strictObject({
		projectId: z.string().min(1),
		path: z.string().trim().min(1),
		machine: z.string().min(1).optional(),
	}),
	z.strictObject({
		projectId: z.string().min(1).nullable(),
		directoryId: z.string().min(1),
	}),
	z.strictObject({ projectId: z.string().min(1) }),
]);
export const workbenchWorkspaceCreateInput: ActionInputValidation<WorkbenchWorkspaceCreateInput> = {
	name: 'WorkbenchWorkspaceCreateInput',
	parse: (input) => {
		if (input === undefined) return { success: true, data: undefined };
		const result = workspaceCreateSchema.safeParse(input);
		return result.success
			? { success: true, data: result.data }
			: { success: false, code: 'expected-workbench-workspace-create-input' };
	},
};
const workspaceProjectSchema = z.strictObject({
	workspaceId: z.string().min(1),
	projectId: z.string().min(1).nullable(),
});
export const workbenchWorkspaceProjectInput: ActionInputValidation<WorkbenchWorkspaceProjectInput> =
	{
		name: 'WorkbenchWorkspaceProjectInput',
		parse: (input) => {
			const result = workspaceProjectSchema.safeParse(input);
			return result.success
				? { success: true, data: result.data }
				: { success: false, code: 'expected-workbench-workspace-project-input' };
		},
	};
const levelMachineSchema = z.string().min(1);
const workspaceMachineSchema = z.strictObject({
	machine: levelMachineSchema,
	workspaceId: z.string().min(1),
});
export const workbenchWorkspaceMachineInput: ActionInputValidation<WorkbenchWorkspaceMachineInput> =
	{
		name: 'WorkbenchWorkspaceMachineInput',
		parse: (input) => {
			const result = workspaceMachineSchema.safeParse(input);
			return result.success
				? { success: true, data: result.data }
				: { success: false, code: 'expected-workbench-workspace-machine-input' };
		},
	};
const tabMachineSchema = z.strictObject({
	machine: levelMachineSchema,
	tabId: z.string().min(1),
	terminalContextId: z.string().min(1),
});
export const workbenchTabMachineInput: ActionInputValidation<WorkbenchTabMachineInput> = {
	name: 'WorkbenchTabMachineInput',
	parse: (input) => {
		const result = tabMachineSchema.safeParse(input);
		return result.success
			? { success: true, data: result.data }
			: { success: false, code: 'expected-workbench-tab-machine-input' };
	},
};
const terminalMachineSchema = z.strictObject({
	machine: levelMachineSchema,
	machineName: z.string(),
	panelId: z.string().min(1),
	presentationId: z.string().min(1).optional(),
	tabId: z.string().min(1),
	terminalContextId: z.string().min(1),
});
export const workbenchTerminalMachineInput: ActionInputValidation<WorkbenchTerminalMachineInput> = {
	name: 'WorkbenchTerminalMachineInput',
	parse: (input) => {
		const result = terminalMachineSchema.safeParse(input);
		return result.success
			? { success: true, data: result.data }
			: { success: false, code: 'expected-workbench-terminal-machine-input' };
	},
};
const workspaceProjectCreateSchema = z.strictObject({
	workspaceId: z.string().min(1),
	name: WorkbenchLabelSchema,
});
export const workbenchWorkspaceProjectCreateInput: ActionInputValidation<WorkbenchWorkspaceProjectCreateInput> =
	{
		name: 'WorkbenchWorkspaceProjectCreateInput',
		parse: (input) => {
			const result = workspaceProjectCreateSchema.safeParse(input);
			return result.success
				? { success: true, data: result.data }
				: { success: false, code: 'expected-workbench-workspace-project-create-input' };
		},
	};

export const workbenchWorkspaceUpdateInput: ActionInputValidation<WorkbenchWorkspaceUpdateInput> = {
	name: 'WorkbenchWorkspaceUpdateInput',
	parse: (input) =>
		isRecord(input) &&
		typeof input['name'] === 'string' &&
		WorkbenchLabelSchema.safeParse(input['name']).success &&
		typeof input['workspaceId'] === 'string'
			? {
					success: true,
					data: {
						name: input['name'],
						workspaceId: input['workspaceId'],
					},
				}
			: { success: false, code: 'expected-workbench-workspace-update-input' },
};
