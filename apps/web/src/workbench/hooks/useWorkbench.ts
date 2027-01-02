import {
	navigationIconMessages,
	useOrchbeeIntl,
	workbenchMessages,
	workbenchTabMessages,
} from '@orchbee/i18n';
import type {
	ActionConfirmation,
	ActionAvailability,
	ActionExecution,
	ActionExecutionContext,
	ActionResult,
	ActionRuntime,
	ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutEvent } from '@orchbee/keyboard-shortcuts';
import type { ResizablePanelHandle } from '@orchbee/ui/components';
import {
	applyTabSelection,
	type TabStripChangeCallback,
	type TabStripCloseCallback,
	type TabStripNewTabRequest,
	TabStripOrientation,
	type TabStripSelectCallback,
	type TabStripTabCreationIntent,
} from '@orchbee/tab-strip';
import * as React from 'react';
import { flushSync } from 'react-dom';
import {
	TerminalPresentationIdSchema,
	type UserLaunchProfile,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import {
	DEFAULT_LEFT_PANEL_WIDTH,
	MAXIMUM_LEFT_PANEL_WIDTH,
	MINIMUM_LEFT_PANEL_WIDTH,
	readWorkbenchChildTerminalDrawerStart,
	readWorkbenchLeftPanelWidth,
	writeWorkbenchChildTerminalDrawerStart,
	writeWorkbenchLeftPanelWidth,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';
import {
	findWorkbenchWorkspace,
	sameSidebarScope,
	workspaceHoldsArea,
	type ProjectWorkspaceState,
	type WorkbenchActiveLocation,
	type WorkbenchPlace,
	type WorkbenchSidebarScope,
} from '../../project-workspace';
import type { UserSettingsControl } from '../../user-settings';
import {
	createWorkbenchCloseQuestionOption,
	type WorkbenchCloseQuestionOption,
} from '../model/createWorkbenchCloseQuestionOption';
import { createWorkbenchWorktreeDefaultsKeeper } from '../model/createWorkbenchWorktreeDefaultsKeeper';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type { WorkbenchWorktreeSettingId } from '../types/workbench-worktree-form';
import type { WorkbenchAgentSource } from '../types/workbench-agent-observation';
import type {
	WorkbenchChildTerminalCreation,
	WorkbenchChildTerminalCreationSource,
} from '../types/workbench-child-terminal-creation';
import type {
	WorkbenchHostActionCallback,
	WorkbenchNavigationPort,
	WorkbenchSettingOpenCallback,
	WorkbenchTerminalCreateCallback,
	WorkbenchTerminalFontSizeChangeCallback,
} from '../types/workbench-host-actions';
import type { WorkbenchLeaveWorkspaces } from '../types/workbench-leave-workspaces';
import type { WorkbenchOtherMachines } from '../types/workbench-other-machines';
import type { WorkbenchWebPages } from '../types/workbench-web-pages';
import { WORKBENCH_SEARCH_FILTERS, type WorkbenchSearchFilter } from '../types/workbench-search';
import type { WorkbenchSearchProviderArgumentPicker } from '../types/workbench-search-provider';
import type { StartWorkCommands } from '../types/workbench-start-work';
import type {
	WorkbenchProjectNavigationMessages,
	WorkbenchSidebarWorkspaceCreation,
	WorkbenchWorktreeCommands,
} from '../components/workbench-sidebar/types/workbench-sidebar-types';
import type {
	WorkbenchProjectCreationReceipt,
	WorkbenchProjectFolderAcquisition,
} from '../types/workbench-project-folder-acquisition';
import {
	useWorkbenchProjectCreation,
	type WorkbenchProjectCreationView,
} from '../components/workbench-project-creation/hooks/useWorkbenchProjectCreation';
import type { WorkbenchProjectCreationMessages } from '../components/workbench-project-creation/types/workbench-project-creation-messages';
import { createFocusedPanelBranchPicker } from '../model/createFocusedPanelBranchPicker';
import { createWorkbenchAreaMergePicker } from '../model/createWorkbenchAreaMergePicker';
import type { WorkbenchSidebarPresentation } from '../model/workbench-sidebar-presentation';
import { matchesWorkbenchProjectCreation } from '../model/matchesWorkbenchProjectCreation';
import {
	projectWorkbenchEmptyWorkspace,
	type WorkbenchEmptyWorkspace,
} from '../model/projectWorkbenchEmptyWorkspace';
import {
	createWorkbenchSearchState,
	transitionWorkbenchSearch,
	type WorkbenchSearchEvent,
	type WorkbenchSearchState,
} from '../components/workbench-search-surface/model/workbench-search-state';
import { workbenchSearchWorkspaceResultId } from '../components/workbench-search-surface/model/project-workbench-search-places';
import type { WorkbenchSearchPlace } from '../components/workbench-search-surface/model/workbench-search-result';
import {
	formatWorkbenchShortcut,
	WORKBENCH_SHORTCUTS,
	workbenchSearchEntryFilter,
	type WorkbenchScopedShortcutBinding,
	type WorkbenchScopedShortcutDefinition,
	type WorkbenchShortcutBindings,
} from '../utils/workbench-shortcuts';
import { WorkbenchKeyboardScopeRegistry } from '../../workbench-keyboard-scopes';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchAgentConfirmationChooseInput,
	type WorkbenchAgentCloseInput,
	type WorkbenchPanelTargetInput,
	type WorkbenchProjectNewInput,
	type WorkbenchTerminalCreateInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchMachineMovePorts } from '../actions/changeWorkspaceMachine';
import type { WorkbenchTabTitleEditorRequest } from '../actions/registerWorkbenchTabTitleAction';
import type { WorkbenchPanelNameEditorRequest } from '../actions/registerWorkbenchPanelNameAction';
import {
	findPanel,
	panelTerminal,
	type PanelContent,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchActionMenuEntry } from '../types/workbench-action-menu';
import type { NameDialogBlankRule } from '../components/name-dialog/NameDialog';
import { guardFileContentCloses } from '../model/guardFileContentCloses';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import { WorkbenchAgentPanelViews } from '../model/WorkbenchAgentPanelViews';
import type { WorkbenchDockedAreaReturn } from '../model/workbench-docked-layout';
import { WorkbenchMaximizedAreas } from '../model/WorkbenchMaximizedAreas';
import { useWorkbenchAreaFocus } from './useWorkbenchAreaFocus';
import { useWorkbenchFloatingWindowFrame } from './useWorkbenchFloatingWindowFrame';
import { useWorkbenchFloatingWindows } from './useWorkbenchFloatingWindows';
import {
	WorkbenchMoveMenu,
	type WorkbenchContentMoveMenuTarget,
	type WorkbenchTabMoveMenuTarget,
} from '../model/WorkbenchMoveMenu';
import { WorkbenchDragHover } from '../model/WorkbenchDragHover';
import { WorkbenchFloatDrop } from '../model/WorkbenchFloatDrop';
import { WorkbenchTabRowDrag } from '../model/WorkbenchTabRowDrag';
import type { WorkbenchLayoutStop } from '../model/resolveWorkbenchAreaFocusTarget';
import { listWorkbenchLayoutStops } from '../model/workbench-docked-layout';
import type { WorkbenchContentMoves } from '../components/workbench-panel-workspace/types/panel-workspace-view';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from '../model/WorkbenchProjectWorkspaceRuntime';
import { findActiveTerminalFocusTarget } from '../utils/workbench-terminal-focus-target';
import {
	hasWorkbenchExclusiveFocusSurface,
	isWorkbenchTabRowTarget,
} from '../utils/workbench-focus-dom';
import type { WorkbenchFloatingFrame } from '../types/workbench-floating-frame';
import type { WorkbenchFocusRouting, WorkbenchFront } from '../types/workbench-focus-routing';
import type {
	WorkbenchAgentConversationStart,
	WorkbenchAgentStartMachine,
	WorkbenchAgentStartPlace,
	WorkbenchAgentStartInput,
	WorkbenchWorkspaceAgentLaunch,
} from '../types/workbench-agent-start';
import {
	useWorkbenchAgentDialogs,
	type WorkbenchAgentStartDialogModel,
} from './useWorkbenchAgentDialogs';
import { agentCatalogOn, THIS_COMPUTER } from '../utils/agent-catalogs';
import { resolveActiveTerminalPresentationId } from '../utils/resolveActiveTerminalPresentationId';
import { resolveFocusedPanelContent } from '../utils/workbench-focused-panel-content';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import { folderOpening } from '../utils/folderOpening';
import { isUnclaimedEscape } from '../utils/isUnclaimedEscape';
import { navigationIconPickerMessages } from '../utils/navigationIconPickerMessages';
import { useWorkbenchMobileFocusRouter } from './useWorkbenchMobileFocusRouter';
import { useWorkbenchMoves, type WorkbenchMoves } from './useWorkbenchMoves';
import { useWorkbenchSidebarPresentation } from './useWorkbenchSidebarPresentation';
import {
	createSharedTab,
	createSharedTerminal,
	duplicateSharedTabs,
	getSharedTabCreationAvailability,
	getSharedTerminalCreationAvailability,
} from '../actions/workbench-shared-tab-creation';
import {
	createSharedPanelTerminal,
	type WorkbenchSharedPanelTerminalCreate,
} from '../actions/createSharedPanelTerminal';
import { closeReturningToTerminal } from '../actions/closeReturningToTerminal';
import { terminalActionScopeId } from '../actions/terminal-action-contracts';
import { panelFileActionScopeId } from '../utils/panelFileActionScopeId';
import { placeAfterShownTab } from '../utils/placeAfterShownTab';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import { resolveFocusedPanel } from '../utils/resolveFocusedPanel';
import type { WorkbenchMachineChoice } from '../types/workbench-machine-menu';
import type { WorkbenchConfiguredCommand } from '../types/workbench-configured-commands';
import { workbenchConfiguredCommandActionId } from '../actions/workbench-configured-command-action-id';
import { workbenchActionNotAppliedDescriptor } from '../actions/workbenchActionNotAppliedDescriptor';
import {
	findWorkbenchConfiguredCommandForKey,
	type WorkbenchConfiguredCommandKeys,
} from '../model/workbench-configured-command-keys';
import { useWorkbenchActions } from './useWorkbenchActions';
import { useWorkspaceCreationActivation } from './useWorkspaceCreationActivation';
import {
	useWorkbenchWorktreeForm,
	type WorkbenchWorktreeFormModel,
} from './useWorkbenchWorktreeForm';
import {
	useWorkbenchWorktreeRemoval,
	type WorkbenchWorktreeRemovalModel,
} from './useWorkbenchWorktreeRemoval';
import { useWorkbenchMachineMove, type WorkbenchMachineMoveModel } from './useWorkbenchMachineMove';
import {
	useWorkbenchLeftWorktrees,
	type WorkbenchLeftWorktreesAnswer,
	type WorkbenchLeftWorktreesOffer,
} from './useWorkbenchLeftWorktrees';
import {
	useWorkbenchAuthorityNotice,
	type WorkbenchAuthorityNoticeView,
} from './useWorkbenchAuthorityNotice';
import { useWorkbenchFocusRouting } from './useWorkbenchFocusRouting';
import {
	type WorkbenchNewTerminalMachines,
	useWorkbenchNewTabChoices,
} from './useWorkbenchNewTabChoices';
import type { WorkbenchTerminalFocusRequest } from '../model/resolveWorkbenchFocusTarget';
import {
	useWorkbenchShortcuts,
	type WorkbenchShortcutScopes,
	type WorkbenchShortcutSequenceNotice,
} from './useWorkbenchShortcuts';
import { useWorkbenchAgentNavigation } from './useWorkbenchAgentNavigation';
import { useWorkbenchAgentsOn } from './useWorkbenchAgentsOn';
import { useWorkbenchAreaDrags, type WorkbenchAreaDrags } from './useWorkbenchAreaDrags';
import { useWorkbenchAreaLayout, type WorkbenchAreaLayout } from './useWorkbenchAreaLayout';
import { useWorkbenchTabSelectionFocus } from './useWorkbenchTabSelectionFocus';
import { useWorkbenchTerminalLocationActivation } from './useWorkbenchTerminalLocationActivation';
import {
	useWorkbenchClientUpdate,
	type WorkbenchClientUpdateView,
} from './useWorkbenchClientUpdate';
import {
	useWorkbenchHostReplacement,
	type WorkbenchHostReplacementView,
} from './useWorkbenchHostReplacement';
import { useWorkbenchKeysAfterPress } from './useWorkbenchKeysAfterPress';
import type { WorkbenchClientUpdate } from '../types/workbench-client-update';
import type { WorkbenchAgentNavigationInput } from '../model/project-workbench-agent-overview';
import {
	terminalCloseWarningValues,
	type TerminalCloseImpact,
} from '../model/terminal-close-impact';
import {
	workbenchActiveLocationsEqual,
	type WorkbenchTerminalLocationActivationOrigin,
} from '../model/workbench-terminal-location-activation';

/** Search in a window that opens no files. */
const SEARCH_FILTERS_WITHOUT_FILES: readonly WorkbenchSearchFilter[] =
	WORKBENCH_SEARCH_FILTERS.filter((filter) => filter !== 'files');

/** How many results chosen in Search the Workbench remembers in a run, for Search to offer again. */
const SEARCH_RECENT_LIMIT = 20;

/** The scope whose copy of each Action Search prefers: that of the terminal or file the keys go to. */
function searchFocusScope(terminal: string | null, file: string | null): string | null {
	if (terminal !== null) return terminalActionScopeId(terminal);
	return file === null ? null : panelFileActionScopeId(file);
}

/** Search's notes of what was used in this run, with `id` the latest. */
function notedFirst(recent: readonly string[], id: string): readonly string[] {
	return [id, ...recent.filter((each) => each !== id)].slice(0, SEARCH_RECENT_LIMIT);
}

const ACTIVE_TAB_UNAVAILABLE = { code: 'active-tab-unavailable', kind: 'blocked' } as const;

/** An Area of Tabs, by its context, in the Workspace whose keys act on it. */
interface KeysArea {
	readonly area: string;
	readonly workspaceId: string;
}

/** The Area of Tabs the window's keys act on; null where no Workspace shows. */
function readKeysArea(runtime: WorkbenchProjectWorkspaceRuntime): KeysArea | null {
	const { activeLocation } = runtime.getSnapshot();
	const area = runtime.getFocusedTerminalContext()?.terminalContextId;
	return activeLocation.kind === 'workspace' && area !== undefined
		? { area, workspaceId: activeLocation.workspaceId }
		: null;
}

/** Whether the Area of Tabs left its Workspace, which is still there. */
function keysAreaLeft(
	runtime: WorkbenchProjectWorkspaceRuntime,
	{ area, workspaceId }: KeysArea,
): boolean {
	const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId);
	return workspace !== undefined && !workspaceHoldsArea(workspace, area);
}

/**
 * The close of those requested Tabs the context still holds, in its strip's order, which asks the
 * authority first.
 */
function sharedTabsClosure(activeContext: WorkbenchTerminalContext, tabIds: readonly string[]) {
	const requested = new Set(tabIds);
	return {
		tabIds: activeContext.tabModel
			.getSnapshot()
			.tabs.filter((tab) => requested.has(tab.id))
			.map((tab) => tab.id),
		terminalContextId: activeContext.terminalContextId,
		type: 'tabs-close-if-idle' as const,
	};
}

interface ResizableLayoutChangedMeta {
	readonly isUserInteraction: boolean;
}

/** An Action's question as the Workbench words it. */
interface WorkbenchActionConfirmationView {
	/** It appeared on its own, so its confirm answer counts only once it has shown for a second. */
	readonly appearsOnItsOwn: boolean;
	readonly cancelLabel: string;
	readonly confirmLabel: string;
	readonly defaultAnswer: 'cancel' | 'confirm';
	readonly description: string;
	/** Tells one question from the next, so each one shows its own second. */
	readonly id: number;
	/** The box it offers, empty at first; absent where it offers none. */
	readonly option?: { readonly description: string; readonly label: string } | undefined;
	readonly title: string;
}

/**
 * What the Tab row of an Area of Tabs other than the first docked one does, by the Area: it arranges,
 * selects, renames and closes its own Tabs, and a new Tab or a duplicate starts in it, as the keys act
 * there once a press or focus is in its row.
 */
interface WorkbenchAreaTabs {
	readonly change: (
		terminalContextId: string,
		...change: Parameters<TabStripChangeCallback>
	) => ReturnType<TabStripChangeCallback>;
	readonly close: (
		terminalContextId: string,
		...request: Parameters<TabStripCloseCallback>
	) => ReturnType<TabStripCloseCallback>;
	readonly rename: (terminalContextId: string, tabId: string) => void;
	/** Shows a Tab, and a floating window's Area in front of anything else the window holds. */
	readonly select: (
		terminalContextId: string,
		...input: Parameters<TabStripSelectCallback>
	) => ReturnType<TabStripSelectCallback>;
}

/** What a floating window does with its Area of Tabs as a whole, by the Area's terminal context. */
interface WorkbenchFloatingAreas {
	/** Closes the Area with all its Tabs, asking first. */
	readonly closeArea: (terminalContextId: string) => void;
	/** The window's own rows of its menu, docking it among them. */
	readonly menu: (terminalContextId: string) => readonly WorkbenchActionMenuEntry[];
}

export interface WorkbenchView {
	/** Present while Start Agent is open. */
	readonly agentStart: WorkbenchAgentStartDialogModel | undefined;
	readonly workspaceAgentLaunch: WorkbenchWorkspaceAgentLaunch | undefined;
	/** Esc, Cancel or the backdrop: closes Start Agent. */
	readonly closeAgentStart: () => void;
	/** Closes Start Agent and runs `workbench.agent.start-provider`. */
	readonly startAgent: (input: WorkbenchAgentStartInput) => void;
	/** Opens an Agent's earlier conversation in a new Tab; absent where none can open there. */
	readonly conversationStart: WorkbenchAgentConversationStart | undefined;
	/** The machine a new Tab of the current Workspace runs on, `local` for this computer. */
	readonly newTabMachine: string;
	/** Present while the worktree form is open. */
	readonly worktreeForm: WorkbenchWorktreeFormModel | undefined;
	/** Present while the question before a Worktree removal is open. */
	readonly worktreeRemoval: WorkbenchWorktreeRemovalModel | undefined;
	/** What the Workspace closed last left on disk, while the window offers to reopen or delete it. */
	readonly leftWorktrees: WorkbenchLeftWorktreesOffer | null;
	/** Present while the question before a Workspace goes to another machine is open. */
	readonly machineMove: WorkbenchMachineMoveModel | undefined;
	/** Opens Settings at one of the worktree form's defaults. */
	readonly openWorktreeSetting:
		| ((settingId: WorkbenchWorktreeSettingId, repository?: string) => void)
		| undefined;
	readonly authority: WorkbenchAuthorityNoticeView['authority'];
	readonly authorityNotice: WorkbenchAuthorityNoticeView['notice'];
	readonly progress: WorkbenchAuthorityNoticeView['progress'];
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	/** Answers about one Agent's confirmations, from its row's menu or the offer's buttons. */
	readonly chooseAgentConfirmation: (
		input: WorkbenchAgentConfirmationChooseInput,
		source: 'button' | 'menu',
	) => void;
	readonly closeAgentPanel: (input: WorkbenchAgentCloseInput) => void;
	readonly renameAgentPanel: (input: WorkbenchPanelTargetInput) => void;
	/** Places a level of the Session on the machine a Change machine row chose. */
	readonly changeMachine: (choice: WorkbenchMachineChoice) => void;
	/** Whether the active Workspace runs on another machine than the Session's, which holds its files. */
	readonly activeWorkspaceElsewhere: boolean;
	/** Whether the active Workspace's machine was deleted, so nothing holds its files any more. */
	readonly activeWorkspaceMachineDeleted: boolean;
	readonly actionScope: ActionScope;
	readonly cancelProjectWorkspaceConfirmation: () => void;
	/** The box a question before closing offers, for the questions the Panels ask themselves. */
	readonly closeQuestionOption: WorkbenchCloseQuestionOption;
	/** Gives the confirm answer, with whether the box the question offers was ticked. */
	readonly confirmProjectWorkspaceAction: (optionChosen: boolean) => void;
	/** Present when an authority decides the Panels, whose new terminals then show as it answers. */
	readonly createPanelTerminal: WorkbenchSharedPanelTerminalCreate;
	readonly setWorkspaceProject: (workspaceId: string, projectId: string | null) => void;
	readonly createWorkspaceProject: (workspaceId: string, name: string) => void;
	readonly deleteWorkspace: (workspaceId: string) => void;
	readonly isSidebarVisible: boolean;
	/**
	 * Docked beside the content, hidden, open over the content in a narrow window, or filling the
	 * window in the mobile layout.
	 */
	readonly sidebarPresentation: WorkbenchSidebarPresentation;
	/** Below 481 px wide: the bar replaces the Tab strip and the lists fill the window. */
	readonly mobileLayout: boolean;
	/** What each Panel running an Agent shows, its conversation or its terminal. */
	readonly agentPanelViews: WorkbenchAgentPanelViews;
	/** Touch sizes, which the mobile layout takes from 408 px high. */
	readonly touchSizes: boolean;
	/** The mobile layout's Tab list, filling the window. */
	readonly tabListOpen: boolean;
	readonly toggleTabList: () => void;
	/** Closes the Tab list and gives the keyboard back, to the terminal or what covers it. */
	readonly dismissTabList: () => void;
	/** Esc inside the Tab list closes it; a menu's own Esc stays in its portal, a drag's in the drag. */
	readonly onTabListKeyDown: (event: React.KeyboardEvent<HTMLElement>) => void;
	/** The current Workspace's name, which heads the Tab list. */
	readonly activeWorkspaceName: string | null;
	/** A press on the scrim closes the sidebar over the content and gives the keyboard back. */
	readonly onSidebarScrimPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
	/** Esc inside the overlay closes it; a menu's own Esc stays in its portal, a drag's in the drag. */
	readonly onSidebarOverlayKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
	/**
	 * Closes the sidebar over the content or the window and the Tab list, and leaves the keys where
	 * they are, as another surface opens over the content in their place.
	 */
	readonly closeSurfacesOverContent: () => void;
	/** The width the person gave the sidebar, in pixels, which its overlay takes too. */
	readonly sidebarWidth: number;
	/**
	 * Shift-free ← and → on the focused divider change the width in 10 px steps; Home and End keep the
	 * narrowest and the widest.
	 */
	readonly onSidebarDividerKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
	readonly leftPanelReference: React.RefObject<ResizablePanelHandle | null>;
	/**
	 * The docked sidebar's width as the window started, its panel's default. It stays the same from
	 * render to render, as a new default registers the panel again.
	 */
	readonly leftPanelSize: string;
	/** Starts a terminal Tab in the Area of Tabs whose row asks, wherever the keys are. */
	readonly newTab: (terminalContextId: string, request: TabStripNewTabRequest) => ActionExecution;
	/** The New Tab menu of an Area of Tabs, whose choices start their Tab there. */
	readonly newTabSections: ReturnType<typeof useWorkbenchNewTabChoices>['newTabSections'];
	/** How a new child terminal of a Panel starts, with the New Tab menu's choices. */
	readonly childTerminalCreation: (panelId: string) => WorkbenchChildTerminalCreation | undefined;
	/** The Agents a terminal that already runs can start, as its Panel's menus list them. */
	readonly terminalAgentStart: ReturnType<typeof useWorkbenchNewTabChoices>['terminalAgentStart'];
	/**
	 * Where every child terminal drawer starts below the top of its Panel's terminal area, as a share
	 * of that area, as this device last kept it; null before a person has moved a drawer's top edge.
	 */
	readonly childTerminalDrawerStart: number | null;
	/** Starts every drawer at `start` and keeps it on this device. */
	readonly resizeChildTerminalDrawer: (start: number) => void;
	readonly onCloseTabs: TabStripCloseCallback;
	/** Present when an authority decides the Tabs, which then show only as it answers. */
	readonly onTabsChange: TabStripChangeCallback;
	/** What a floating window does with its Area of Tabs as a whole. */
	readonly floatingAreas: WorkbenchFloatingAreas;
	/** The shown Workspace's floating window as the frame over its layout; null without Areas. */
	readonly floatingFrame: WorkbenchFloatingFrame | null;
	/** How this window shows each Workspace's floating window. */
	readonly floatingWindows: WorkbenchFloatingWindows;
	/**
	 * What the Tab rows of the docked Areas after the first and of the floating window do; the first
	 * docked one's follows the route.
	 */
	readonly areaTabs: WorkbenchAreaTabs;
	/** The menus and moves of whole Areas, and which docked Area this window maximizes. */
	readonly areaLayout: WorkbenchAreaLayout;
	/** Drags of whole Tabs and Areas; absent without the Area commands. */
	readonly areaDrags: WorkbenchAreaDrags | undefined;
	/** Where whole Tabs move, by a Tab's menu and the keyboard; absent without the Area commands. */
	readonly moves: WorkbenchMoves | undefined;
	/** The keyboard's Move to menu, and where a content of an Area can move. */
	readonly contentMoves: WorkbenchContentMoves;
	/** The Area of Tabs in the active Workspace's floating window; null where none holds one. */
	readonly floatingTerminalContext: WorkbenchTerminalContext | null;
	/**
	 * Gives the view of a file content the keys, where the focused Panel of the Area the keys act on
	 * shows it, under the conditions a request from another Client gives a file the keys.
	 */
	readonly focusFileContent: (contentId: string) => void;
	readonly getTabCreationAvailability: (
		terminalContextId: string,
		intent: TabStripTabCreationIntent,
	) => ActionAvailability;
	readonly onLayoutChanged: (
		layout: Readonly<Record<string, number>>,
		meta: ResizableLayoutChangedMeta,
	) => void;
	/** Returns the sidebar to its default width. */
	readonly resetSidebarWidth: () => void;
	/** Gives keyboard focus back to the current terminal, or to what covers it while something does. */
	readonly returnToTerminal: () => void;
	/**
	 * Opens a Tab in a Workspace at a directory as New Tab opens one, selected with the keys, for the
	 * File Bar's Open in Integrated Terminal.
	 */
	readonly openTerminalTab: (
		context: ActionExecutionContext,
		tab: { readonly cwd: string; readonly workspaceId: string },
	) => Promise<ActionResult<void>>;
	readonly onRootBlurCapture: (event: React.FocusEvent<HTMLDivElement>) => void;
	readonly onRootFocusCapture: (event: React.FocusEvent<HTMLDivElement>) => void;
	readonly shortcutScopeReference: React.RefObject<HTMLDivElement | null>;
	/** Where the File Bar family's regions register the keys they own. */
	readonly keyboardScopeRegistry: WorkbenchKeyboardScopeRegistry;
	/** What the status notice says about a `Mod+K` sequence, if anything. */
	readonly shortcutSequenceNotice: WorkbenchShortcutSequenceNotice | null;
	readonly sidebarShortcutId: string;
	/** Absent while a configured command holds the chord. */
	readonly sidebarShortcutLabel: string | undefined;
	readonly sidebarToggleLabel: string;
	readonly sidebarLabel: string;
	readonly projectLabel: string;
	readonly newWorkspaceLabel: string;
	readonly projectNavigationMessages: WorkbenchProjectNavigationMessages;
	/** What the rows that start work do besides opening a branch. */
	readonly startWork: StartWorkCommands;
	readonly projectCreation: WorkbenchProjectCreationView;
	readonly projectCreationMessages: WorkbenchProjectCreationMessages;
	/** The question an Action asks before it acts, while one is open. */
	readonly projectWorkspaceConfirmation: WorkbenchActionConfirmationView | null;
	readonly projectWorkspaceState: ProjectWorkspaceState;
	readonly removeProject: (projectId: string) => void;
	readonly reorderProject: (projectId: string, beforeProjectId: string | null) => Promise<unknown>;
	readonly moveWorkspace: (
		workspaceId: string,
		projectId: string | null,
		beforeWorkspaceId: string | null,
	) => Promise<unknown>;
	readonly renameProject: (projectId: string, name: string) => void;
	readonly searchLabel: string;
	readonly search: (returnFocus: HTMLElement) => void;
	/** Opens Search at Files, which Go to File does where Search offers them; null where it does not. */
	readonly searchFilesFromGoToFile: (() => void) | null;
	/** The filters Search offers; a window that opens no files offers no Files. */
	readonly searchFilters: readonly WorkbenchSearchFilter[];
	readonly searchState: WorkbenchSearchState;
	/** Pickers for Search's Actions whose choices the Workbench reads when the picker opens. */
	readonly searchArgumentPickerForAction: (
		actionId: string,
	) => WorkbenchSearchProviderArgumentPicker | undefined;
	readonly updateSearch: React.Dispatch<WorkbenchSearchEvent>;
	/** The results chosen in Search in this run, and the Workspaces shown, the latest first. */
	readonly searchRecent: readonly string[];
	/** Notes a result chosen in Search. */
	readonly chooseSearchResult: (resultId: string) => void;
	/**
	 * Goes to an Agent or Workspace chosen in Search by its prepared Action, which `start` runs, and
	 * hands its terminal the keys once it shows, as the sidebar's rows do.
	 */
	readonly reachSearchPlace: (place: WorkbenchSearchPlace, start: () => ActionExecution) => void;
	/** The Search filter whose window key an event presses, which Search answers while open. */
	readonly searchEntryFilter: (event: KeyboardShortcutEvent) => WorkbenchSearchFilter | null;
	/** The scope of the terminal in focus while Search is open, whose copy of a terminal's Action it lists. */
	readonly searchFocusScopeId: string | null;
	readonly searchShortcutId: string;
	readonly searchShortcutLabel: string | undefined;
	readonly settingsLabel: string;
	readonly settings: (() => void) | undefined;
	readonly shortcuts: (() => void) | undefined;
	/** What the rail shows of Update, present only while a newer version is offered or on its way. */
	readonly update: WorkbenchClientUpdateView | undefined;
	/** The question an Update asks before a Terminal Host replacement restarts every terminal. */
	readonly hostReplacement: WorkbenchHostReplacementView | null;
	readonly settingsShortcutLabel: string | undefined;
	readonly sidebarFocusRequest: number;
	/** Adds the File Bar or the file overlay to the region cycle while it shows. */
	readonly supplyFocusRegion: WorkbenchFocusRouting['supplyRegion'];
	/** Closes what the close key closes now, as a web page's own key does; whether it did. */
	readonly closeShown: ReturnType<typeof useWorkbenchActions>['closeShown'];
	/** Does what a menu's row is for once the menu has closed and given the keyboard back. */
	readonly afterMenu: WorkbenchFocusRouting['afterMenu'];
	/** Marks the terminal covered while the file overlay lies over it. */
	readonly coverTerminal: WorkbenchFocusRouting['coverTerminal'];
	/** Holds the keyboard's place for what the person asks to open, which takes it once it is there. */
	readonly beginTerminalHandover: WorkbenchFocusRouting['beginTerminalHandover'];
	/** Gives the keyboard back to what covers the terminal while something does, else to the terminal. */
	readonly returnKeyboard: WorkbenchFocusRouting['returnKeyboard'];
	readonly setTabTitle: (tabId: string) => void;
	/** Selects a Tab and gives the keyboard to the Panel it focused last; absent without routing. */
	readonly selectTab: TabStripSelectCallback | undefined;
	readonly nameEditor:
		| ((WorkbenchTabTitleEditorRequest | WorkbenchPanelNameEditorRequest) & {
				readonly draftTitle: string;
		  })
		| null;
	readonly nameEditorFinalFocus: () => HTMLElement | null;
	readonly nameEditorMessages: {
		readonly blank: NameDialogBlankRule;
		readonly cancel: string;
		readonly close: string;
		readonly nameTooLong: string;
		/** The automatic name an unnamed shared Tab keeps until one is typed. */
		readonly placeholder: string | undefined;
		readonly submit: string;
		readonly title: string;
	};
	readonly cancelNameEditor: () => void;
	readonly submitNameEditor: () => void;
	/** Reports a refusal or failure of an Action a person invoked, unless a surface already said it. */
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	readonly reportSessionSwitcherFailure: WorkbenchAuthorityNoticeView['reportSessionSwitcherFailure'];
	readonly updateNameEditor: (title: string) => void;
	/** The active Workspace's context; null while no Workspace is open. */
	readonly terminalContext: WorkbenchTerminalContext | null;
	readonly terminalAutoFocusAllowed: boolean;
	readonly terminalFocusRequest: WorkbenchTerminalFocusRequest | null;
	/** Gives the keyboard back to the shown terminal of the focused Panel. */
	readonly requestTerminalFocus: () => void;
	readonly hasVisibleTerminalTabs: boolean;
	/** Only a shared Workbench says anything in place of a Workspace's missing Tabs. */
	readonly emptyWorkspace: WorkbenchEmptyWorkspace | null;
	/** Double-clicking the content of a Workspace with no Tab starts one, as the New Tab control does. */
	readonly onEmptyContentDoubleClick: (event: React.MouseEvent<HTMLElement>) => void;
	readonly tabStripFocusRequest: number;
	/** The Area of Tabs whose Tab row that request is for; null for the first docked one. */
	readonly tabStripFocusArea: string | null;
	/** Shows or hides the Sidebar; where a key pressed its button, the keys go along with the button. */
	readonly toggleSidebar: (source?: 'button' | 'keyboard') => void;
	readonly toggleProjectExpansion: (projectId: string) => void;
	/**
	 * A press on the rail's tile of one Project, or of every Workspace for null: has the Sidebar list
	 * it, and shows the Sidebar where it hides. The tile of what the Sidebar shows already hides it,
	 * except where the Sidebar fills the window.
	 */
	readonly pressSidebarScope: (scope: WorkbenchSidebarScope) => void;
	readonly toggleRecentsExpansion: () => void;
	readonly activateWorkspace: (
		workspaceId: string,
		origin: WorkbenchTerminalLocationActivationOrigin,
	) => void;
	readonly updateWorkspace: (workspaceId: string, name: string) => void;
	/** Present when the authority reaches Git for its Workspaces. */
	readonly worktreeCommands: WorkbenchWorktreeCommands | undefined;
}

const NO_SCOPED_SHORTCUT_BINDINGS: readonly WorkbenchScopedShortcutBinding[] = Object.freeze([]);
const NO_WORKSPACES: readonly string[] = Object.freeze([]);

/** Whether a level's `machine` is another machine than this computer. */
function runsElsewhere(machine: string | undefined): boolean {
	return machine !== undefined && machine !== THIS_COMPUTER;
}

interface UseWorkbenchOptions {
	readonly actionRuntime: ActionRuntime;
	readonly agentObservationSource?: WorkbenchAgentSource | undefined;
	readonly authority: WorkbenchAuthority;
	/** A newer version of this window its host can switch to; absent where the host offers none. */
	readonly clientUpdate?: WorkbenchClientUpdate | undefined;
	readonly configuredCommandCatalog: readonly WorkbenchConfiguredCommand[];
	readonly configuredCommandKeys: WorkbenchConfiguredCommandKeys;
	/**
	 * What shows in front of the layout, as the file overlay does over the terminal, which takes the
	 * keys Search gives back to a place it covers; absent where nothing can. Keep it stable across
	 * renders.
	 */
	readonly front?: WorkbenchFront | undefined;
	/**
	 * The host's scope: the Workbench's Actions resolve under it, and Update registers in it, so the
	 * host's own surfaces run the rail's Action.
	 */
	readonly hostActionScope?: ActionScope | undefined;
	readonly isShortcutScopeActive: boolean;
	/** Asks about what closing Workspaces would lose; keep it stable across renders. */
	readonly leaveWorkspaces?: WorkbenchLeaveWorkspaces | undefined;
	/** Every terminal by the name the person finds it by; keep it stable across renders. */
	readonly nameTerminals: WorkbenchMachineMovePorts['nameTerminals'];
	readonly navigation?: WorkbenchNavigationPort | undefined;
	readonly onSettingOpen?: WorkbenchSettingOpenCallback | undefined;
	readonly onSettings: WorkbenchHostActionCallback | undefined;
	readonly onShortcuts?: WorkbenchHostActionCallback | undefined;
	readonly onTerminalFontSizeChange?: WorkbenchTerminalFontSizeChangeCallback | undefined;
	/** Where the Session's levels run, where remote nodes run and a machine is saved. */
	readonly otherMachines?: WorkbenchOtherMachines | undefined;
	readonly projectFolderAcquisition?: WorkbenchProjectFolderAcquisition | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** Whether the window opens files, which Search then finds in the shown Workspace. */
	readonly searchFilesOffered: boolean;
	/** The File Bar family's keys, where the File Bar is offered. */
	readonly scopedShortcutBindings?: readonly WorkbenchScopedShortcutBinding[] | undefined;
	readonly shortcutBindings: WorkbenchShortcutBindings;
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	/** The Session the window shows, by its name in lower case; null where the Client has none. */
	readonly session: string | null;
	readonly storage: WorkbenchLayoutStorage | undefined;
	readonly suppressClientUpdateFailureNotice?: boolean | undefined;
	readonly terminalSurfaceAvailable: boolean;
	/** The Session's settings, which the question before closing can change; absent where it has none. */
	readonly userSettings?: UserSettingsControl | undefined;
	readonly webPages?: WorkbenchWebPages | undefined;
	/** Whether Desktop shows pages in this window, where a Session that serves them opens new ones. */
	readonly webPagesShown: boolean;
}

export function useWorkbench({
	actionRuntime,
	agentObservationSource,
	authority,
	clientUpdate,
	configuredCommandCatalog,
	configuredCommandKeys,
	front,
	hostActionScope,
	isShortcutScopeActive,
	leaveWorkspaces,
	nameTerminals,
	navigation,
	onSettingOpen,
	onSettings,
	onShortcuts,
	onTerminalFontSizeChange,
	otherMachines,
	projectFolderAcquisition,
	projectWorkspaceRuntime,
	searchFilesOffered,
	session,
	scopedShortcutBindings = NO_SCOPED_SHORTCUT_BINDINGS,
	shortcutBindings,
	shortcutPlatform,
	storage,
	suppressClientUpdateFailureNotice = false,
	terminalSurfaceAvailable,
	userSettings,
	webPages,
	webPagesShown,
}: UseWorkbenchOptions): WorkbenchView {
	const intl = useOrchbeeIntl();
	const visibleShortcutLabel = (label: string | null): string | undefined =>
		label === null || configuredCommandKeys.heldLabels.has(label) ? undefined : label;
	const startAgentShortcutLabel = visibleShortcutLabel(
		formatWorkbenchShortcut('startAgent', shortcutPlatform, shortcutBindings),
	);
	// A close from this window lets the file views save or give up the text of the files it removes.
	const guardedAuthority = React.useMemo(
		() => guardFileContentCloses(authority, projectWorkspaceRuntime),
		[authority, projectWorkspaceRuntime],
	);
	const floatingWindows = useWorkbenchFloatingWindows(projectWorkspaceRuntime);
	const [hiddenDockedAreas] = React.useState(() => new WorkbenchHiddenDockedAreas());
	const authorityNotice = useWorkbenchAuthorityNotice(
		guardedAuthority,
		projectWorkspaceRuntime,
		floatingWindows,
		hiddenDockedAreas,
		startAgentShortcutLabel,
		otherMachines,
		webPages,
	);
	const { reportCloseStopAskingNotSaved, reportWorktreeDefaultsNotSaved } = authorityNotice;
	const closeQuestionOption = React.useMemo(
		() => createWorkbenchCloseQuestionOption(userSettings, reportCloseStopAskingNotSaved),
		[reportCloseStopAskingNotSaved, userSettings],
	);
	const keepWorktreeDefaults = React.useMemo(
		() => createWorkbenchWorktreeDefaultsKeeper(userSettings, reportWorktreeDefaultsNotSaved),
		[reportWorktreeDefaultsNotSaved, userSettings],
	);
	const pendingProjectWorkspaceConfirmation = React.useRef<
		((accepted: boolean, optionChosen?: boolean) => void) | null
	>(null);
	// Tells each question from the one before it.
	const confirmationCount = React.useRef(0);
	const [projectWorkspaceConfirmation, setProjectWorkspaceConfirmation] =
		React.useState<WorkbenchActionConfirmationView | null>(null);
	const projectWorkspaceState = React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribe,
		projectWorkspaceRuntime.getSnapshot,
		projectWorkspaceRuntime.getSnapshot,
	);
	const terminalContext = projectWorkspaceRuntime.getActiveTerminalContext();
	const tabModel = terminalContext?.tabModel;
	const readTabCount = () => tabModel?.getSnapshot().tabs.length ?? 0;
	const tabCount = React.useSyncExternalStore(
		tabModel?.subscribe ?? subscribeToNothing,
		readTabCount,
		readTabCount,
	);
	const sidebar = useWorkbenchSidebarPresentation(storage);
	const sidebarPresentation = sidebar.presentation;
	const isSidebarVisible = sidebarPresentation !== 'hidden';
	const resolveTerminalFocusTarget = useMemoizedFn(() =>
		terminalSurfaceAvailable ? resolveActiveTerminalPresentationId(projectWorkspaceRuntime) : null,
	);
	const areasLaidOut = guardedAuthority.changeAreas !== undefined;
	// The layout's stops for the region cycle, the docked Areas behind a maximized one included, which
	// the cycle shows as it reaches them; the mobile layout shows only the one that last had the keys.
	const layoutStops = useMemoizedFn((): readonly WorkbenchLayoutStop[] => {
		const { activeLocation } = projectWorkspaceRuntime.getSnapshot();
		const workspace =
			activeLocation.kind === 'workspace'
				? findWorkbenchWorkspace(projectWorkspaceRuntime.getSnapshot(), activeLocation.workspaceId)
				: undefined;
		if (workspace === undefined) return [];
		const shownAlone = sidebar.mobile
			? projectWorkspaceRuntime.getCurrentDockedArea(workspace)
			: null;
		return listWorkbenchLayoutStops(workspace).filter(
			(stop) =>
				stop.kind === 'file-bar' ||
				((shownAlone === null || stop.terminalContextId === shownAlone) &&
					(projectWorkspaceRuntime
						.getTerminalContext(stop.terminalContextId)
						?.tabModel.getSnapshot().activeTabId ?? null) !== null),
		);
	});
	// What the focused Panel of the Area the keys act on shows, where Areas lay Panels out.
	const focusedPanelContent = (): PanelContent | null =>
		areasLaidOut ? resolveFocusedPanelContent(projectWorkspaceRuntime) : null;
	const resolveFileFocusTarget = useMemoizedFn((): string | null => {
		const shown = focusedPanelContent();
		return shown?.kind === 'file' ? shown.contentId : null;
	});
	// A file or a page takes the keys in a terminal's place; null while that Panel shows a terminal or
	// there is none.
	const resolveContentFocusTarget = useMemoizedFn((): string | null => {
		const shown = focusedPanelContent();
		return shown === null || shown.kind === 'terminal' ? null : shown.contentId;
	});
	const focusFileContent = useMemoizedFn((contentId: string): void => {
		projectWorkspaceRuntime.claimFileContentInputFocus()?.(contentId);
	});
	const focusContent = useMemoizedFn((contentId: string): void => {
		if (focusedPanelContent()?.kind === 'file') focusFileContent(contentId);
		else projectWorkspaceRuntime.focusPage(contentId);
	});
	const contentFocusTarget = React.useMemo(
		() => ({
			focus: focusContent,
			release: () => projectWorkspaceRuntime.releasePages(),
			resolve: resolveContentFocusTarget,
		}),
		[focusContent, projectWorkspaceRuntime, resolveContentFocusTarget],
	);
	const watchFocusedArea = useMemoizedFn(() => {
		const before = readKeysArea(projectWorkspaceRuntime);
		return (): boolean => before !== null && keysAreaLeft(projectWorkspaceRuntime, before);
	});
	const focusAreas = React.useMemo(
		() =>
			areasLaidOut
				? {
						// The region cycle reaches an Area of Tabs as a whole: it shows, and then the keys go to
						// what its focused Panel shows.
						enter: (terminalContextId: string) =>
							projectWorkspaceRuntime.enterArea(terminalContextId),
						focused: () => projectWorkspaceRuntime.getFocusedArea(),
						layout: layoutStops,
						watchFocused: watchFocusedArea,
					}
				: undefined,
		[areasLaidOut, layoutStops, projectWorkspaceRuntime, watchFocusedArea],
	);
	const focusRouting = useWorkbenchFocusRouting({
		areas: focusAreas,
		contentTarget: contentFocusTarget,
		isSidebarVisible,
		isTabStripVisible: !sidebar.mobile || sidebar.tabListOpen,
		resolveTerminalTarget: resolveTerminalFocusTarget,
	});
	const claimTerminalInputFocus = useMemoizedFn(() => {
		if (!document.hasFocus() || hasWorkbenchExclusiveFocusSurface(document)) return undefined;
		const handover = focusRouting.beginTerminalHandover();
		return (asked: string): void => {
			const content = focusedPanelContent();
			const shown =
				content?.kind === 'processes' || content?.kind === 'usage'
					? content.contentId
					: resolveTerminalFocusTarget();
			if (shown === asked && document.hasFocus() && !hasWorkbenchExclusiveFocusSurface(document)) {
				handover.complete();
			}
		};
	});
	React.useLayoutEffect(
		() => projectWorkspaceRuntime.bindTerminalInputFocus(claimTerminalInputFocus),
		[claimTerminalInputFocus, projectWorkspaceRuntime],
	);
	// The Area of Tabs the keys act on can leave its Workspace, closed, merged or moved by any window,
	// taking the element that held the keyboard with it: the Area that takes the keys then takes the
	// keyboard too, or this window's own views where the floating window still shows them over it,
	// where nothing else holds it.
	const { returnKeyboard } = focusRouting;
	React.useEffect(() => {
		let keys = readKeysArea(projectWorkspaceRuntime);
		let frame: number | null = null;
		const unsubscribe = projectWorkspaceRuntime.subscribeClientView(() => {
			const before = keys;
			keys = readKeysArea(projectWorkspaceRuntime);
			if (before === null || keys === null || before.area === keys.area) return;
			if (before.workspaceId !== keys.workspaceId) return;
			if (!keysAreaLeft(projectWorkspaceRuntime, before)) return;
			if (frame !== null) cancelAnimationFrame(frame);
			// Once React has taken the Area away.
			frame = requestAnimationFrame(() => {
				frame = null;
				const active = document.activeElement;
				if (active === null || active === document.body) returnKeyboard();
			});
		});
		return () => {
			unsubscribe();
			if (frame !== null) cancelAnimationFrame(frame);
		};
	}, [projectWorkspaceRuntime, returnKeyboard]);
	const layoutFocusRouter = useWorkbenchMobileFocusRouter({
		focusRouting,
		hasTabs: tabModel !== undefined,
		sidebar,
	});
	const focusRouter = React.useMemo(
		() => ({
			beginTerminalHandover: focusRouting.beginTerminalHandover,
			focus: layoutFocusRouter.focus,
			getResolution: layoutFocusRouter.getResolution,
		}),
		[focusRouting.beginTerminalHandover, layoutFocusRouter.focus, layoutFocusRouter.getResolution],
	);
	// Wide windows show the horizontal strip; the mobile layout's Tab list is a vertical one.
	const tabStripOrientation = sidebar.mobile
		? TabStripOrientation.Vertical
		: TabStripOrientation.Horizontal;
	const [childTerminalDrawerStart, setChildTerminalDrawerStart] = React.useState(() =>
		readWorkbenchChildTerminalDrawerStart(storage),
	);
	const resizeChildTerminalDrawer = useMemoizedFn((start: number) => {
		setChildTerminalDrawerStart(start);
		writeWorkbenchChildTerminalDrawerStart(storage, start);
	});
	const [defaultLeftPanelWidth] = React.useState(() => readWorkbenchLeftPanelWidth(storage));
	// The width the person gave the Sidebar, which its panel returns to as the window lays it out anew.
	const leftPanelWidth = React.useRef(defaultLeftPanelWidth);
	const leftPanelReference = React.useRef<ResizablePanelHandle>(null);
	const keepLeftPanelWidth = useMemoizedFn((width: number) => {
		leftPanelWidth.current = width;
		writeWorkbenchLeftPanelWidth(storage, width);
	});
	const setLeftPanelWidth = useMemoizedFn((width: number) => {
		const next = Math.min(MAXIMUM_LEFT_PANEL_WIDTH, Math.max(MINIMUM_LEFT_PANEL_WIDTH, width));
		const panel = leftPanelReference.current;
		if (panel === null) return;
		// Kept first, as the layout change the resize makes returns the panel to the width kept.
		keepLeftPanelWidth(next);
		panel.resize(next);
	});
	const [searchState, updateSearch] = React.useReducer(
		transitionWorkbenchSearch,
		undefined,
		createWorkbenchSearchState,
	);
	const searchHasOpened = React.useRef(false);
	const searchReturnFocus = React.useRef<HTMLElement | null>(null);
	const nameReturnFocus = React.useRef<HTMLElement | null>(null);
	const [nameEditor, setNameEditor] = React.useState<
		| ((WorkbenchTabTitleEditorRequest | WorkbenchPanelNameEditorRequest) & {
				readonly draftTitle: string;
		  })
		| null
	>(null);
	const automaticNamePlaceholder = nameEditor?.unnamed === true ? nameEditor.title : undefined;
	const searchFilters = searchFilesOffered
		? WORKBENCH_SEARCH_FILTERS
		: SEARCH_FILTERS_WITHOUT_FILES;
	// A Workspace shown, however it came to show, is noted as a result chosen is, so Search lists the
	// Workspaces most recently shown first.
	const shownWorkspaceId =
		projectWorkspaceState.activeLocation.kind === 'workspace'
			? projectWorkspaceState.activeLocation.workspaceId
			: null;
	const [searchRecent, setSearchRecent] = React.useState<readonly string[]>(() =>
		shownWorkspaceId === null ? [] : [workbenchSearchWorkspaceResultId(shownWorkspaceId)],
	);
	// The Area of Tabs in the shown Workspace's floating window, as this window has its context.
	const floatingTerminalContextId =
		shownWorkspaceId === null
			? undefined
			: findWorkbenchWorkspace(projectWorkspaceState, shownWorkspaceId)?.floatingTerminalContextId;
	const floatingTerminalContext =
		floatingTerminalContextId === undefined
			? null
			: projectWorkspaceRuntime.getTerminalContext(floatingTerminalContextId);
	const [notedWorkspaceId, setNotedWorkspaceId] = React.useState(shownWorkspaceId);
	if (notedWorkspaceId !== shownWorkspaceId) {
		setNotedWorkspaceId(shownWorkspaceId);
		if (shownWorkspaceId !== null) {
			setSearchRecent((recent) =>
				notedFirst(recent, workbenchSearchWorkspaceResultId(shownWorkspaceId)),
			);
		}
	}
	const chooseSearchResult = useMemoizedFn((resultId: string): void => {
		setSearchRecent((recent) => notedFirst(recent, resultId));
	});
	const searchEntryFilter = useMemoizedFn(
		(event: KeyboardShortcutEvent): WorkbenchSearchFilter | null =>
			workbenchSearchEntryFilter(event, shortcutPlatform, shortcutBindings, scopedShortcutBindings),
	);
	// Search lists each Action once, preferring the copy of the terminal or file the keys go to.
	const searchFocusScopeId =
		searchState.kind === 'closed'
			? null
			: searchFocusScope(resolveTerminalFocusTarget(), resolveFileFocusTarget());
	const openSearch = useMemoizedFn((input: { readonly filter: WorkbenchSearchFilter }) => {
		searchHasOpened.current = true;
		if (
			searchReturnFocus.current === null &&
			typeof document !== 'undefined' &&
			typeof HTMLElement !== 'undefined' &&
			document.activeElement instanceof HTMLElement &&
			document.activeElement !== document.body &&
			document.activeElement !== document.documentElement
		) {
			searchReturnFocus.current = document.activeElement;
		}
		updateSearch({ filter: input.filter, type: 'open' });
	});
	const openSearchAtFiles = useMemoizedFn(() => openSearch({ filter: 'files' }));
	React.useEffect(() => {
		if (
			searchState.kind !== 'closed' ||
			searchHasOpened.current === false ||
			typeof document === 'undefined'
		) {
			return;
		}
		searchHasOpened.current = false;
		const returnFocus =
			searchReturnFocus.current?.isConnected === true
				? searchReturnFocus.current
				: (document.querySelector<HTMLElement>('[data-slot="workbench-rail-search"]') ??
					document.querySelector<HTMLElement>('[data-slot="workbench-sidebar-toggle"]') ??
					document.querySelector<HTMLElement>('[data-slot="workbench-rail-all"]'));
		searchReturnFocus.current = null;
		// What Search ran can take the keys in the same commit that closes it, as a file, a terminal's
		// find or the Search view does, or open a dialog that takes them after. Only keys that went
		// with Search's field go back, and never behind what now shows over their place: a file opened
		// over the terminal takes them there, also before it first shows, rather than shrinking to
		// picture-in-picture as the terminal takes them.
		const focusTaken = document.activeElement !== null && document.activeElement !== document.body;
		if (focusTaken || returnFocus === null || hasWorkbenchExclusiveFocusSurface(document)) return;
		if (front?.covers(returnFocus) === true) front.focus();
		else returnFocus.focus({ preventScroll: true });
	}, [front, searchState.kind]);
	const openNameEditor = useMemoizedFn(
		(request: WorkbenchTabTitleEditorRequest | WorkbenchPanelNameEditorRequest) => {
			nameReturnFocus.current = findActiveTerminalFocusTarget(projectWorkspaceRuntime);
			setNameEditor({ ...request, draftTitle: request.unnamed ? '' : request.title });
		},
	);
	const nameEditorFinalFocus = useMemoizedFn(() => {
		const capturedTarget = nameReturnFocus.current;
		return capturedTarget?.isConnected === true
			? capturedTarget
			: findActiveTerminalFocusTarget(projectWorkspaceRuntime);
	});
	React.useEffect(() => {
		if (nameEditor === null) return;
		const captured = nameEditor;
		const reconcile = (): void => {
			const context = projectWorkspaceRuntime.getTerminalContext(captured.terminalContextId);
			const tab = context?.panelWorkspaceStore
				.getSnapshot()
				.tabs.find((candidate) => candidate.tabId === captured.tabId);
			const panel =
				tab === undefined || !('panelId' in captured)
					? null
					: findPanel(tab.root, captured.panelId);
			const valid =
				tab !== undefined &&
				(!('panelId' in captured) ||
					(panel !== null &&
						panelTerminal(panel)?.primaryPresentation.presentationId === captured.presentationId));
			if (!valid) setNameEditor((current) => (current === captured ? null : current));
		};
		reconcile();
		return projectWorkspaceRuntime.subscribeTerminalTopology(reconcile);
	}, [nameEditor, projectWorkspaceRuntime]);
	// A start opens where its new terminal runs: a new Tab on its Workspace's machine and a split on
	// its Tab's. A new Worktree's Workspace runs on this computer.
	const agentStartMachine = useMemoizedFn<void, Parameters<WorkbenchAgentStartMachine>, string>(
		(place, workspaceId) => {
			const levels = otherMachines?.getSnapshot().placement?.levels;
			if (levels === undefined) return THIS_COMPUTER;
			switch (place) {
				case 'new-tab': {
					const location = projectWorkspaceRuntime.getSnapshot().activeLocation;
					const id =
						workspaceId ?? (location.kind === 'workspace' ? location.workspaceId : undefined);
					return (id === undefined ? undefined : levels.workspaces[id]) ?? THIS_COMPUTER;
				}
				case 'split-down':
				case 'split-right': {
					const tabId =
						projectWorkspaceRuntime
							.getFocusedTerminalContext()
							?.panelWorkspaceStore.getActiveTabId() ?? null;
					return (tabId === null ? undefined : levels.tabs[tabId]) ?? THIS_COMPUTER;
				}
				case 'new-worktree':
					return THIS_COMPUTER;
			}
		},
	);
	const agentCatalogOf = useMemoizedFn((place: WorkbenchAgentStartPlace) =>
		agentCatalogOn(authorityNotice.authority, agentStartMachine(place)),
	);
	const agentDialogs = useWorkbenchAgentDialogs({
		agentCatalog: authorityNotice.authority.agentCatalog,
		catalogOf: agentCatalogOf,
		projectWorkspaceRuntime,
	});
	const toggleSidebar = sidebar.toggle;
	const closeSidebarOverlay = sidebar.dismissOverlay;
	// The overlay and the full-window lists take the keyboard as they open, as the TUI's do.
	const sidebarOverlayOpen = sidebarPresentation === 'overlay' || sidebarPresentation === 'fill';
	const tabListOpen = sidebar.tabListOpen;
	const focusRegion = focusRouting.focus;
	React.useEffect(() => {
		if (sidebarOverlayOpen) focusRegion({ kind: 'direct', region: 'sidebar' });
	}, [focusRegion, sidebarOverlayOpen]);
	React.useEffect(() => {
		if (tabListOpen) focusRegion({ kind: 'direct', region: 'tab-strip' });
	}, [focusRegion, tabListOpen]);
	const worktreeForm = useWorkbenchWorktreeForm({
		onRefusalShown: authorityNotice.withdrawWorktreeRefusal,
		projectWorkspaceRuntime,
		storage,
		worktrees: authorityNotice.authority.worktrees,
	});
	// What opens becomes where the person is, unless they have moved on meanwhile.
	const workspaceActivation = useWorkspaceCreationActivation({
		activateWorkspace: (workspaceId) => activateWorkspace(workspaceId, 'other'),
		projectWorkspaceState,
		subscribeNavigation: projectWorkspaceRuntime.subscribeNavigation,
	});
	// One that is there already takes the keys too, once the menu or form it was chosen in has closed.
	const goToWorkspace = useMemoizedFn((workspaceId: string) =>
		focusRouting.afterMenu(() => activateWorkspace(workspaceId, 'pointer')),
	);
	const worktreeRemoval = useWorkbenchWorktreeRemoval({ projectWorkspaceRuntime });
	const leftWorktrees = useWorkbenchLeftWorktrees({
		workspaces: projectWorkspaceState.workspaces,
		worktrees: authorityNotice.authority.worktrees,
	});
	const { move: machineMove, request: askMachineMove } = useWorkbenchMachineMove({
		projectWorkspaceRuntime,
	});
	const { reportMachineMove, track } = authorityNotice;
	const machineMovePorts = React.useMemo<WorkbenchMachineMovePorts>(
		() => ({
			ask: askMachineMove,
			change: (context, change) => guardedAuthority.change(context, change),
			nameTerminals,
			track: async ({ machine, workspaceId }, move) => {
				const left = await track(
					{
						level: { kind: 'workspace', workspaceId },
						machine,
						type: 'machine-set',
						whenIdle: true,
					},
					move,
				);
				reportMachineMove(machine, left);
			},
		}),
		[askMachineMove, guardedAuthority, nameTerminals, reportMachineMove, track],
	);
	const formatCloseWarning = useMemoizedFn((impact: TerminalCloseImpact) =>
		intl.formatMessage(workbenchMessages.terminalCloseWarning, terminalCloseWarningValues(impact)),
	);
	const getNewTerminalAvailability = useMemoizedFn(
		(input: WorkbenchTerminalCreateInput): ActionAvailability =>
			getSharedTerminalCreationAvailability(projectWorkspaceRuntime, input),
	);
	const getTabCreationAvailability = useMemoizedFn(
		(terminalContextId: string, intent: TabStripTabCreationIntent) =>
			getSharedTabCreationAvailability(projectWorkspaceRuntime, intent, terminalContextId),
	);
	const createTerminal = useMemoizedFn<
		void,
		Parameters<WorkbenchTerminalCreateCallback>,
		ReturnType<WorkbenchTerminalCreateCallback>
	>((context, input) =>
		createSharedTerminal(context, input, {
			authority: authorityNotice.authority,
			beginTerminalHandover: focusRouting.beginTerminalHandover,
			runtime: projectWorkspaceRuntime,
		}),
	);
	const openTerminalTab = useMemoizedFn(
		(
			context: ActionExecutionContext,
			tab: { readonly cwd: string; readonly workspaceId: string },
		) =>
			createSharedTab(
				context,
				{ cwd: tab.cwd, placement: null },
				{
					authority: authorityNotice.authority,
					beginTerminalHandover: focusRouting.beginTerminalHandover,
					navigation,
					runtime: projectWorkspaceRuntime,
					workspaceId: tab.workspaceId,
				},
			),
	);
	const createPanelTerminal = useMemoizedFn<
		void,
		Parameters<WorkbenchSharedPanelTerminalCreate>,
		ReturnType<WorkbenchSharedPanelTerminalCreate>
	>((context, creation) =>
		createSharedPanelTerminal(context, creation, {
			authority: authorityNotice.authority,
			beginTerminalHandover: focusRouting.beginTerminalHandover,
			runtime: projectWorkspaceRuntime,
		}),
	);
	const changeSharedTabs = useMemoizedFn<
		void,
		Parameters<TabStripChangeCallback>,
		ReturnType<TabStripChangeCallback>
	>((context, change) => {
		const decider = authorityNotice.authority;
		switch (change.kind) {
			case 'tab-created-in-new-group':
				return createSharedTab(
					context,
					{ placement: { kind: 'new-group' } },
					{
						authority: decider,
						beginTerminalHandover: focusRouting.beginTerminalHandover,
						runtime: projectWorkspaceRuntime,
					},
				);
			case 'tabs-duplicated':
				return duplicateSharedTabs(context, change.tabIds, {
					authority: decider,
					onStopped: authorityNotice.reportDuplicationStopped,
					runtime: projectWorkspaceRuntime,
				});
			default: {
				const activeContext = projectWorkspaceRuntime.getActiveTerminalContext();
				return activeContext === null
					? ACTIVE_TAB_UNAVAILABLE
					: decider.change(context, {
							change,
							terminalContextId: activeContext.terminalContextId,
							type: 'tabs-changed',
						});
			}
		}
	});
	/**
	 * In the order the strip shows them, which is the order a set of Tabs closes in. As in the TUI,
	 * one Tab or a set closes unasked when nothing runs in any of them, which only the authority
	 * knows, and otherwise asks once for all of them.
	 */
	const closeSharedTabs = async (
		context: Parameters<TabStripCloseCallback>[0],
		decider: WorkbenchAuthority,
		request: Parameters<TabStripCloseCallback>[1],
		terminalContextId?: string,
	): Promise<ActionResult<void>> => {
		const activeContext =
			terminalContextId === undefined
				? projectWorkspaceRuntime.getActiveTerminalContext()
				: projectWorkspaceRuntime.getTerminalContext(terminalContextId);
		if (activeContext === null) return ACTIVE_TAB_UNAVAILABLE;
		const closure = sharedTabsClosure(activeContext, request.tabIds);
		const result = await closeReturningToTerminal(decider, context, closure, {
			focusAfterTabClose: actions.focusAfterTabClose,
			handover: focusRouting.beginTerminalHandover(),
			markLeft: request.markLeft,
		});
		if (result.kind !== 'blocked' || result.code !== 'confirmation-required') return result;
		// The question is its own Action, because this one has already asked the authority.
		actions.invoke(
			WORKBENCH_ACTION_IDS.closeTabConfirmed,
			{ tabIds: closure.tabIds, terminalContextId: closure.terminalContextId },
			context.source,
		);
		return { kind: 'unchanged' };
	};
	const closeAreaTabs = useMemoizedFn<
		void,
		Parameters<WorkbenchAreaTabs['close']>,
		ReturnType<WorkbenchAreaTabs['close']>
	>((terminalContextId, context, request) =>
		context.signal.aborted
			? { kind: 'cancelled' }
			: closeSharedTabs(context, authorityNotice.authority, request, terminalContextId),
	);
	const closeFloatingArea = useMemoizedFn((terminalContextId: string) => {
		actions.invoke(WORKBENCH_ACTION_IDS.closeFloatingArea, { terminalContextId }, 'button');
	});
	const renameAreaTab = useMemoizedFn((terminalContextId: string, tabId: string) => {
		actions.invoke(
			WORKBENCH_ACTION_IDS.setTabTitle,
			{ kind: 'open', tabId, terminalContextId },
			'context-menu',
		);
	});
	const floatingAreaMenu = useMemoizedFn(
		(terminalContextId: string): readonly WorkbenchActionMenuEntry[] => [
			...areaLayout.floatingDocks(terminalContextId).map(
				({ icon, id, label, run }): WorkbenchActionMenuEntry => ({
					icon,
					id,
					kind: 'command',
					label,
					onSelect: () => run('menu'),
				}),
			),
			{
				icon: 'add',
				id: 'new-floating-terminal',
				kind: 'command',
				label: intl.formatMessage(workbenchMessages.floatingWindowNewTerminal),
				onSelect: () =>
					actions.invoke(
						WORKBENCH_ACTION_IDS.createTerminal,
						{ groupId: null, terminalContextId },
						'menu',
					),
			},
		],
	);
	const [contentMoveMenu] = React.useState(
		() => new WorkbenchMoveMenu<WorkbenchContentMoveMenuTarget>(),
	);
	const [tabMoveMenu] = React.useState(() => new WorkbenchMoveMenu<WorkbenchTabMoveMenuTarget>());
	const [maximizedAreas] = React.useState(() => new WorkbenchMaximizedAreas());
	const [floatedAreas] = React.useState(() => new Map<string, WorkbenchDockedAreaReturn>());
	const showsOneArea = useMemoizedFn(() => sidebar.mobile);
	const [agentPanelViews] = React.useState(() => new WorkbenchAgentPanelViews(storage, session));
	const [floatDrop] = React.useState(() => new WorkbenchFloatDrop());
	const [tabRowDrag] = React.useState(
		() =>
			new WorkbenchTabRowDrag((terminalContextId) => {
				const context = projectWorkspaceRuntime.getTerminalContext(terminalContextId);
				return context?.tabModel.getSnapshot().tabs.map((tab) => tab.id) ?? [];
			}),
	);
	const giveAreaKeys = useMemoizedFn(() => {
		focusRouting.returnKeyboard();
	});
	const giveLostKeys = useMemoizedFn(() => {
		const { activeElement, body } = document;
		const lost =
			activeElement === null || activeElement === body || isWorkbenchTabRowTarget(activeElement);
		if (lost) giveAreaKeys();
	});
	const [dragHover] = React.useState(
		() => new WorkbenchDragHover(projectWorkspaceRuntime, floatingWindows, giveAreaKeys),
	);
	const floatingAreas = React.useMemo<WorkbenchFloatingAreas>(
		() => ({ closeArea: closeFloatingArea, menu: floatingAreaMenu }),
		[closeFloatingArea, floatingAreaMenu],
	);
	const closeTabs = useMemoizedFn<
		void,
		Parameters<TabStripCloseCallback>,
		ReturnType<TabStripCloseCallback>
	>((context, request) =>
		context.signal.aborted
			? { kind: 'cancelled' }
			: closeSharedTabs(context, authorityNotice.authority, request),
	);
	const actions = useWorkbenchActions({
		agentObservationSource,
		agentPanelViews,
		agentStartMachine,
		authority: authorityNotice.authority,
		beginWorkspaceActivation: workspaceActivation.begin,
		closeQuestionOption,
		contentMoveMenu,
		floatedAreas,
		floatingWindows,
		goToWorkspace,
		hiddenDockedAreas,
		maximizedAreas,
		configuredCommandCatalog,
		configuredCommandKeys,
		focusRouting: focusRouter,
		formatCloseWarning,
		getNewTerminalAvailability,
		hostActionScope,
		isSidebarVisible,
		keepWorktreeDefaults,
		leaveWorkspaces,
		machineMove: machineMovePorts,
		navigation,
		onNewTerminal: createTerminal,
		onSettingOpen,
		onSettings,
		onShortcuts,
		onTerminalFontSizeChange,
		openAgentStart: agentDialogs.openStart,
		openSearch,
		openTabTitleEditor: openNameEditor,
		openPanelNameEditor: openNameEditor,
		otherMachines,
		projectWorkspaceRuntime,
		projectWorkspaceState,
		reportActionOutcome: authorityNotice.reportActionOutcome,
		requestWorktreeForm: worktreeForm.request,
		requestWorktreeRemoval: worktreeRemoval.request,
		runtime: actionRuntime,
		searchFilters,
		showsOneArea,
		tabMoveMenu,
		tabStripOrientation,
		toggleSidebar,
		workspaceClosing: leftWorktrees.closing,
	});
	const update = useWorkbenchClientUpdate({
		clientUpdate,
		registrationScope: hostActionScope ?? actions.scope,
		reportFailed: authorityNotice.reportUpdateFailed,
		reportHostReplacementWithdrawn: authorityNotice.reportUpdateHostReplacementWithdrawn,
		reportInstall: authorityNotice.reportUpdateInstall,
		reportSessionUpdate: authorityNotice.reportSessionUpdate,
		reportUnavailable: authorityNotice.reportUpdateUnavailable,
		reportUpdatingMachines: authorityNotice.reportUpdatingMachines,
		reportWaiting: authorityNotice.reportUpdateWaiting,
		runtime: actionRuntime,
		scope: actions.scope,
		suppressFailureNotice: suppressClientUpdateFailureNotice,
	});
	const moves = useWorkbenchMoves({
		authority: authorityNotice.authority,
		invoke: actions.invoke,
		projectWorkspaceRuntime,
		tabMenu: tabMoveMenu,
	});
	const contentMoveEntries = moves?.contentEntries;
	const contentFloatRow = moves?.contentFloatRow;
	const contentMoves = React.useMemo<WorkbenchContentMoves>(
		() => ({
			entries: contentMoveEntries,
			floatRow: contentFloatRow,
			float: floatDrop,
			hover: dragHover,
			rowDrag: tabRowDrag,
			menu: contentMoveMenu,
			placeInRow: (terminalContextId) => {
				const context = projectWorkspaceRuntime.getTerminalContext(terminalContextId);
				return context === null ? 0 : placeAfterShownTab(context.tabModel.getSnapshot(), true);
			},
		}),
		[
			contentFloatRow,
			contentMoveEntries,
			contentMoveMenu,
			dragHover,
			floatDrop,
			projectWorkspaceRuntime,
			tabRowDrag,
		],
	);
	const areaLayout = useWorkbenchAreaLayout({
		afterMenu: focusRouting.afterMenu,
		authority: authorityNotice.authority,
		floatedAreas,
		hiddenDockedAreas,
		invoke: actions.invoke,
		invokeSelfReporting: actions.invokeSelfReporting,
		maximizedAreas,
		projectWorkspaceRuntime,
		returnKeyboard: focusRouting.returnKeyboard,
		showsOneArea,
	});
	const areaDrags = useWorkbenchAreaDrags({
		authority: authorityNotice.authority,
		float: floatDrop,
		giveKeysBack: giveLostKeys,
		hiddenDockedAreas,
		hover: dragHover,
		invoke: actions.invoke,
		rowDrag: tabRowDrag,
		projectWorkspaceRuntime,
	});
	const hostReplacement = useWorkbenchHostReplacement(clientUpdate);
	const startAgent = useMemoizedFn((input: WorkbenchAgentStartInput) => {
		// No stacked dialogs: New Worktree… closes Start Agent and its form opens in its place.
		agentDialogs.endStart(input.place === 'new-worktree');
		actions.invoke(WORKBENCH_ACTION_IDS.startAgent, input, 'button');
	});
	const startWorkspaceAgent = useMemoizedFn<
		undefined,
		Parameters<WorkbenchWorkspaceAgentLaunch['start']>,
		void
	>((workspaceId, providerId) => {
		actions.invoke(
			WORKBENCH_ACTION_IDS.startAgent,
			{ place: 'new-tab', providerId, workspaceId },
			'button',
		);
	});
	const openFolder = useMemoizedFn((place: WorkbenchPlace, projectId: string | null) => {
		const opening = folderOpening(projectWorkspaceRuntime.getSnapshot(), place, projectId);
		switch (opening.kind) {
			case 'enter':
				goToWorkspace(opening.workspaceId);
				return null;
			case 'create':
				return actions.invoke(
					WORKBENCH_ACTION_IDS.createWorkspace,
					{ ...place, projectId: opening.projectId },
					'menu',
				);
			case 'create-project':
				return actions.invoke(WORKBENCH_ACTION_IDS.createProject, { path: place.path }, 'button');
		}
	});
	const createNewFolderProject = useMemoizedFn((path: string) =>
		actions.invokeSelfReporting(WORKBENCH_ACTION_IDS.createProject, { path }, 'button'),
	);
	const activateCreatedProject = useMemoizedFn((receipt: WorkbenchProjectCreationReceipt) =>
		actions.invokeSelfReporting(
			WORKBENCH_ACTION_IDS.activateWorkspace,
			{ creationReceipt: receipt, workspaceId: receipt.workspaceId },
			'button',
		),
	);
	const isCreatedProjectActive = useMemoizedFn((receipt: WorkbenchProjectCreationReceipt) => {
		const location = projectWorkspaceRuntime.getSnapshot().activeLocation;
		return (
			location.kind === 'workspace' &&
			location.workspaceId === receipt.workspaceId &&
			(navigation === undefined || navigation.isActive?.(location) === true) &&
			matchesWorkbenchProjectCreation(projectWorkspaceRuntime, receipt)
		);
	});
	const projectCreation = useWorkbenchProjectCreation({
		acquisition: projectFolderAcquisition,
		activateCreatedProject,
		createNewFolderProject,
		isCreatedProjectActive,
		onDirectoryRefusalShown: authorityNotice.withdrawDirectoryRefusal,
		openFolder,
		scope: actions.scope,
		typedRuntime: actions.typedRuntime,
	});
	const worktrees = authorityNotice.authority.worktrees;
	const newFolderAvailable = projectFolderAcquisition?.newFolder !== undefined;
	const searchArgumentPickerForAction = React.useMemo(() => {
		const branchPicker =
			worktrees === undefined
				? undefined
				: createFocusedPanelBranchPicker({ intl, projectWorkspaceRuntime, worktrees });
		// The folder choices the sidebar's New Project menu offered before Search took it over.
		const newProjectPicker: WorkbenchSearchProviderArgumentPicker = {
			kind: 'options',
			options: [
				{
					id: 'existing',
					input: { folder: 'existing' },
					keywords: [],
					label: intl.formatMessage(workbenchMessages.workspaceOpenFolder),
				},
				...(newFolderAvailable
					? [
							{
								id: 'new',
								input: { folder: 'new' },
								keywords: [],
								label: intl.formatMessage(workbenchMessages.projectNewFolder),
							},
						]
					: []),
			],
			placeholder: intl.formatMessage(workbenchMessages.searchArgumentPlaceholder),
			prompt: intl.formatMessage(workbenchMessages.searchArgumentPrompt, {
				action: intl.formatMessage(workbenchMessages.projectNew),
			}),
		};
		return (actionId: string) => {
			switch (actionId) {
				case WORKBENCH_ACTION_IDS.openBranch:
					return branchPicker;
				case WORKBENCH_ACTION_IDS.newProject:
					return newProjectPicker;
				// Read as Search lists the Action, for the Area the keys act on then.
				case WORKBENCH_ACTION_IDS.mergeArea:
					return createWorkbenchAreaMergePicker({ intl, projectWorkspaceRuntime });
				default:
					return undefined;
			}
		};
	}, [intl, newFolderAvailable, projectWorkspaceRuntime, worktrees]);
	const createTabIn = useMemoizedFn(
		(terminalContextId: string, profile: UserLaunchProfile | null) => {
			actions.invoke(
				WORKBENCH_ACTION_IDS.createTerminal,
				{ groupId: null, terminalContextId, ...(profile === null ? {} : { profile }) },
				'context-menu',
			);
		},
	);
	// The Action that opens a page is registered by the opening itself, whose typed runtime the one
	// behind `actions.invoke` does not match.
	const createWebPageIn = useMemoizedFn((terminalContextId: string) => {
		const actionId = WORKBENCH_ACTION_IDS.createWebPage;
		const invocation = { scope: actions.scope, source: 'context-menu' } as const;
		authorityNotice.reportActionOutcome(
			invocation.source,
			() => actionRuntime.execute(actionId, { kind: 'in-area', terminalContextId }, invocation),
			workbenchActionNotAppliedDescriptor(actionId),
		);
	});
	const readMachineLevels = () => otherMachines?.getSnapshot().placement?.levels ?? null;
	const machineLevels = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		readMachineLevels,
		readMachineLevels,
	);
	const activeWorkspaceId =
		projectWorkspaceState.activeLocation.kind === 'workspace'
			? projectWorkspaceState.activeLocation.workspaceId
			: null;
	const activeWorkspaceElsewhere =
		activeWorkspaceId !== null && runsElsewhere(machineLevels?.workspaces[activeWorkspaceId]);
	const readWorkspacesOnDeletedMachines = () =>
		otherMachines?.getSnapshot().workspacesOnDeletedMachines ?? NO_WORKSPACES;
	const workspacesOnDeletedMachines = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		readWorkspacesOnDeletedMachines,
		readWorkspacesOnDeletedMachines,
	);
	const activeWorkspaceMachineDeleted =
		activeWorkspaceId !== null && workspacesOnDeletedMachines.includes(activeWorkspaceId);
	const agentsOn = useWorkbenchAgentsOn(authorityNotice.authority, machineLevels);
	const lookForAgentsOn = useMemoizedFn((machine: string) =>
		agentCatalogOn(authorityNotice.authority, machine)?.refresh(),
	);
	// A new Tab runs on its Workspace's machine, and a child terminal on its Panel's main terminal's.
	const newTerminalMachines = React.useMemo(
		(): WorkbenchNewTerminalMachines => ({
			child: (panelId) => {
				const context = projectWorkspaceRuntime.getFocusedTerminalContext();
				for (const tab of context?.panelWorkspaceStore.getSnapshot().tabs ?? []) {
					const panel = findPanel(tab.root, panelId);
					if (panel !== null) {
						const main = panelTerminal(panel);
						return (
							(main === null
								? undefined
								: machineLevels?.terminals[main.primaryPresentation.presentationId]) ??
							THIS_COMPUTER
						);
					}
				}
				return THIS_COMPUTER;
			},
			tab:
				(activeWorkspaceId === null ? undefined : machineLevels?.workspaces[activeWorkspaceId]) ??
				THIS_COMPUTER,
		}),
		[activeWorkspaceId, machineLevels, projectWorkspaceRuntime],
	);
	const startAgentIn = useMemoizedFn(
		(terminalContextId: string, providerId: WorkbenchAgentStartProvider) => {
			actions.invoke(
				WORKBENCH_ACTION_IDS.startAgent,
				{ place: 'new-tab', providerId, terminalContextId },
				'context-menu',
			);
		},
	);
	const startConversation = useMemoizedFn<
		undefined,
		Parameters<WorkbenchAgentConversationStart>,
		void
	>((providerId, conversation) => {
		actions.invoke(
			WORKBENCH_ACTION_IDS.startAgent,
			{ conversation, place: 'new-tab', providerId },
			'button',
		);
	});
	const createChildTerminalWith = useMemoizedFn(
		(
			panelId: string,
			launch:
				| { readonly profile: UserLaunchProfile }
				| { readonly agentStart: WorkbenchAgentStartProvider }
				| null,
			source: WorkbenchChildTerminalCreationSource,
		) => {
			actions.invoke(WORKBENCH_ACTION_IDS.createChildTerminal, { panelId, ...launch }, source);
		},
	);
	const startTerminalAgent = useMemoizedFn(
		(presentationId: string, providerId: WorkbenchAgentStartProvider) => {
			const terminal = TerminalPresentationIdSchema.safeParse(presentationId);
			if (!terminal.success) return;
			actions.invoke(
				WORKBENCH_ACTION_IDS.startAgentInTerminal,
				{ presentationId: terminal.data, providerId },
				'menu',
			);
			// The Agent starts where the person answers it, so the keys go to that terminal once the
			// menu that chose it has closed, whichever of the Panel's menus it was.
			focusRouting.beginTerminalHandover().complete();
		},
	);
	const pagesOpen = webPagesShown && authorityNotice.authority.webContents !== undefined;
	const { childTerminalCreation, conversationStart, newTabSections, terminalAgentStart } =
		useWorkbenchNewTabChoices({
			childTerminalActions: authorityNotice.authority.childTerminalActions === true,
			agentsOn,
			createChildTerminal: createChildTerminalWith,
			createTabIn,
			createWebPageIn: pagesOpen ? createWebPageIn : undefined,
			machines: newTerminalMachines,
			inWorkspace: projectWorkspaceState.activeLocation.kind === 'workspace',
			launchProfiles: authorityNotice.authority.launchProfiles,
			lookForAgentsOn,
			startAgentIn,
			startAgentInTerminal:
				authorityNotice.authority.startAgentInTerminal === undefined
					? undefined
					: startTerminalAgent,
			startConversation,
		});
	const invokeLocationActivation = useMemoizedFn(
		(targetLocation: WorkbenchActiveLocation, source: 'button' | 'keyboard' | 'pointer') => {
			// No Workspace opens by itself once none is left, so nothing activates it.
			if (targetLocation.kind !== 'workspace') throw new Error('Only a Workspace activates.');
			return actions.invoke(
				WORKBENCH_ACTION_IDS.activateWorkspace,
				{ workspaceId: targetLocation.workspaceId },
				source,
			);
		},
	);
	const selectTab = useWorkbenchTabSelectionFocus({
		beginTerminalHandover: focusRouting.beginTerminalHandover,
		projectWorkspaceRuntime,
		selectTab: navigation?.selectTab,
	});
	// An Area after the first docked one chooses its Tabs in its own model, the route following only
	// the first, while a plain choice hands the keyboard over as it does there.
	const selectFocusedAreaTab = useMemoizedFn<
		void,
		Parameters<TabStripSelectCallback>,
		ReturnType<TabStripSelectCallback>
	>((_context, input) => {
		const areaTabs = projectWorkspaceRuntime.getFocusedTerminalContext()?.tabModel;
		if (areaTabs === undefined) return ACTIVE_TAB_UNAVAILABLE;
		applyTabSelection(areaTabs, input);
		return { kind: 'completed' };
	});
	const selectInFocusedArea = useWorkbenchTabSelectionFocus({
		beginTerminalHandover: focusRouting.beginTerminalHandover,
		projectWorkspaceRuntime,
		selectTab: selectFocusedAreaTab,
	});
	const selectAreaTab = useMemoizedFn<
		void,
		Parameters<WorkbenchAreaTabs['select']>,
		ReturnType<WorkbenchAreaTabs['select']>
	>((terminalContextId, context, input) => {
		if (
			selectInFocusedArea === undefined ||
			projectWorkspaceRuntime.getTerminalContext(terminalContextId) === null
		) {
			return ACTIVE_TAB_UNAVAILABLE;
		}
		projectWorkspaceRuntime.enterArea(terminalContextId);
		return selectInFocusedArea(context, input);
	});
	const changeAreaTabs = useMemoizedFn<
		void,
		Parameters<WorkbenchAreaTabs['change']>,
		ReturnType<WorkbenchAreaTabs['change']>
	>((terminalContextId, context, change) => {
		switch (change.kind) {
			case 'tab-created-in-new-group':
				projectWorkspaceRuntime.focusArea(terminalContextId);
				return changeSharedTabs(context, change);
			case 'tabs-duplicated':
				return changeSharedTabs(context, change);
			default:
				return authorityNotice.authority.change(context, {
					change,
					terminalContextId,
					type: 'tabs-changed',
				});
		}
	});
	const areaTabs = React.useMemo<WorkbenchAreaTabs>(
		() => ({
			change: changeAreaTabs,
			close: closeAreaTabs,
			rename: renameAreaTab,
			select: selectAreaTab,
		}),
		[changeAreaTabs, closeAreaTabs, renameAreaTab, selectAreaTab],
	);
	const requestLocationTerminalFocus = useMemoizedFn(
		(targetLocation: WorkbenchActiveLocation): boolean => {
			if (
				!workbenchActiveLocationsEqual(
					projectWorkspaceRuntime.getSnapshot().activeLocation,
					targetLocation,
				)
			) {
				return false;
			}
			return focusRouting.requestTerminalFocus();
		},
	);
	const activateLocation = useWorkbenchTerminalLocationActivation({
		activeLocation: projectWorkspaceState.activeLocation,
		invokeLocationActivation,
		requestTerminalFocus: requestLocationTerminalFocus,
		terminalTargetAvailable:
			resolveTerminalFocusTarget() !== null || resolveContentFocusTarget() !== null,
	});
	const activateWorkspace = useMemoizedFn(
		(workspaceId: string, origin: WorkbenchTerminalLocationActivationOrigin) =>
			activateLocation({ kind: 'workspace', workspaceId }, origin),
	);
	const invokeAgentNavigation = useMemoizedFn((input: WorkbenchAgentNavigationInput) =>
		actions.invokeSelfReporting(WORKBENCH_ACTION_IDS.navigateAgent, input, 'button'),
	);
	const navigateAgent = useWorkbenchAgentNavigation({
		activeLocation: projectWorkspaceState.activeLocation,
		announceUnavailable: authorityNotice.reportAgentNavigationUnavailable,
		invokeAgentNavigation,
		projectWorkspaceRuntime,
		requestTerminalFocus: focusRouting.requestTerminalFocus,
		source: agentObservationSource,
	});
	// Search's place goes as a row of the sidebar goes, with Search's own prepared invocation; an
	// Agent's navigation says by itself when it cannot go, as it does for the sidebar.
	const reachSearchPlace = useMemoizedFn(
		(place: WorkbenchSearchPlace, start: () => ActionExecution): void => {
			if (place.kind === 'agent') {
				navigateAgent(
					{ presentationId: place.presentationId, workspaceId: place.workspaceId },
					start,
				);
				return;
			}
			activateLocation({ kind: 'workspace', workspaceId: place.workspaceId }, 'keyboard', () =>
				authorityNotice.reportActionOutcome('command-surface', start),
			);
		},
	);
	React.useEffect(() => {
		const formatActionMessage = (message: ActionConfirmation['title']) => {
			if (message.id === undefined) {
				throw new Error('A Workbench confirmation message must have a stable ID.');
			}
			return intl.formatMessage(
				{
					id: message.id,
					...(message.defaultMessage === undefined
						? {}
						: { defaultMessage: message.defaultMessage }),
				},
				message.values,
			);
		};
		const registration = actionRuntime.registerConfirmationPresenter(
			actions.scope,
			(confirmation, _invocation, signal) =>
				new Promise<boolean>((resolve) => {
					pendingProjectWorkspaceConfirmation.current?.(false);
					let settled = false;
					const { option } = confirmation;
					const finish = (accepted: boolean, optionChosen = false) => {
						if (settled) return;
						settled = true;
						if (accepted && optionChosen) option?.choose();
						signal.removeEventListener('abort', onAbort);
						if (pendingProjectWorkspaceConfirmation.current === finish) {
							pendingProjectWorkspaceConfirmation.current = null;
							setProjectWorkspaceConfirmation(null);
						}
						resolve(accepted);
					};
					const onAbort = () => finish(false);
					pendingProjectWorkspaceConfirmation.current = finish;
					confirmationCount.current += 1;
					setProjectWorkspaceConfirmation({
						appearsOnItsOwn: confirmation.appearsOnItsOwn === true,
						cancelLabel:
							confirmation.cancelLabel === undefined
								? intl.formatMessage(workbenchMessages.panelCancel)
								: formatActionMessage(confirmation.cancelLabel),
						confirmLabel: formatActionMessage(confirmation.confirmLabel),
						defaultAnswer: confirmation.defaultAnswer ?? 'cancel',
						description: formatActionMessage(confirmation.description),
						id: confirmationCount.current,
						option:
							option === undefined
								? undefined
								: {
										description: formatActionMessage(option.description),
										label: formatActionMessage(option.label),
									},
						title: formatActionMessage(confirmation.title),
					});
					signal.addEventListener('abort', onAbort, { once: true });
				}),
		);
		return () => {
			registration.dispose();
			pendingProjectWorkspaceConfirmation.current?.(false);
		};
	}, [actionRuntime, actions.scope, intl]);

	// A configured command's chord runs it before any window shortcut sees the key, as in the TUI.
	const invokeConfiguredCommandKey = useMemoizedFn((event: KeyboardEvent): boolean => {
		const commandId = findWorkbenchConfiguredCommandForKey(
			configuredCommandKeys,
			event,
			shortcutPlatform,
		);
		if (commandId === null) return false;
		const actionId = workbenchConfiguredCommandActionId(commandId);
		const invocation = { scope: actions.scope, source: 'keyboard' } as const;
		if (
			actionRuntime.resolveAction(actionId, undefined, invocation)?.availability.kind !== 'enabled'
		) {
			return false;
		}
		authorityNotice.reportActionOutcome(invocation.source, () =>
			actionRuntime.execute(actionId, undefined, invocation),
		);
		return true;
	});
	// A File Bar family shortcut runs its Action, with the input it declares, in the scope of the
	// region that owns its keys.
	const invokeScopedShortcut = useMemoizedFn(
		(definition: WorkbenchScopedShortcutDefinition, scope: ActionScope | undefined): boolean => {
			const invocation = { scope: scope ?? actions.scope, source: 'keyboard' } as const;
			if (
				actionRuntime.resolveAction(definition.actionId, definition.input, invocation)?.availability
					.kind !== 'enabled'
			) {
				return false;
			}
			authorityNotice.reportActionOutcome(invocation.source, () =>
				actionRuntime.execute(definition.actionId, definition.input, invocation),
			);
			return true;
		},
	);
	const [keyboardScopeRegistry] = React.useState(() => new WorkbenchKeyboardScopeRegistry());
	const [shortcutSequenceNotice, setShortcutSequenceNotice] =
		React.useState<WorkbenchShortcutSequenceNotice | null>(null);
	const shortcutScopes = React.useMemo<WorkbenchShortcutScopes>(
		() => ({
			bindings: scopedShortcutBindings,
			invoke: invokeScopedShortcut,
			registry: keyboardScopeRegistry,
			reportSequence: setShortcutSequenceNotice,
		}),
		[invokeScopedShortcut, keyboardScopeRegistry, scopedShortcutBindings],
	);
	const shortcutScopeReference = useWorkbenchShortcuts(
		isShortcutScopeActive,
		shortcutPlatform,
		shortcutBindings,
		actions.invokeShortcut,
		invokeConfiguredCommandKey,
		shortcutScopes,
	);
	useWorkbenchAreaFocus(projectWorkspaceRuntime, floatingWindows, shortcutScopeReference);
	useWorkbenchKeysAfterPress(projectWorkspaceRuntime, shortcutScopeReference, giveAreaKeys);

	// The sidebar, the Tab bar and the panels skip renders whose inputs keep their identity, so the
	// callbacks and message sets handed to them stay the same object from render to render.
	const refreshWorkspaceAgents = useMemoizedFn((workspaceId: string) =>
		lookForAgentsOn(agentStartMachine('new-tab', workspaceId)),
	);
	const workspaceAgentLaunch = React.useMemo(
		(): WorkbenchWorkspaceAgentLaunch | undefined =>
			agentsOn(THIS_COMPUTER)?.startable === true
				? {
						agentsIn: (workspaceId) =>
							agentsOn(machineLevels?.workspaces[workspaceId] ?? THIS_COMPUTER),
						refresh: refreshWorkspaceAgents,
						start: startWorkspaceAgent,
					}
				: undefined,
		[agentsOn, machineLevels, refreshWorkspaceAgents, startWorkspaceAgent],
	);
	const navigateAgentClosingOverlay = useMemoizedFn((input: WorkbenchAgentNavigationInput) => {
		closeSidebarOverlay();
		navigateAgent(input);
	});
	// Choosing a row closes the overlay; a drag making its Workspace current does not.
	const activateWorkspaceClosingOverlay = useMemoizedFn(
		(workspaceId: string, origin: WorkbenchTerminalLocationActivationOrigin) => {
			if (origin !== 'other') closeSidebarOverlay();
			activateWorkspace(workspaceId, origin);
		},
	);
	const chooseAgentConfirmation = useMemoizedFn(
		(input: WorkbenchAgentConfirmationChooseInput, source: 'button' | 'menu') => {
			// An answered offer leaves; a key that pressed its button goes back to the terminal.
			if (
				source === 'button' &&
				(document.activeElement?.closest('[data-slot="workbench-status-offer"]') ?? null) !== null
			) {
				findActiveTerminalFocusTarget(projectWorkspaceRuntime)?.focus();
			}
			actions.invoke(WORKBENCH_ACTION_IDS.chooseAgentConfirmation, input, source);
		},
	);
	const closeAgentPanel = useMemoizedFn(
		({ main, presentationId, ...panel }: WorkbenchAgentCloseInput) => {
			if (!main) {
				actions.invoke(
					WORKBENCH_ACTION_IDS.closeChildTerminalTarget,
					{ ...panel, presentationId },
					'menu',
				);
				return;
			}
			// A main terminal closes with its Panel.
			actions.invoke(WORKBENCH_ACTION_IDS.closePanelTarget, panel, 'menu');
		},
	);
	const renameAgentPanel = useMemoizedFn((input: WorkbenchPanelTargetInput) => {
		actions.invoke(WORKBENCH_ACTION_IDS.renamePanel, { kind: 'open', ...input }, 'menu');
	});
	const changeMachine = useMemoizedFn(({ level, machine, name }: WorkbenchMachineChoice) => {
		switch (level.kind) {
			case 'workspace':
				actions.invoke(
					WORKBENCH_ACTION_IDS.setWorkspaceMachine,
					{ machine, workspaceId: level.workspaceId },
					'menu',
				);
				return;
			case 'tab':
				actions.invoke(
					WORKBENCH_ACTION_IDS.setTabMachine,
					{ machine, tabId: level.tabId, terminalContextId: level.terminalContextId },
					'menu',
				);
				return;
			case 'terminal':
				// Each terminal goes by its own Presentation, a Panel's main terminal as well as a child.
				actions.invoke(
					WORKBENCH_ACTION_IDS.setTerminalMachine,
					{
						machine,
						machineName: name,
						panelId: level.panelId,
						presentationId: level.presentationId,
						tabId: level.tabId,
						terminalContextId: level.terminalContextId,
					},
					'menu',
				);
				return;
			case 'page':
				actions.invoke(
					WORKBENCH_ACTION_IDS.setWebPageMachine,
					{ contentId: level.contentId, machine },
					'menu',
				);
		}
	});
	const setWorkspaceProject = useMemoizedFn((workspaceId: string, projectId: string | null) => {
		actions.invoke(WORKBENCH_ACTION_IDS.setWorkspaceProject, { workspaceId, projectId }, 'menu');
	});
	const createWorkspaceProject = useMemoizedFn((workspaceId: string, name: string) => {
		actions.invoke(WORKBENCH_ACTION_IDS.createWorkspaceProject, { workspaceId, name }, 'button');
	});
	const createWorkspace = useMemoizedFn((input?: WorkbenchSidebarWorkspaceCreation) => {
		closeSidebarOverlay();
		if (input !== undefined && 'selectDirectory' in input) {
			const title = intl.formatMessage(workbenchMessages.projectCreateTitle);
			const otherMachinePlace = authorityNotice.authority.otherMachinePlace;
			if (otherMachinePlace === undefined) {
				projectCreation.requestWorkspaceDirectory(input.projectId, title);
				return;
			}
			// Beside a Workspace on another machine, the directory names a folder of that machine.
			void authorityNotice
				.track({ type: 'workspace-directory', projectId: input.projectId }, () =>
					otherMachinePlace(resolveFocusedPanel(projectWorkspaceRuntime)),
				)
				.then((place) => {
					if (place === null) {
						projectCreation.requestWorkspaceDirectory(input.projectId, title);
						return;
					}
					projectCreation.requestWorkspaceDirectory(input.projectId, title, {
						...place,
						help: intl.formatMessage(workbenchMessages.projectCreatePathOnMachine, {
							home: place.home === null ? 'unknown' : 'known',
							machine: authorityNotice.machineName(place.machine),
						}),
					});
				});
		} else actions.invoke(WORKBENCH_ACTION_IDS.createWorkspace, input, 'menu');
	});
	const newProject = useMemoizedFn((folder: WorkbenchProjectNewInput['folder']) => {
		closeSidebarOverlay();
		actions.invoke(WORKBENCH_ACTION_IDS.newProject, { folder }, 'menu');
	});
	const newWorkspaceShortcutLabel = visibleShortcutLabel(
		formatWorkbenchShortcut('newWorkspace', shortcutPlatform, shortcutBindings),
	);
	const newTerminalShortcutLabel = visibleShortcutLabel(
		formatWorkbenchShortcut('newTerminal', shortcutPlatform, shortcutBindings),
	);
	const startWork = React.useMemo<StartWorkCommands>(
		() => ({
			createWorkspace,
			newFolderAvailable,
			newProject,
			newTerminalShortcutLabel,
			newWorkspaceShortcutLabel,
		}),
		[
			createWorkspace,
			newFolderAvailable,
			newProject,
			newTerminalShortcutLabel,
			newWorkspaceShortcutLabel,
		],
	);
	const deleteWorkspace = useMemoizedFn((workspaceId: string) => {
		actions.invoke(WORKBENCH_ACTION_IDS.deleteWorkspace, { workspaceId }, 'menu');
	});
	const newTab = useMemoizedFn((terminalContextId: string, request: TabStripNewTabRequest) =>
		actions.invoke(
			WORKBENCH_ACTION_IDS.createTerminal,
			{
				groupId: request.groupId,
				...(request.index === undefined ? {} : { index: request.index }),
				terminalContextId,
			},
			request.source,
		),
	);
	const giveTerminalFocus = useMemoizedFn(() => focusRouting.beginTerminalHandover().complete());
	const returnToTerminal = useMemoizedFn(() => {
		closeSidebarOverlay();
		sidebar.dismissTabList();
		focusRouting.returnKeyboard();
	});
	const floatingFrame = useWorkbenchFloatingWindowFrame(
		floatingWindows,
		areasLaidOut ? shownWorkspaceId : null,
		returnToTerminal,
	);
	const projectNavigationMessages = React.useMemo(
		() => projectWorkbenchNavigationMessages(intl),
		[intl],
	);
	const removeProject = useMemoizedFn((projectId: string) => {
		actions.invoke(WORKBENCH_ACTION_IDS.removeProject, { projectId }, 'menu');
	});
	const reorderProject = useMemoizedFn(
		(projectId: string, beforeProjectId: string | null) =>
			actions.invoke(WORKBENCH_ACTION_IDS.reorderProject, { beforeProjectId, projectId }, 'pointer')
				.completion,
	);
	const moveWorkspace = useMemoizedFn(
		(workspaceId: string, projectId: string | null, beforeWorkspaceId: string | null) =>
			actions.invoke(
				WORKBENCH_ACTION_IDS.reorderWorkspace,
				{ beforeWorkspaceId, projectId, workspaceId },
				'pointer',
			).completion,
	);
	const renameProject = useMemoizedFn((projectId: string, name: string) => {
		actions.invoke(WORKBENCH_ACTION_IDS.renameProject, { name, projectId }, 'button');
	});
	const openSearchReturningFocus = useMemoizedFn((returnFocus: HTMLElement) => {
		closeSidebarOverlay();
		searchReturnFocus.current = returnFocus;
		actions.invoke(WORKBENCH_ACTION_IDS.openSearch, { filter: 'all' }, 'button');
	});
	const openWorktreeSetting = useMemoizedFn(
		(settingId: WorkbenchWorktreeSettingId, repository?: string) => {
			actions.invoke(
				WORKBENCH_ACTION_IDS.openSetting,
				{ ...(repository === undefined ? {} : { repository }), settingId },
				'button',
			);
		},
	);
	const openSettings = useMemoizedFn(() => {
		closeSidebarOverlay();
		actions.invoke(WORKBENCH_ACTION_IDS.openSettings, undefined, 'button');
	});
	const openShortcuts = useMemoizedFn(() => {
		closeSidebarOverlay();
		actions.invoke(WORKBENCH_ACTION_IDS.openShortcuts, undefined, 'button');
	});
	const setTabTitle = useMemoizedFn((tabId: string) => {
		const activeTerminalContext = projectWorkspaceRuntime.getActiveTerminalContext();
		if (activeTerminalContext === null) return;
		actions.invoke(
			WORKBENCH_ACTION_IDS.setTabTitle,
			{ kind: 'open', tabId, terminalContextId: activeTerminalContext.terminalContextId },
			'context-menu',
		);
	});
	const invokeToggleSidebar = useMemoizedFn((source: 'button' | 'keyboard' = 'button') => {
		if (source === 'keyboard' && !sidebar.mobile) {
			// The button a key pressed stands at its other place once this is drawn, and takes the keys
			// there, after the list that opens over the content has asked for them.
			flushSync(() => actions.invoke(WORKBENCH_ACTION_IDS.toggleSidebar, undefined, 'button'));
			shortcutScopeReference.current
				?.querySelector<HTMLElement>('[data-slot="workbench-sidebar-toggle"]')
				?.focus();
			return;
		}
		// The Sidebar leaves with its button and its list, and keys either of them held would be nowhere.
		const takesKeysAway =
			isSidebarVisible &&
			(document.activeElement?.closest('[data-slot="workbench-left-panel"]') ?? null) !== null;
		actions.invoke(WORKBENCH_ACTION_IDS.toggleSidebar, undefined, 'button');
		if (takesKeysAway) focusRouting.returnKeyboard();
	});
	const pressSidebarScope = useMemoizedFn((scope: WorkbenchSidebarScope) => {
		const listed = sameSidebarScope(projectWorkspaceState.sidebarScope, scope);
		if (isSidebarVisible && listed) {
			if (!sidebar.mobile) invokeToggleSidebar();
			return;
		}
		if (!listed) actions.invoke(WORKBENCH_ACTION_IDS.chooseSidebarScope, scope, 'button');
		if (!isSidebarVisible) invokeToggleSidebar();
	});
	const toggleProjectExpansion = useMemoizedFn((projectId: string) => {
		actions.invoke(WORKBENCH_ACTION_IDS.toggleProjectExpansion, { projectId }, 'button');
	});
	const toggleRecentsExpansion = useMemoizedFn(() => {
		actions.invoke(WORKBENCH_ACTION_IDS.toggleRecentsExpansion, undefined, 'button');
	});
	const updateWorkspace = useMemoizedFn((workspaceId: string, name: string) => {
		actions.invoke(WORKBENCH_ACTION_IDS.updateWorkspace, { name, workspaceId }, 'button');
	});
	const invokeAction = actions.invoke;
	const { reportWorktreeRemovalRefused } = authorityNotice;
	const worktreeCommands = React.useMemo<WorkbenchWorktreeCommands | undefined>(
		() =>
			worktrees === undefined
				? undefined
				: {
						addRepository: (workspaceId) =>
							invokeAction(WORKBENCH_ACTION_IDS.addWorkspaceRepository, { workspaceId }, 'menu'),
						branches: (workspaceId, text) => worktrees.branches(workspaceId, text),
						create: (input) => invokeAction(WORKBENCH_ACTION_IDS.createWorktree, input, 'menu'),
						discover: (workspaceId, directory) =>
							worktrees.discover(workspaceId, undefined, directory),
						open: (input) => invokeAction(WORKBENCH_ACTION_IDS.openBranch, input, 'menu'),
						refuse: reportWorktreeRemovalRefused,
						remove: (input) => invokeAction(WORKBENCH_ACTION_IDS.removeWorktree, input, 'menu'),
						resume: (input) =>
							invokeAction(WORKBENCH_ACTION_IDS.resumeWorktreeRemoval, input, 'menu'),
					},
		[invokeAction, reportWorktreeRemovalRefused, worktrees],
	);
	const answerLeftWorktrees = useMemoizedFn((answer: WorkbenchLeftWorktreesAnswer) =>
		leftWorktrees.answer((left) => {
			if (answer === 'delete') {
				return actions.invoke(WORKBENCH_ACTION_IDS.deleteLeftWorktrees, left, 'button');
			}
			const { name, named, path, projectId } = left;
			return actions.invoke(
				WORKBENCH_ACTION_IDS.createWorkspace,
				{ path, projectId, ...(named ? { name } : {}) },
				'button',
			);
		}),
	);

	return {
		leftWorktrees:
			leftWorktrees.left === null
				? null
				: {
						answer: answerLeftWorktrees,
						end: leftWorktrees.end,
						name: leftWorktrees.left.name,
						path: leftWorktrees.left.path,
					},
		agentStart: agentDialogs.start,
		workspaceAgentLaunch,
		closeAgentStart: agentDialogs.closeStart,
		reportActionOutcome: authorityNotice.reportActionOutcome,
		reportSessionSwitcherFailure: authorityNotice.reportSessionSwitcherFailure,
		startAgent,
		conversationStart,
		newTabMachine: newTerminalMachines.tab,
		worktreeForm: worktreeForm.form,
		worktreeRemoval: worktreeRemoval.removal,
		machineMove,
		openWorktreeSetting: onSettingOpen === undefined ? undefined : openWorktreeSetting,
		authority: authorityNotice.authority,
		authorityNotice: authorityNotice.notice,
		progress: authorityNotice.progress,
		navigateAgent: navigateAgentClosingOverlay,
		actionScope: actions.scope,
		activateWorkspace: activateWorkspaceClosingOverlay,
		cancelProjectWorkspaceConfirmation: () => pendingProjectWorkspaceConfirmation.current?.(false),
		closeQuestionOption,
		confirmProjectWorkspaceAction: (optionChosen) =>
			pendingProjectWorkspaceConfirmation.current?.(true, optionChosen),
		chooseAgentConfirmation,
		changeMachine,
		activeWorkspaceElsewhere,
		activeWorkspaceMachineDeleted,
		closeAgentPanel,
		renameAgentPanel,
		setWorkspaceProject,
		createWorkspaceProject,
		deleteWorkspace,
		isSidebarVisible,
		sidebarPresentation,
		mobileLayout: sidebar.mobile,
		agentPanelViews,
		touchSizes: sidebar.touch,
		tabListOpen,
		toggleTabList: sidebar.toggleTabList,
		dismissTabList: () => {
			sidebar.dismissTabList();
			focusRouting.returnKeyboard();
		},
		onTabListKeyDown: (event) => {
			if (!isUnclaimedEscape(event)) return;
			event.preventDefault();
			sidebar.dismissTabList();
			focusRouting.returnKeyboard();
		},
		activeWorkspaceName: findActiveWorkspaceName(projectWorkspaceState),
		onSidebarScrimPointerDown: (event) => {
			// The scrim is gone before the press's mousedown, which would land on the Workbench root and
			// blur the terminal again, so the press is cancelled.
			event.preventDefault();
			closeSidebarOverlay();
			focusRouting.returnKeyboard();
		},
		onSidebarOverlayKeyDown: (event) => {
			if (!isUnclaimedEscape(event)) return;
			event.preventDefault();
			closeSidebarOverlay();
			focusRouting.returnKeyboard();
		},
		closeSurfacesOverContent: () => {
			closeSidebarOverlay();
			sidebar.dismissTabList();
		},
		sidebarWidth: leftPanelWidth.current,
		onSidebarDividerKeyDown: (event) => {
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
			// The panel group has already moved the divider for these keys; the Sidebar takes its own
			// steps, and Home and End keep the narrowest and widest Sidebar the group gave it.
			switch (event.key) {
				case 'ArrowLeft':
				case 'ArrowRight':
					event.preventDefault();
					setLeftPanelWidth(leftPanelWidth.current + (event.key === 'ArrowLeft' ? -10 : 10));
					return;
				case 'End':
					setLeftPanelWidth(MAXIMUM_LEFT_PANEL_WIDTH);
					return;
				case 'Home':
					setLeftPanelWidth(MINIMUM_LEFT_PANEL_WIDTH);
					return;
			}
		},
		leftPanelReference,
		leftPanelSize: `${defaultLeftPanelWidth}px`,
		newTab,
		newTabSections,
		childTerminalCreation,
		terminalAgentStart,
		childTerminalDrawerStart,
		resizeChildTerminalDrawer,
		onCloseTabs: closeTabs,
		createPanelTerminal,
		onTabsChange: changeSharedTabs,
		floatingAreas,
		floatingFrame,
		floatingWindows,
		areaTabs,
		areaDrags,
		areaLayout,
		moves,
		contentMoves,
		floatingTerminalContext,
		focusFileContent,
		getTabCreationAvailability,
		onLayoutChanged: (_layout, meta) => {
			const panel = leftPanelReference.current;
			if (panel === null) return;
			if (meta.isUserInteraction) {
				keepLeftPanelWidth(panel.getSize().inPixels);
				return;
			}
			// As the Sidebar docks again, the panel group restores the layout it last had with it, in
			// shares of a width that may have changed since.
			panel.resize(leftPanelWidth.current);
		},
		resetSidebarWidth: () => setLeftPanelWidth(DEFAULT_LEFT_PANEL_WIDTH),
		returnToTerminal,
		openTerminalTab,
		onRootBlurCapture: focusRouting.onBlurCapture,
		onRootFocusCapture: focusRouting.onFocusCapture,
		shortcutScopeReference,
		keyboardScopeRegistry,
		shortcutSequenceNotice,
		sidebarShortcutId: WORKBENCH_SHORTCUTS.toggleSidebar.id,
		sidebarShortcutLabel: visibleShortcutLabel(
			formatWorkbenchShortcut('toggleSidebar', shortcutPlatform, shortcutBindings),
		),
		sidebarToggleLabel: intl.formatMessage(
			isSidebarVisible ? workbenchMessages.hideSidebar : workbenchMessages.showSidebar,
		),
		sidebarLabel: intl.formatMessage(workbenchMessages.sidebarLabel),
		projectLabel: intl.formatMessage(workbenchMessages.project),
		newWorkspaceLabel: intl.formatMessage(workbenchMessages.sidebarNewWorkspace),
		projectNavigationMessages,
		startWork,
		projectCreationMessages: {
			cancel: intl.formatMessage(workbenchMessages.resourceCancel),
			close: intl.formatMessage(workbenchMessages.resourceClose),
			create: intl.formatMessage(workbenchMessages.resourceCreate),
			folderAcquisitionFailureDismiss: intl.formatMessage(
				workbenchMessages.projectFolderAcquisitionDismiss,
			),
			folderAcquisitionFailureMessages: {
				'already-exists': intl.formatMessage(
					workbenchMessages.projectFolderAcquisitionAlreadyExists,
				),
				'invalid-name': intl.formatMessage(workbenchMessages.projectFolderAcquisitionInvalidName),
				'stale-parent': intl.formatMessage(workbenchMessages.projectFolderAcquisitionStaleParent),
				busy: intl.formatMessage(workbenchMessages.projectFolderAcquisitionBusy),
				'control-unavailable': intl.formatMessage(
					workbenchMessages.projectFolderAcquisitionControlUnavailable,
				),
				'dialog-failed': intl.formatMessage(workbenchMessages.projectFolderAcquisitionDialogFailed),
				'not-found': intl.formatMessage(workbenchMessages.projectFolderAcquisitionNotFound),
				'permission-denied': intl.formatMessage(
					workbenchMessages.projectFolderAcquisitionPermissionDenied,
				),
				'validation-failed': intl.formatMessage(
					workbenchMessages.projectFolderAcquisitionValidationFailed,
				),
			},
			folderAcquisitionFailureTitle: intl.formatMessage(
				workbenchMessages.projectFolderAcquisitionTitle,
			),
			folderRefusalMessages: {
				'directory-inaccessible': intl.formatMessage(
					workbenchMessages.workspaceSetupDirectoryRefusedInaccessible,
				),
				'directory-missing': intl.formatMessage(
					workbenchMessages.workspaceSetupDirectoryRefusedMissing,
				),
				'directory-unavailable': intl.formatMessage(
					workbenchMessages.workspaceSetupDirectoryRefusedUnavailable,
				),
				'not-a-directory': intl.formatMessage(
					workbenchMessages.workspaceSetupDirectoryRefusedNotADirectory,
				),
			},
			newFolderCreating: intl.formatMessage(workbenchMessages.projectNewFolderCreating),
			newFolderDescription: intl.formatMessage(workbenchMessages.projectNewFolderDescription),
			newFolderName: intl.formatMessage(workbenchMessages.projectNewFolderName),
			newFolderNameHint: intl.formatMessage(workbenchMessages.projectNewFolderNameHint),
			newFolderOpening: intl.formatMessage(workbenchMessages.projectNewFolderOpening),
			newFolderParent: intl.formatMessage(workbenchMessages.projectNewFolderParent),
			newFolderRetained: intl.formatMessage(workbenchMessages.projectNewFolderRetained),
			newFolderTitle: intl.formatMessage(workbenchMessages.projectNewFolderTitle),
			newFolderUnknown: intl.formatMessage(workbenchMessages.projectNewFolderUnknown),
			projectCreateDescription: intl.formatMessage(workbenchMessages.projectCreateDescription),
			projectCreatePath: intl.formatMessage(workbenchMessages.projectCreatePath),
			projectCreatePathDescription: intl.formatMessage(
				workbenchMessages.projectCreatePathDescription,
			),
			projectCreatePathPlaceholder: intl.formatMessage(
				workbenchMessages.projectCreatePathPlaceholder,
			),
			projectCreateTitle: intl.formatMessage(workbenchMessages.projectCreateTitle),
			selectFolder: intl.formatMessage(workbenchMessages.workspaceOpenFolder),
		},
		projectCreation,
		projectWorkspaceConfirmation,
		projectWorkspaceState,
		removeProject,
		reorderProject,
		moveWorkspace,
		renameProject,
		search: openSearchReturningFocus,
		searchArgumentPickerForAction,
		searchEntryFilter,
		searchFilesFromGoToFile: searchFilters.includes('files') ? openSearchAtFiles : null,
		searchFilters,
		searchFocusScopeId,
		searchRecent,
		searchState,
		chooseSearchResult,
		reachSearchPlace,
		searchLabel: intl.formatMessage(workbenchMessages.search),
		searchShortcutId: WORKBENCH_SHORTCUTS.search.id,
		searchShortcutLabel: visibleShortcutLabel(
			formatWorkbenchShortcut('search', shortcutPlatform, shortcutBindings),
		),
		settings: onSettings === undefined ? undefined : openSettings,
		settingsLabel: intl.formatMessage(workbenchMessages.settings),
		shortcuts: onShortcuts === undefined ? undefined : openShortcuts,
		update,
		hostReplacement,
		settingsShortcutLabel: visibleShortcutLabel(
			formatWorkbenchShortcut('settings', shortcutPlatform, shortcutBindings),
		),
		sidebarFocusRequest: focusRouting.sidebarFocusRequest,
		supplyFocusRegion: focusRouting.supplyRegion,
		closeShown: actions.closeShown,
		afterMenu: focusRouting.afterMenu,
		coverTerminal: focusRouting.coverTerminal,
		beginTerminalHandover: focusRouting.beginTerminalHandover,
		returnKeyboard: focusRouting.returnKeyboard,
		selectTab,
		setTabTitle,
		nameEditor,
		nameEditorFinalFocus,
		nameEditorMessages: {
			// Tab names remain fixed; a blank Panel name restores its creation fallback.
			blank:
				nameEditor !== null && 'panelId' in nameEditor
					? { kind: 'accept', help: intl.formatMessage(workbenchMessages.panelRenameHelp) }
					: { kind: 'refuse', reason: intl.formatMessage(workbenchMessages.nameRequired) },
			cancel: intl.formatMessage(workbenchMessages.resourceCancel),
			close: intl.formatMessage(workbenchMessages.resourceClose),
			nameTooLong: intl.formatMessage(workbenchMessages.nameTooLong),
			placeholder:
				nameEditor !== null && 'panelId' in nameEditor
					? nameEditor.fallbackTitle
					: automaticNamePlaceholder,
			submit: intl.formatMessage(workbenchMessages.renameSubmit),
			title: intl.formatMessage(
				nameEditor !== null && 'panelId' in nameEditor
					? workbenchMessages.panelRenameTitle
					: workbenchTabMessages.renameTab,
			),
		},
		cancelNameEditor: () => setNameEditor(null),
		submitNameEditor: () => {
			if (nameEditor === null) return;
			if ('panelId' in nameEditor) {
				actions.invoke(
					WORKBENCH_ACTION_IDS.renamePanel,
					{
						kind: 'commit',
						panelId: nameEditor.panelId,
						presentationId: nameEditor.presentationId,
						tabId: nameEditor.tabId,
						terminalContextId: nameEditor.terminalContextId,
						title: nameEditor.draftTitle,
					},
					'button',
				);
				setNameEditor(null);
				return;
			}
			actions.invoke(
				WORKBENCH_ACTION_IDS.setTabTitle,
				{
					kind: 'commit',
					tabId: nameEditor.tabId,
					terminalContextId: nameEditor.terminalContextId,
					title: nameEditor.draftTitle,
				},
				'button',
			);
			setNameEditor(null);
		},
		updateNameEditor: (title) => {
			setNameEditor((current) => (current === null ? null : { ...current, draftTitle: title }));
		},
		terminalContext,
		terminalAutoFocusAllowed: focusRouting.terminalAutoFocusAllowed,
		terminalFocusRequest: focusRouting.terminalFocusRequest,
		requestTerminalFocus: giveTerminalFocus,
		hasVisibleTerminalTabs: tabCount > 0,
		emptyWorkspace:
			tabCount > 0
				? null
				: projectWorkbenchEmptyWorkspace(
						projectWorkspaceState,
						intl,
						// Without a Panel only a new Tab serves Start Agent.
						agentDialogs.startOffered && agentsOn(newTerminalMachines.tab) !== undefined,
					),
		onEmptyContentDoubleClick: (event) => {
			if (!isPlainPrimaryPress(event) || tabCount > 0) return;
			actions.invoke(WORKBENCH_ACTION_IDS.createTerminal, { groupId: null }, 'pointer');
		},
		tabStripFocusRequest: focusRouting.tabStripFocusRequest,
		tabStripFocusArea: focusRouting.tabStripFocusArea,
		toggleSidebar: invokeToggleSidebar,
		toggleProjectExpansion,
		pressSidebarScope,
		toggleRecentsExpansion,
		updateWorkspace,
		updateSearch,
		worktreeCommands,
	};
}

/** A plain primary-button press, as the TUI's double-click shortcuts take. */
function isPlainPrimaryPress(event: React.MouseEvent<HTMLElement>): boolean {
	return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

function findActiveWorkspaceName(state: ProjectWorkspaceState): string | null {
	const location = state.activeLocation;
	if (location.kind !== 'workspace') return null;
	return state.workspaces.find((workspace) => workspace.id === location.workspaceId)?.name ?? null;
}

function projectWorkbenchNavigationMessages(
	intl: ReturnType<typeof useOrchbeeIntl>,
): WorkbenchProjectNavigationMessages {
	return {
		agentMenuClose: intl.formatMessage(workbenchMessages.panelClose),
		agentMenuConfirmations: intl.formatMessage(workbenchMessages.agentConfirmationMenu),
		agentMenuConfirmationsOff: intl.formatMessage(workbenchMessages.agentConfirmationOff),
		agentMenuConfirmationsRun: intl.formatMessage(workbenchMessages.agentConfirmationRun),
		agentMenuRename: intl.formatMessage(workbenchMessages.panelRenameMenu),
		workspaceMoveToProject: intl.formatMessage(workbenchMessages.workspaceMoveToProject),
		workspaceCreateProject: intl.formatMessage(workbenchMessages.workspaceCreateProject),
		workspaceUngroup: intl.formatMessage(workbenchMessages.workspaceUngroup),
		cancel: intl.formatMessage(workbenchMessages.resourceCancel),
		close: intl.formatMessage(workbenchMessages.resourceClose),
		closeWorkspace: intl.formatMessage(workbenchMessages.workspaceDelete),
		collapseProject: intl.formatMessage(workbenchMessages.projectCollapse),
		collapseRecents: intl.formatMessage(workbenchMessages.recentsCollapse),
		create: intl.formatMessage(workbenchMessages.resourceCreate),
		createWorkspace: intl.formatMessage(workbenchMessages.projectCreateWorkspace),
		dropEndOfProjects: intl.formatMessage(workbenchMessages.sidebarDropEndOfProjects),
		expandProject: intl.formatMessage(workbenchMessages.projectExpand),
		expandRecents: intl.formatMessage(workbenchMessages.recentsExpand),
		nameRequired: intl.formatMessage(workbenchMessages.nameRequired),
		nameTooLong: intl.formatMessage(workbenchMessages.nameTooLong),
		renameSubmit: intl.formatMessage(workbenchMessages.renameSubmit),
		projectMenuDissolve: intl.formatMessage(workbenchMessages.projectMenuDissolve),
		projectMenuRename: intl.formatMessage(workbenchMessages.projectMenuRename),
		projectOptions: intl.formatMessage(workbenchMessages.projectOptions),
		projectRenameTitle: intl.formatMessage(workbenchMessages.projectRenameTitle),
		recents: intl.formatMessage(workbenchMessages.recents),
		workspaceMenuClose: intl.formatMessage(workbenchMessages.workspaceMenuClose),
		workspaceMenuNewProject: intl.formatMessage(workbenchMessages.workspaceMenuNewProject),
		iconMenu: intl.formatMessage(navigationIconMessages.menuChange),
		iconMenuReset: intl.formatMessage(navigationIconMessages.menuReset),
		iconPicker: navigationIconPickerMessages(intl),
		workspaceMenuRename: intl.formatMessage(workbenchMessages.workspaceMenuRename),
		workspaceMachineBlocked: intl.formatMessage(workbenchMessages.workspaceMachineBlocked),
		workspaceMachineDisconnected: intl.formatMessage(
			workbenchMessages.workspaceMachineDisconnected,
		),
		workspaceOptions: intl.formatMessage(workbenchMessages.workspaceOptions),
		workspaceRenameTitle: intl.formatMessage(workbenchMessages.workspaceRenameTitle),
	};
}
