import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
	ViewProgress,
} from '@orchbee/ui/components';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	keyboardShortcutMessages,
	sessionSwitcherMessages,
	terminalSettingsMessages,
	useOrchbeeIntl,
	webPageMessages,
	workbenchMessages,
	workbenchTabMessages,
} from '@orchbee/i18n';
import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import type { TabStripDragDetach, TabTitleMark } from '@orchbee/tab-strip';
import * as React from 'react';
import { createPortal, flushSync } from 'react-dom';

import type { WorkbenchAgentNavigationSubscription } from './model/project-workbench-agent-overview';
import type { CSSProperties } from 'react';

import type { DesktopFileHostPort, FileSessionPort } from '../file-session';
import {
	findWorkbenchWorkspace,
	listDockedAreaContexts,
	listWorkspaceDockedContexts,
} from '../project-workspace';
import type { UserSettingsControl } from '../user-settings';
import {
	MAXIMUM_LEFT_PANEL_WIDTH,
	MINIMUM_LEFT_PANEL_WIDTH,
	type WorkbenchLayoutStorage,
} from '../workbench-layout-storage';
import { WorkbenchKeyboardScopeContext } from '../workbench-keyboard-scopes';
import { WorkbenchAgentConfirmationOffer } from './components/workbench-agent-confirmation-offer/WorkbenchAgentConfirmationOffer';
import { WorkbenchStatusOffer } from './components/workbench-status-offer/WorkbenchStatusOffer';
import type { WorkbenchTerminalsLeftChannel } from './model/WorkbenchTerminalsLeftChannel';
import { WorkbenchTerminalsLeftDialog } from './components/workbench-terminals-left-dialog/WorkbenchTerminalsLeftDialog';
import { WorkbenchAgentStartDialog } from './components/workbench-agent-start-dialog/WorkbenchAgentStartDialog';
import { WorkbenchActionContextMenuItems } from './components/workbench-action-context-menu-items/WorkbenchActionContextMenuItems';
import type {
	WorkbenchActionMenuChoice,
	WorkbenchActionMenuEntry,
} from './types/workbench-action-menu';
import type { WorkbenchPanelAgentConversations } from './types/workbench-panel-agent-conversations';
import { WorkbenchColumnToggle } from './components/workbench-column-toggle/WorkbenchColumnToggle';
import { WorkbenchConfirmationDialog } from './components/workbench-confirmation-dialog/WorkbenchConfirmationDialog';
import { WorkbenchEmptyWorkspace } from './components/workbench-empty-workspace/WorkbenchEmptyWorkspace';
import { WorkbenchMachineMarkText } from './components/workbench-machine-mark-text/WorkbenchMachineMarkText';
import { WorkbenchSidebar } from './components/workbench-sidebar/WorkbenchSidebar';
import type { WorkbenchOtherMachines } from './types/workbench-other-machines';
import { WorkbenchProjectCreation } from './components/workbench-project-creation/WorkbenchProjectCreation';
import { WorkbenchPanelWorkspace } from './components/workbench-panel-workspace/WorkbenchPanelWorkspace';
import { WorkbenchSearchSurface } from './components/workbench-search-surface/WorkbenchSearchSurface';
import { WorkbenchSessionDialogs } from './components/workbench-session-dialogs/WorkbenchSessionDialogs';
import { WorkbenchSessionSwitcher } from './components/workbench-session-switcher/WorkbenchSessionSwitcher';
import { WorkbenchAreaDrop } from './components/workbench-area-drop/WorkbenchAreaDrop';
import { WorkbenchFloatDropZone } from './components/workbench-float-drop-zone/WorkbenchFloatDropZone';
import {
	WorkbenchFloatingAreas,
	type WorkbenchFloatingAreasBeside,
	type WorkbenchFloatingFileBar,
} from './components/workbench-floating-areas/WorkbenchFloatingAreas';
import type { WorkbenchTabRowDrops } from './components/workbench-tab-bar/hooks/useWorkbenchTabRowDrop';
import { WorkbenchTabBar } from './components/workbench-tab-bar/WorkbenchTabBar';
import { WorkbenchMobileBar } from './components/workbench-mobile-bar/WorkbenchMobileBar';
import { WorkbenchTabList } from './components/workbench-tab-list/WorkbenchTabList';
import { WorkbenchWebPeek } from './components/workbench-web-peek/WorkbenchWebPeek';
import { NameDialog } from './components/name-dialog/NameDialog';
import { WorkbenchWorktreeFormDialog } from './components/workbench-worktree-form-dialog/WorkbenchWorktreeFormDialog';
import { WorkbenchWorktreeRemovalDialog } from './components/workbench-worktree-removal-dialog/WorkbenchWorktreeRemovalDialog';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchAgentConfirmationChooseInput,
} from './actions/workbench-action-ids';
import { EMPTY_WORKBENCH_SEARCH_PROVIDERS } from './constants/search-providers';
import { useWorkbench } from './hooks/useWorkbench';
import { useWorkbenchAgentPresentation } from './hooks/useWorkbenchAgentPresentation';
import { useWorkbenchTerminalsLeft } from './hooks/useWorkbenchTerminalsLeft';
import { useWorkbenchSessionAgentNotifications } from './hooks/useWorkbenchSessionAgentNotifications';
import { useWorkbenchActionShortcutLabel } from './hooks/useWorkbenchActionShortcutLabel';
import { useWorkbenchMachineMenu } from './hooks/useWorkbenchMachineMenu';
import { useWorkbenchAreaFolds } from './hooks/useWorkbenchAreaFolds';
import { useWorkbenchWindowView } from './hooks/useWorkbenchWindowView';
import { useWorkbenchSessionSwitcher } from './hooks/useWorkbenchSessionSwitcher';
import { useWorkbenchSessionSwitcherPlace } from './hooks/useWorkbenchSessionSwitcherPlace';
import type {
	WorkbenchFileBarHost,
	WorkbenchFileBarHostOptions,
	WorkbenchFileBarHostView,
} from './file-bar-host/workbench-file-bar-host-contract';
import type { WorkbenchConfiguredCommandKeysView } from './hooks/useWorkbenchConfiguredCommandKeys';
import { useWorkbenchTabStripMessages } from './hooks/useWorkbenchTabStripMessages';
import { FoldedAreaNames } from './components/workbench-tab-bar/components/folded-area-names/FoldedAreaNames';
import { describeFoldedArea } from './utils/describeFoldedArea';
import type { WorkbenchAreaReference, WorkbenchAuthority } from './types/workbench-authority';
import type { WorkbenchClientUpdate } from './types/workbench-client-update';
import type { WorkbenchTerminalActionShortcutLabels } from './types/workbench-terminal-action-shortcut-labels';
import type {
	WorkbenchHostActionCallback,
	WorkbenchNavigationPort,
	WorkbenchSettingOpenCallback,
	WorkbenchTerminalFontSizeChangeCallback,
} from './types/workbench-host-actions';
import type { WorkbenchShortcutPlatform } from './types/workbench-shortcut-platform';
import type { WorkbenchSearchProvider } from './types/workbench-search-provider';
import type { WorkbenchSearchSetting } from './types/workbench-search-settings';
import type { WorkbenchSessions } from './types/workbench-sessions';
import type {
	WorkbenchTerminalIsland,
	WorkbenchTerminalSurface,
} from './types/workbench-terminal-surface';
import type { WorkbenchAgentNotificationObserver } from './types/workbench-agent-notification';
import type {
	WorkbenchAgentNameSource,
	WorkbenchAgentSource,
} from './types/workbench-agent-observation';
import type { WorkbenchTerminalLastLines } from './types/workbench-terminal-last-lines';
import type { WorkbenchWorkspaceLocationSource } from './types/workbench-workspace-location';
import type { WorkbenchWebContentProfileChoice } from './types/workbench-web-contents';
import type { WorkbenchWebPageProfiles, WorkbenchWebPages } from './types/workbench-web-pages';
import type { WorkbenchProjectFolderAcquisition } from './types/workbench-project-folder-acquisition';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from './model/WorkbenchProjectWorkspaceRuntime';
import { workbenchEnvironmentMarkerView } from './model/workbenchEnvironmentMarkerView';
import { WorkbenchConversationSessions } from './model/WorkbenchConversationSessions';
import { WORKBENCH_RESIZE_TARGET_SIZE_PX } from './model/workbench-resize-target';
import {
	findFileBarPlace,
	findFileBarSplit,
	implicitWorkbenchDockedLayout,
	placeWorkbenchFileBar,
	readWorkbenchDockedLayout,
	WORKBENCH_AREA_MINIMUM,
	type WorkbenchDockedAreaPlace,
} from './model/workbench-docked-layout';
import {
	WorkbenchDockedLayout,
	type WorkbenchDockedFileBar,
} from './components/workbench-docked-layout/WorkbenchDockedLayout';
import { notificationSessionLabel } from './model/workbench-session-rows';
import type { WorkbenchEnvironmentMarker } from './types/workbench-environment-marker';
import {
	defaultWorkbenchShortcutBindings,
	type WorkbenchScopedShortcutBinding,
	type WorkbenchShortcutBindings,
} from './utils/workbench-shortcuts';
import { buildWorkbenchAgentRowMenu } from './utils/workbench-agent-row-menu';
import { subscribeToNothing } from './utils/subscribeToNothing';
import { useWebPageCommands } from './web-pages/useWebPageCommands';
import { useWebPageNames } from './web-pages/useWebPageNames';
import { useWebPageProfiles } from './web-pages/useWebPageProfiles';
import { useWebPageOpening } from './web-pages/useWebPageOpening';
import { useWebPagesSandboxed } from './web-pages/useWebPagesSandboxed';
import { useWorkbenchWebPageReferences } from './web-pages/useWorkbenchWebPageReferences';
import { useWorkbenchWebPages } from './web-pages/useWorkbenchWebPages';
import { useWorkbenchWebPeek } from './web-pages/useWorkbenchWebPeek';
import type { WorkbenchTerminalMenuTarget } from './components/workbench-panel-workspace/types/panel-workspace-view';
import type { PanelWebContent } from './components/workbench-panel-workspace/model/panel-workspace-state';
import styles from './Workbench.module.css';

const NO_CONFIGURED_COMMAND_KEYS: WorkbenchConfiguredCommandKeysView = {
	catalog: [],
	keys: { chords: new Map(), heldLabels: new Set(), notes: new Map(), taken: new Map() },
	takenBy: new Map(),
};

/** A Workbench without the File Bar shows none of it. */
function useNoFileBarView(): null {
	return null;
}

/** Stands for the one Area the window shows while no Workspace is open. */
const NO_WORKSPACE_AREA = '';
/** A menu button, whose press opens its menu rather than starting a drag of the row it stands in. */
const AREA_MENU = '[aria-haspopup="menu"]';
/** A row's own control, which a press focuses wherever the row stands. */
const ROW_CONTROL = 'button';
/** The File Bar's landmark, wherever it shows. */
const FILE_BAR = '[data-slot="file-bar"]';
/** A folded Area shown over the layout, below the layout's top row, reaches none of its edges. */
const FOLDED_AREA_PLACE: WorkbenchDockedAreaPlace = { end: false, start: false, top: false };

interface WorkbenchProps {
	readonly actionRuntime: ActionRuntime;
	/** The names the Server reports for Agents, which name Agent rows. */
	readonly agentNameSource?: WorkbenchAgentNameSource | undefined;
	readonly subscribeAgentNavigation?: WorkbenchAgentNavigationSubscription | undefined;
	readonly agentNotificationObserver?: WorkbenchAgentNotificationObserver | undefined;
	readonly agentObservationSource?: WorkbenchAgentSource | undefined;
	/** Decides the shared Workbench structure. */
	readonly authority: WorkbenchAuthority;
	/** A newer version of this window its host can switch to; absent where the host offers none. */
	readonly clientUpdate?: WorkbenchClientUpdate | undefined;
	/**
	 * What `useWorkbenchConfiguredCommandKeys` follows for the authority's configured commands, so the
	 * shortcut settings read the same result; without it the window offers no configured command.
	 */
	readonly configuredCommandKeys?: WorkbenchConfiguredCommandKeysView | undefined;
	/** The build the sidebar marks beside Settings; a release has none. */
	/** What only Desktop does for the File Bar; absent outside Desktop. */
	readonly desktopFileHost?: DesktopFileHostPort | undefined;
	readonly environmentMarker?: WorkbenchEnvironmentMarker | undefined;
	/**
	 * The File Bar, which a window that offers it loads before it shows the Workbench; without it the
	 * Workbench shows none of the File Bar. The Workbench reads it once, when it mounts.
	 */
	readonly fileBarHost?: WorkbenchFileBarHost | undefined;
	/** Where the File Bar's file sessions come from; without it the File Bar opens none. */
	readonly fileSessionPort?: FileSessionPort | undefined;
	/**
	 * The host's Action scope: the Workbench's Actions resolve under it, and Update registers in it,
	 * so the host's own surfaces, such as Settings' About, run the footer's Action.
	 */
	readonly hostActionScope?: ActionScope | undefined;
	readonly isShortcutScopeActive?: boolean | undefined;
	readonly layoutStorage?: WorkbenchLayoutStorage | undefined;
	readonly navigation?: WorkbenchNavigationPort | undefined;
	/** Opens Settings at one setting's row, as choosing a setting in Search does. */
	readonly onSettingOpen?: WorkbenchSettingOpenCallback | undefined;
	readonly onSettings?: WorkbenchHostActionCallback | undefined;
	readonly onShortcuts?: WorkbenchHostActionCallback | undefined;
	readonly onTerminalFontSizeChange?: WorkbenchTerminalFontSizeChangeCallback | undefined;
	/** Opens an external HTTPS link in the person's browser; absent where no external browser port is wired. */
	readonly openExternal?: ((target: string) => void) | undefined;
	readonly preferencesUnreadable?: boolean | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly projectFolderAcquisition?: WorkbenchProjectFolderAcquisition | undefined;
	readonly searchProviders?: readonly WorkbenchSearchProvider[] | undefined;
	/** The settings the Settings window shows, in its order, which Search lists. */
	readonly searchSettings?: readonly WorkbenchSearchSetting[] | undefined;
	/**
	 * This computer's Sessions, which the Session switcher after the sidebar button lists; without
	 * them, or before their first reading, the window shows no switcher.
	 */
	readonly sessions?: WorkbenchSessions | undefined;
	/**
	 * The keys of the File Bar family's shortcuts. With the File Bar they default to their platform
	 * defaults; without it there are none, whatever this says.
	 */
	readonly scopedShortcutBindings?: readonly WorkbenchScopedShortcutBinding[] | undefined;
	readonly shortcutBindings?: WorkbenchShortcutBindings | undefined;
	readonly shortcutPlatform: WorkbenchShortcutPlatform;
	/** Suppresses the window-level Update failure toast while another surface presents it. */
	readonly suppressClientUpdateFailureNotice?: boolean | undefined;
	readonly terminalActionShortcutLabels?: WorkbenchTerminalActionShortcutLabels | undefined;
	/** The last line of each terminal a picture in picture shows; without it the card shows none. */
	readonly terminalLastLines?: WorkbenchTerminalLastLines | undefined;
	/** Shows an Agent's terminal inside its conversation; absent where no terminal shows there. */
	readonly terminalIsland?: WorkbenchTerminalIsland | undefined;
	readonly terminalSurface?: WorkbenchTerminalSurface | undefined;
	/**
	 * The surfaces beside the Workbench, as About is, that say its notice of the terminals left on
	 * older Terminal Hosts and open its list of them.
	 */
	readonly terminalsLeft?: WorkbenchTerminalsLeftChannel | undefined;
	/** The user's settings, which the File Bar's views read and answer into; without them they keep defaults. */
	readonly userSettings?: UserSettingsControl | undefined;
	/** Desktop's web pages, which show in their Panels; without them a page shows as its card. */
	readonly webPages?: WorkbenchWebPages | undefined;
	/** Where each Workspace stands; without it the sidebar names Workspaces alone. */
	readonly workspaceLocationSource?: WorkbenchWorkspaceLocationSource | undefined;
	/**
	 * The saved machines the Session's levels run on, where remote nodes run: each level's mark and
	 * every level's Change machine.
	 */
	readonly otherMachines?: WorkbenchOtherMachines | undefined;
	/** Change machine's Manage machines…: Settings on Machines. */
	readonly onManageMachines?: (() => void) | undefined;
}

export function Workbench({
	actionRuntime,
	agentNameSource,
	agentNotificationObserver,
	agentObservationSource,
	authority,
	clientUpdate,
	configuredCommandKeys = NO_CONFIGURED_COMMAND_KEYS,
	desktopFileHost,
	environmentMarker,
	fileBarHost,
	fileSessionPort,
	hostActionScope,
	isShortcutScopeActive = true,
	layoutStorage,
	navigation,
	onSettingOpen,
	onSettings,
	onShortcuts,
	onTerminalFontSizeChange,
	openExternal,
	preferencesUnreadable = false,
	projectWorkspaceRuntime,
	projectFolderAcquisition,
	searchProviders = EMPTY_WORKBENCH_SEARCH_PROVIDERS,
	searchSettings,
	sessions,
	scopedShortcutBindings,
	shortcutBindings,
	shortcutPlatform,
	subscribeAgentNavigation,
	suppressClientUpdateFailureNotice = false,
	terminalActionShortcutLabels,
	terminalLastLines,
	terminalIsland,
	terminalSurface,
	terminalsLeft: terminalsLeftChannel,
	userSettings,
	webPages,
	workspaceLocationSource,
	otherMachines,
	onManageMachines,
}: WorkbenchProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const tabStripMessages = useWorkbenchTabStripMessages();
	const effectiveShortcutBindings =
		shortcutBindings ?? defaultWorkbenchShortcutBindings(shortcutPlatform);
	// The File Bar's Hooks run on every render of this Workbench or on none, so its host stays the one
	// the Workbench mounted with.
	const [mountedFileBarHost] = React.useState(fileBarHost);
	const effectiveScopedShortcutBindings =
		mountedFileBarHost === undefined
			? undefined
			: (scopedShortcutBindings ??
				mountedFileBarHost.defaultScopedShortcutBindings(shortcutPlatform));
	const shortcutLabelForAction = useWorkbenchActionShortcutLabel({
		configuredCommandKeys: configuredCommandKeys.keys,
		scopedShortcutBindings: effectiveScopedShortcutBindings,
		shortcutBindings: effectiveShortcutBindings,
		shortcutPlatform,
		terminalActionShortcutLabels,
	});
	// Only the File Bar, which is built from the view below, holds what closing a Workspace loses.
	const leaveWorkspaces = useMemoizedFn(
		(workspaceIds: readonly string[]): Promise<boolean> =>
			fileBarView?.leaveWorkspaces(workspaceIds) ?? Promise.resolve(true),
	);
	// The File Bar's overlay is what shows in front of the layout, over the terminal.
	const coveredByOverlay = useMemoizedFn(
		(element: HTMLElement): boolean => fileBarView?.fileOverlay.covers(element) ?? false,
	);
	const focusOverlay = useMemoizedFn((): void => fileBarView?.fileOverlay.focusFront());
	const front = React.useMemo(
		() => ({ covers: coveredByOverlay, focus: focusOverlay }),
		[coveredByOverlay, focusOverlay],
	);
	const webPagesSandboxed = useWebPagesSandboxed(webPages);
	const view = useWorkbench({
		actionRuntime,
		agentObservationSource,
		authority,
		clientUpdate,
		configuredCommandCatalog: configuredCommandKeys.catalog,
		configuredCommandKeys: configuredCommandKeys.keys,
		front,
		hostActionScope,
		isShortcutScopeActive,
		leaveWorkspaces,
		navigation,
		onSettingOpen,
		onSettings,
		onShortcuts,
		onTerminalFontSizeChange,
		otherMachines,
		projectFolderAcquisition,
		projectWorkspaceRuntime,
		searchFilesOffered: mountedFileBarHost !== undefined && fileSessionPort !== undefined,
		scopedShortcutBindings: effectiveScopedShortcutBindings,
		shortcutBindings: effectiveShortcutBindings,
		shortcutPlatform,
		storage: layoutStorage,
		suppressClientUpdateFailureNotice,
		terminalSurfaceAvailable: terminalSurface !== undefined,
		webPagesShown: webPagesSandboxed !== null,
	});
	const { navigateAgent } = view;
	React.useEffect(
		() => subscribeAgentNavigation?.(navigateAgent),
		[subscribeAgentNavigation, navigateAgent],
	);
	const terminalContext = view.terminalContext;
	const tabListShown = view.tabListOpen && terminalContext !== null;
	// The Session switcher follows the sidebar button, from the end of the button's place: in the
	// sidebar's top row while the sidebar shows, floating while it hides, and left out of the mobile
	// layout's bar and Tab list, which hold the button's row.
	let sessionSwitcherPlace: 'floating' | 'none' | 'sidebar' = 'none';
	if (view.sidebarPresentation !== 'hidden') sessionSwitcherPlace = 'sidebar';
	else if (!view.mobileLayout) sessionSwitcherPlace = 'floating';
	const sessionSwitcher = useWorkbenchSessionSwitcher({
		actionRuntime,
		actionScope: view.actionScope,
		report: view.reportSessionSwitcherFailure,
		reveal: view.toggleSidebar,
		sessions,
		shown: sessionSwitcherPlace !== 'none',
	});
	const sessionSwitcherReference = useWorkbenchSessionSwitcherPlace(
		view.shortcutScopeReference,
		sessionSwitcher !== null && sessionSwitcherPlace === 'floating',
	);
	// Where remote nodes run, every level's menu changes the machine it runs on, and the File Bar
	// offers the active Workspace's list while its machine was deleted.
	const machineMenu = useWorkbenchMachineMenu({
		choose: view.changeMachine,
		offered: authority.machinePlacement === true,
		onManageMachines,
		otherMachines,
	});
	// The Area of Tabs the keys act on, docked or floating, whose terminals alone take them.
	const readKeysArea = () =>
		projectWorkspaceRuntime.getFocusedTerminalContext()?.terminalContextId ?? null;
	const keysArea = React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribeClientView,
		readKeysArea,
		readKeysArea,
	);
	// The shown Workspace's docked Areas. The mobile layout shows its first Area alone, and no Workspace
	// shows one empty Area. A docked Area maximized in this window covers the others and the File Bar's
	// place until restored, or until the keys go to another docked Area.
	const { activeLocation } = view.projectWorkspaceState;
	const shownWorkspace =
		activeLocation.kind === 'workspace'
			? findWorkbenchWorkspace(view.projectWorkspaceState, activeLocation.workspaceId)
			: undefined;
	const dockedTree =
		terminalContext === null || shownWorkspace === undefined || view.mobileLayout
			? implicitWorkbenchDockedLayout(terminalContext?.terminalContextId ?? NO_WORKSPACE_AREA)
			: readWorkbenchDockedLayout(shownWorkspace);
	const dockedTreeAreas = listDockedAreaContexts(dockedTree);
	const { maximizedAreas } = view.areaLayout;
	const maximizedSnapshot = React.useSyncExternalStore(
		maximizedAreas.subscribe,
		maximizedAreas.getSnapshot,
		maximizedAreas.getSnapshot,
	);
	const storedMaximized =
		shownWorkspace === undefined ? null : (maximizedSnapshot.get(shownWorkspace.id) ?? null);
	const maximizedArea =
		storedMaximized !== null &&
		dockedTreeAreas.length > 1 &&
		dockedTreeAreas.includes(storedMaximized) &&
		(keysArea === storedMaximized || keysArea === null || !dockedTreeAreas.includes(keysArea))
			? storedMaximized
			: null;
	React.useEffect(() => {
		if (storedMaximized !== null && maximizedArea === null && shownWorkspace !== undefined) {
			maximizedAreas.set(shownWorkspace.id, null);
		}
	}, [maximizedArea, maximizedAreas, shownWorkspace, storedMaximized]);
	// A narrow window folds the docked Areas it has no room for, unless one is maximized; a folded Area
	// the keys act on shows over the layout.
	const folds = useWorkbenchAreaFolds({
		enabled: !view.mobileLayout && maximizedArea === null && dockedTreeAreas.length > 1,
		keysArea,
		layout: dockedTree,
	});
	const hiddenAreas = React.useMemo(
		() =>
			maximizedArea === null
				? folds.folded
				: new Set(dockedTreeAreas.filter((id) => id !== maximizedArea)),
		[dockedTreeAreas, folds.folded, maximizedArea],
	);
	// The File Bar taking the keyboard puts the folded Area shown over the layout away, as a floating
	// window taking the keys does. The keys stay with that Area, so the File Bar goes on following its
	// terminal, and the next request for the keyboard's return to a terminal shows it again.
	const focusRequestSequence = view.terminalFocusRequest?.sequence ?? 0;
	const [foldPutAway, setFoldPutAway] = React.useState<{
		readonly area: string;
		readonly sequence: number;
	} | null>(null);
	if (foldPutAway !== null && foldPutAway.area !== folds.shown) setFoldPutAway(null);
	const shownFold =
		folds.shown !== null &&
		(foldPutAway?.area !== folds.shown || foldPutAway.sequence !== focusRequestSequence)
			? folds.shown
			: null;
	React.useEffect(() => {
		if (shownFold === null) return undefined;
		const putAway = (event: FocusEvent): void => {
			const { target } = event;
			if (
				target instanceof Element &&
				target.closest('[data-workbench-focus-region="file-bar"]') !== null
			) {
				setFoldPutAway({ area: shownFold, sequence: focusRequestSequence });
			}
		};
		document.addEventListener('focusin', putAway, true);
		return () => document.removeEventListener('focusin', putAway, true);
	}, [focusRequestSequence, shownFold]);
	// The docked Areas the person cannot see, whose terminals the Agent notices leave out: those the
	// layout hides, but a folded one shown over it, and those the mobile layout leaves out.
	const { hiddenDockedAreas } = view.areaLayout;
	React.useLayoutEffect(() => {
		const shown = new Set(dockedTreeAreas.filter((id) => !hiddenAreas.has(id)));
		if (shownFold !== null) shown.add(shownFold);
		hiddenDockedAreas.set(
			shownWorkspace === undefined
				? []
				: listWorkspaceDockedContexts(shownWorkspace).filter((id) => !shown.has(id)),
			shownFold,
			maximizedArea,
		);
	});
	// The folded Areas' names start the first shown Area's Tab row; a press shows one with the keys,
	// and another gives the keys back to that first Area.
	const namesArea =
		folds.folded.size === 0 ? null : (dockedTreeAreas.find((id) => !hiddenAreas.has(id)) ?? null);
	const toggleFold = useMemoizedFn((terminalContextId: string) => {
		projectWorkspaceRuntime.focusArea(
			shownFold === terminalContextId ? namesArea : terminalContextId,
		);
		requestAnimationFrame(() => view.returnToTerminal());
	});
	// Where the authority lays Workspaces out, the File Bar keeps to the side the Workspace's layout
	// gives it, the right without a layout of its own, and its moves change that layout; elsewhere the
	// device's setting places it as it always has. It stands beside the Areas this window shows, so
	// where those it stood beside fold, it stands beside the next ones.
	// A floating File Bar shows in a window over the layout, and goes back to the side it left.
	const placedByLayout =
		view.areaLayout.serves && !view.mobileLayout && shownWorkspace !== undefined;
	const floatingFileBar = placedByLayout ? (shownWorkspace.floatingFileBar ?? null) : null;
	const fileBarSplit = findFileBarSplit(dockedTree, hiddenAreas);
	const fileBarLayoutPlace: WorkbenchFileBarHostOptions['layoutPlace'] = {
		areasMinimumWidth: fileBarSplit?.neighborMinimumWidth ?? WORKBENCH_AREA_MINIMUM.width,
		covered: maximizedArea !== null,
		fits: folds.fileBarDocks,
		floats: floatingFileBar !== null,
		moveTo: placedByLayout ? view.areaLayout.moveFileBar : undefined,
		relocate: placedByLayout ? view.areaLayout.relocateFileBar : undefined,
		side: placedByLayout ? (floatingFileBar?.side ?? fileBarSplit?.side ?? 'right') : null,
		uncover:
			maximizedArea === null || shownWorkspace === undefined
				? undefined
				: () => maximizedAreas.set(shownWorkspace.id, null),
	};
	const useFileBarView: (options: WorkbenchFileBarHostOptions) => WorkbenchFileBarHostView | null =
		mountedFileBarHost?.useView ?? useNoFileBarView;
	const nameWebPages = useWebPageNames(projectWorkspaceRuntime, webPages);
	const fileBarView = useFileBarView({
		actionRuntime,
		areaCommands: authority.areaCommands === true,
		closeContent: view.authority.close,
		openFileContent: authority.openFileContent,
		updateFileContent: authority.updateFileContent,
		configuredCommandHeldLabels: configuredCommandKeys.keys.heldLabels,
		desktopFileHost,
		fileSessionPort,
		layoutPlace: fileBarLayoutPlace,
		layoutStorage,
		machineMenu,
		nameWebPages,
		openExternal,
		projectWorkspaceRuntime,
		scopedShortcutBindings,
		shortcutBindings: effectiveShortcutBindings,
		shortcutLabelForAction,
		shortcutPlatform,
		tabListShown,
		terminalDirectory: authority.terminalDirectory,
		userSettings,
		view,
	});
	const fileBar = fileBarView?.fileBar;
	const fileOverlay = fileBarView?.fileOverlay;
	// An Area's Tab row takes a dragged content or Panel as a new Tab where the authority moves them,
	// and hands a Tab dragged out of it to the window, which carries it to the other Areas.
	const movesContents = view.authority.changeAreas !== undefined;
	const areaDrags = view.mobileLayout ? undefined : view.areaDrags;
	const carryTabFrom = (terminalContextId: string) =>
		areaDrags === undefined
			? undefined
			: (detach: TabStripDragDetach) => areaDrags.carryTab(terminalContextId, detach);
	// A docked Area, the docked File Bar or a floating window's Area takes a whole Tab dragged to it.
	const renderAreaDrop = (area: WorkbenchAreaReference, docked = true): React.ReactNode => {
		if (areaDrags === undefined || shownWorkspace === undefined) return null;
		const areaName = () => {
			if (area.kind === 'file-bar') return '';
			const tabs = projectWorkspaceRuntime.getTerminalContext(area.terminalContextId)?.tabModel;
			const { activeTabId, tabs: shown } = tabs?.getSnapshot() ?? { activeTabId: null, tabs: [] };
			return (
				(shown.find((tab) => tab.id === activeTabId) ?? shown[0])?.title ??
				intl.formatMessage(workbenchMessages.contentMoveLayout)
			);
		};
		return (
			<WorkbenchAreaDrop
				area={area}
				areaName={areaName}
				docked={docked}
				float={areaDrags.float}
				workspaceId={shownWorkspace.id}
			/>
		);
	};
	const { float: contentFloat, hover: contentHover } = view.contentMoves;
	const tabRowContentDrops = React.useMemo<WorkbenchTabRowDrops | undefined>(
		() => (movesContents ? { float: contentFloat, hover: contentHover } : undefined),
		[contentFloat, contentHover, movesContents],
	);
	// Search finds the shown Workspace's files where it offers its Files filter.
	const searchFiles = view.searchFilters.includes('files')
		? (fileBarView?.searchFiles ?? null)
		: null;
	const shownSearchProviders = React.useMemo(
		() => (searchFiles === null ? searchProviders : [...searchProviders, searchFiles]),
		[searchFiles, searchProviders],
	);
	// Where Search finds files, a text that matched nothing can still be found in their text.
	const findText = searchFiles === null ? undefined : fileBarView?.fileBar.findText;
	const findInFiles = React.useMemo(
		() => (findText === undefined ? undefined : (query: string) => findText(query, null)),
		[findText],
	);
	const fileBarColumn = fileBar?.column ?? null;
	const fileBarOverlay = fileBar?.overlay ?? null;
	// Whether the File Bar over the layout stands out of the way of a drag of it, until that settles.
	const [fileBarAway, setFileBarAway] = React.useState(false);
	const fileBarFloating = floatingFileBar === null ? null : (fileBar?.floating ?? null);
	// The floating File Bar shown again in this window, or asked for the keys by the region cycle or a
	// view's command, comes out of picture in picture and above the other windows, where its view takes
	// the keys as it mounts.
	const fileBarFocusRequest = fileBarFloating?.viewFocusRequest ?? 0;
	const fileBarShown = fileBar?.toggle.shown === true;
	const floatingFileBarId = floatingFileBar?.areaId ?? null;
	const fileBarBefore = React.useRef({
		focusRequest: fileBarFocusRequest,
		id: floatingFileBarId,
		shown: fileBarShown,
	});
	React.useLayoutEffect(() => {
		const before = fileBarBefore.current;
		fileBarBefore.current = {
			focusRequest: fileBarFocusRequest,
			id: floatingFileBarId,
			shown: fileBarShown,
		};
		if (floatingFileBarId === null) return;
		const asked = fileBarFocusRequest > 0 && fileBarFocusRequest !== before.focusRequest;
		const shownAgain = fileBarShown && !before.shown && before.id === floatingFileBarId;
		if (!asked && !shownAgain) return;
		view.floatingAreas.modes.show(floatingFileBarId);
		view.floatingAreas.places.raise(floatingFileBarId);
	}, [fileBarFocusRequest, fileBarShown, floatingFileBarId, view.floatingAreas]);
	const fileBarContent = fileBarColumn ?? fileBarOverlay ?? fileBarFloating;
	const webPeek = useWorkbenchWebPeek({
		actionRuntime,
		coverTerminal: view.coverTerminal,
		floatingAreaModes: view.floatingAreas.modes,
		floatingAreaPlaces: view.floatingAreas.places,
		openExternal,
		otherMachines,
		projectWorkspaceRuntime,
		reportActionOutcome: view.reportActionOutcome,
		scope: view.actionScope,
		userSettings,
		webContents: authority.webContents,
		webPages: webPages ?? null,
	});
	const webPeekModel = webPeek.peek;
	const peekPage = useMemoizedFn(() => {
		const shownPeek = webPeekModel?.getSnapshot() ?? null;
		// A Peek whose page moved into the layout no longer shows.
		return shownPeek === null || shownPeek.phase === 'moved'
			? null
			: { contentId: shownPeek.contentId };
	});
	useWorkbenchWindowView({
		fileBarShown,
		fileBarView: fileBarContent?.activeView ?? null,
		floatingFileBarId,
		hiddenDockedAreas,
		modes: view.floatingAreas.modes,
		peekPage,
		places: view.floatingAreas.places,
		runtime: projectWorkspaceRuntime,
	});
	const FileBarColumn = fileBarContent?.content ?? null;
	const fileBarGitSession = fileBar?.gitSession ?? null;
	const FileBarGitSession = fileBarGitSession?.GitSession ?? null;
	const fileOverlayHost = fileOverlay?.host ?? null;
	const FileOverlayHost = fileOverlayHost?.content ?? null;
	// The save question asked before a quit or a Workspace's close.
	const FileSaveQuestion = fileOverlay?.SaveQuestion ?? null;
	const notificationSession = useMemoizedFn(() =>
		notificationSessionLabel(
			sessions?.getSnapshot() ?? null,
			intl.formatMessage(sessionSwitcherMessages.defaultLabel),
		),
	);
	const agentPresentation = useWorkbenchAgentPresentation({
		confirmations: view.authority.agentConfirmations,
		floatingAreaModes: view.floatingAreas.modes,
		hiddenDockedAreas: view.areaLayout.hiddenDockedAreas,
		nameSource: agentNameSource,
		navigateAgent: view.navigateAgent,
		notificationObserver: agentNotificationObserver,
		notificationSession,
		projectWorkspaceRuntime,
		source: agentObservationSource,
		root: view.shortcutScopeReference,
		terminalContext,
	});
	const conversationAgents = agentPresentation.presentationConversationAgents;
	const agentConversationPort = view.authority.agentConversations;
	const actOnAgentInterface = view.authority.actOnAgentInterface;
	const agentInterfaces = view.authority.agentInterfaces;
	const agentPanelViews = view.agentPanelViews;
	const conversationSessions = React.useMemo(
		() =>
			agentConversationPort === undefined
				? undefined
				: new WorkbenchConversationSessions(
						agentConversationPort,
						actOnAgentInterface,
						agentInterfaces,
					),
		[actOnAgentInterface, agentConversationPort, agentInterfaces],
	);
	React.useEffect(() => () => conversationSessions?.dispose(), [conversationSessions]);
	const touchSizes = view.touchSizes;
	const agentConversations = React.useMemo<WorkbenchPanelAgentConversations | undefined>(
		() =>
			conversationSessions === undefined
				? undefined
				: {
						agents: conversationAgents,
						openExternal,
						island: terminalIsland,
						sessions: conversationSessions,
						shortcutPlatform,
						touch: touchSizes,
						views: agentPanelViews,
					},
		[
			agentPanelViews,
			conversationAgents,
			conversationSessions,
			openExternal,
			shortcutPlatform,
			terminalIsland,
			touchSizes,
		],
	);
	// A Panel whose Agent leaves shows its terminal, and the next Agent there starts as this device's.
	React.useEffect(() => {
		agentPanelViews.retain(conversationAgents);
	}, [agentPanelViews, conversationAgents]);
	// Where remote nodes run, each level names the machine it runs on where that differs from the
	// level above it.
	const readMachineMarks = () => otherMachines?.getSnapshot().marks ?? null;
	const machineMarks = React.useSyncExternalStore(
		otherMachines?.subscribe ?? subscribeToNothing,
		readMachineMarks,
		readMachineMarks,
	);
	// The file contents unsaved here or in another window, whose Tabs show the unsaved dot.
	const heldElsewhere = React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribeClientView,
		projectWorkspaceRuntime.getHeldElsewhere,
		projectWorkspaceRuntime.getHeldElsewhere,
	);
	const readOwnUnsaved = useMemoizedFn(() => projectWorkspaceRuntime.getUnsavedContents());
	const ownUnsaved = React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribeClientView,
		readOwnUnsaved,
		readOwnUnsaved,
	);
	const unsavedContents = React.useMemo(
		() => new Set([...heldElsewhere, ...ownUnsaved]),
		[heldElsewhere, ownUnsaved],
	);
	// Where the file overlay's picture-in-picture shows, which the floating windows' cards at its
	// corner stand beyond, in one column with it.
	const [overlayPip, setOverlayPip] = React.useState<WorkbenchFloatingAreasBeside | null>(null);
	// The layer above the file overlay where those cards stand while its picture-in-picture shows.
	const [floatingPipLift, setFloatingPipLift] = React.useState<HTMLDivElement | null>(null);
	const placeOverlayPip = useMemoizedFn((place: WorkbenchFloatingAreasBeside | null) => {
		setOverlayPip((current) =>
			current?.corner === place?.corner &&
			current?.box.top === place?.box.top &&
			current?.box.height === place?.box.height &&
			current?.box.left === place?.box.left &&
			current?.box.width === place?.box.width
				? current
				: place,
		);
	});
	const confirmationOffer = agentPresentation.confirmationOffer;
	// The host's own authority: a restart that fails says so on its row, and nowhere else.
	const terminalsLeft = useWorkbenchTerminalsLeft({
		agentRows: agentPresentation.agentRows,
		authority,
		channel: terminalsLeftChannel,
		clientUpdate,
		navigate: view.navigateAgent,
		projectWorkspaceRuntime,
	});
	// The Agents of this computer's other Sessions notify too, and each notification shows its Session.
	useWorkbenchSessionAgentNotifications({ intl, observer: agentNotificationObserver, sessions });
	const environmentMarkerView = React.useMemo(
		() =>
			environmentMarker === undefined
				? undefined
				: workbenchEnvironmentMarkerView(environmentMarker, intl),
		[environmentMarker, intl],
	);
	const chooseAgentConfirmationFromMenu = useMemoizedFn(
		(input: WorkbenchAgentConfirmationChooseInput) => view.chooseAgentConfirmation(input, 'menu'),
	);
	// A Tab's mark only names its machine; Change machine stays in the Tab's menu.
	const tabTitleMarks = React.useMemo(
		() =>
			machineMarks === null
				? undefined
				: new Map(
						Object.entries(machineMarks.tabs).map(([tabId, mark]): [string, TabTitleMark] => [
							tabId,
							{ content: <WorkbenchMachineMarkText mark={mark} />, label: `@${mark.name}` },
						]),
					),
		[machineMarks],
	);
	const webPageCommands = useWebPageCommands({
		actionRuntime,
		machineMarks: machineMarks ?? undefined,
		openExternal,
		peek: webPeekModel,
		platform: shortcutPlatform,
		projectWorkspaceRuntime,
		reportActionOutcome: view.reportActionOutcome,
		scope: view.actionScope,
		webPages,
	});
	const webPageMenu = webPageCommands.addressRows;
	const webPageProfiles = useWebPageProfiles({
		actionRuntime,
		nameWebPages,
		projectWorkspaceRuntime,
		reportActionOutcome: view.reportActionOutcome,
		scope: view.actionScope,
		webContents: authority.webContents,
		webPages,
	});
	// Where the elements the person picks in pages go: an Agent of the shown Workspace, or the clipboard.
	const webPageReferences = useWorkbenchWebPageReferences({
		actionRuntime,
		agentOverviews: agentPresentation.workspaceAgentOverviews,
		agentSource: agentObservationSource,
		machineMarks,
		navigateAgent: view.navigateAgent,
		peek: webPeek,
		profiles: webPageProfiles,
		projectWorkspaceRuntime,
		reportActionOutcome: view.reportActionOutcome,
		returnKeyboard: view.returnKeyboard,
		scope: view.actionScope,
		shownWorkspaceId: activeLocation.kind === 'workspace' ? activeLocation.workspaceId : null,
		webPages,
	});
	const webPageHost = useWorkbenchWebPages({
		commands: webPageCommands,
		configuredCommandKeys: configuredCommandKeys.keys,
		machines: otherMachines?.connections,
		platform: shortcutPlatform,
		profiles: webPageProfiles,
		projectWorkspaceRuntime,
		references: webPageReferences.references,
		sandboxed: webPagesSandboxed,
		scopedShortcutBindings: effectiveScopedShortcutBindings,
		shortcutBindings: effectiveShortcutBindings,
		storage: layoutStorage,
		system: desktopFileHost?.local.system ?? 'other',
		webPages,
	});
	useWebPageOpening({
		actionRuntime,
		beginTerminalHandover: view.beginTerminalHandover,
		otherMachines,
		projectWorkspaceRuntime,
		reportActionOutcome: view.reportActionOutcome,
		scope: view.actionScope,
		webContents: authority.webContents,
		webPages: webPageHost?.pages ?? null,
	});
	// The Workbench's own rows of a Tab's menu, in the row of any Area, docked or floating: Move to,
	// which lists where the whole Tab can go, then Change machine, or for a Tab that is one web page,
	// the page's own rows, its Change machine and its Profile, which lists the profiles it can take;
	// a new one and deleting one are the Profile button's. Each Area keeps its function while what the
	// rows read stays the same, so its Tab row draws again only for its own reasons.
	const tabMoveGroups = view.tabMoves?.groups;
	const pagesChangeMachine = authority.webContents !== undefined;
	const tabMenuItemsOf = React.useMemo(() => {
		const moveLabel = intl.formatMessage(workbenchTabMessages.tabMoveMenu);
		const byArea = new Map<string, (tabId: string) => React.ReactNode>();
		const webPageProfileChoice = (
			page: PanelWebContent,
			profiles: WorkbenchWebPageProfiles,
		): WorkbenchActionMenuChoice => {
			const choose = (asked: WorkbenchWebContentProfileChoice) => () =>
				profiles.choose(page.contentId, asked, 'context-menu');
			const { profile } = page;
			return {
				icon: 'account',
				id: 'web-page-profile',
				kind: 'choice',
				label: intl.formatMessage(webPageMessages.profileMenu),
				// A profile being deleted takes no page; a Temporary page has none of these checked.
				options: [
					{
						id: 'default',
						label: intl.formatMessage(webPageMessages.profileDefault),
						onSelect: choose({ kind: 'default' }),
					},
					...profiles.catalog
						.getSnapshot()
						.filter(({ deleting }) => !deleting)
						.map(({ name, profileId }) => ({
							id: `named:${profileId}`,
							label: name,
							onSelect: choose({ kind: 'named', profileId }),
						})),
				],
				value: profile.kind === 'named' ? `named:${profile.profileId}` : profile.kind,
			};
		};
		const pageOf = (terminalContextId: string, tabId: string): PanelWebContent | null => {
			const root = projectWorkspaceRuntime
				.getTerminalContext(terminalContextId)
				?.panelWorkspaceStore.getSnapshot()
				.tabs.find((tab) => tab.tabId === tabId)?.root;
			return root?.kind === 'panel' && root.content.kind === 'web' ? root.content : null;
		};
		return (terminalContextId: string): ((tabId: string) => React.ReactNode) => {
			const known = byArea.get(terminalContextId);
			if (known !== undefined) return known;
			const items = (tabId: string): React.ReactNode => {
				const page = pageOf(terminalContextId, tabId);
				const machine =
					page === null ? machineMenu?.({ kind: 'tab', tabId, terminalContextId }) : undefined;
				const pageMachine =
					page === null || !pagesChangeMachine
						? undefined
						: machineMenu?.({ contentId: page.contentId, kind: 'page', machine: page.machine });
				const pageProfile =
					page === null || webPageProfiles === undefined
						? undefined
						: webPageProfileChoice(page, webPageProfiles);
				const pageRows: readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[] =
					page === null
						? []
						: [
								...webPageMenu(page.contentId, 'context-menu'),
								...(pageMachine === undefined ? [] : [pageMachine]),
								...(pageProfile === undefined ? [] : [pageProfile]),
							];
				const entries: readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[] = [
					...(tabMoveGroups === undefined
						? []
						: [
								{
									groups: tabMoveGroups(terminalContextId, tabId, 'context-menu'),
									icon: 'arrow-swap',
									id: 'move-tab',
									kind: 'submenu',
									label: moveLabel,
								} as const,
							]),
					...(machine === undefined ? [] : [machine]),
					...(pageRows.length === 0
						? []
						: [
								...(tabMoveGroups === undefined
									? []
									: [{ id: 'web-page-separator', kind: 'separator' } as const]),
								...pageRows,
							]),
				];
				return entries.length === 0 ? null : <WorkbenchActionContextMenuItems entries={entries} />;
			};
			byArea.set(terminalContextId, items);
			return items;
		};
	}, [
		intl,
		machineMenu,
		pagesChangeMachine,
		projectWorkspaceRuntime,
		tabMoveGroups,
		webPageMenu,
		webPageProfiles,
	]);
	// The Workbench's own row of a Tab Group's menu, in the row of any Area: Move group to, which lists
	// where the whole group can go. Each Area keeps its function, as for a Tab's rows.
	const groupMoveGroups = view.tabMoves?.groupMoveGroups;
	const groupMenuItemsOf = React.useMemo((): ((
		terminalContextId: string,
	) => ((groupId: string) => React.ReactNode) | undefined) => {
		if (groupMoveGroups === undefined) return () => undefined;
		const label = intl.formatMessage(workbenchTabMessages.tabMoveGroupMenu);
		const byArea = new Map<string, (groupId: string) => React.ReactNode>();
		return (terminalContextId) => {
			const known = byArea.get(terminalContextId);
			if (known !== undefined) return known;
			const items = (groupId: string): React.ReactNode => (
				<WorkbenchActionContextMenuItems
					entries={[
						{
							groups: groupMoveGroups(terminalContextId, groupId, 'context-menu'),
							icon: 'arrow-swap',
							id: 'move-group',
							kind: 'submenu',
							label,
						},
					]}
				/>
			);
			byArea.set(terminalContextId, items);
			return items;
		};
	}, [groupMoveGroups, intl]);
	// The keyboard's Move to menu of a Tab of this Area, open below the Tab in its row; a Tab that left
	// the Area closes it.
	// Each docked Area's menu among several, the same function for an Area across renders.
	const { dockedMenu, serves: servesAreas } = view.areaLayout;
	const areaMenuOf = React.useMemo(() => {
		const menus = new Map<string, () => readonly WorkbenchActionMenuEntry[]>();
		return (terminalContextId: string) => {
			if (!servesAreas) return undefined;
			let menu = menus.get(terminalContextId);
			if (menu === undefined) {
				menu = () => dockedMenu(terminalContextId);
				menus.set(terminalContextId, menu);
			}
			return menu;
		};
	}, [dockedMenu, servesAreas]);
	const tabMoveMenuOf = (
		context: WorkbenchTerminalContext,
	): React.ComponentProps<typeof WorkbenchTabBar>['moveMenu'] => {
		const { tabMoves } = view;
		const target = tabMoves?.menuTarget;
		if (tabMoves === undefined || target?.terminalContextId !== context.terminalContextId) {
			return undefined;
		}
		return {
			groups: tabMoves.groups(target.terminalContextId, target.tabId, 'menu'),
			onClose: tabMoves.closeMenu,
			tabId: target.tabId,
		};
	};
	const agentMenuHandlers = React.useMemo(
		() => ({
			canCloseChildTerminal: authority.childTerminalActions === true,
			chooseAgentConfirmation: chooseAgentConfirmationFromMenu,
			closeAgentPanel: view.closeAgentPanel,
			machineMenu,
			renameAgentPanel: view.renameAgentPanel,
		}),
		[
			authority.childTerminalActions,
			chooseAgentConfirmationFromMenu,
			machineMenu,
			view.closeAgentPanel,
			view.renameAgentPanel,
		],
	);
	// A bottom bar item opens the menu of the Sidebar row it stands for: a main Agent row's for the
	// main terminal, whether or not it runs an Agent, and a sub-Agent row's for a child. A child
	// without an Agent stands for no row, so its menu offers Close alone.
	const terminalMenuEntries = useMemoizedFn((target: WorkbenchTerminalMenuTarget) =>
		buildWorkbenchAgentRowMenu(
			{
				confirmation: agentPresentation.agentRows.get(target.presentationId)?.confirmation,
				main: target.primary,
				panelId: target.panelId,
				presentationId: target.presentationId,
				tabId: target.tabId,
				terminalContextId: target.terminalContextId,
			},
			view.projectNavigationMessages,
			agentMenuHandlers,
		),
	);
	const sidebarToggle = (
		<WorkbenchColumnToggle
			column='sidebar'
			label={view.sidebarToggleLabel}
			onToggle={view.toggleSidebar}
			pressed={view.isSidebarVisible}
			shortcutId={view.sidebarShortcutId}
			shortcutLabel={view.sidebarShortcutLabel}
			touch={view.touchSizes}
		/>
	);
	// The sidebar button floats over the top start of whichever chrome lies beneath it: the sidebar's
	// top row, the horizontal Tab bar, the mobile bar, or the no-Workspace row. Each keeps its place.
	const sidebarTogglePlace = (
		<span className={styles['sidebarTogglePlace']} data-sidebar-toggle-place='' />
	);
	// One sidebar, docked in its resizable panel, opened over the content in a narrow window, or
	// filling the window in the mobile layout.
	const sidebarPanel = (
		<div
			className={styles['leftPanel']}
			data-slot='workbench-left-panel'
			data-workbench-focus-region='sidebar'
			ref={fileOverlay?.sidebarReference}
		>
			<WorkbenchSidebar
				progress={view.progress}
				contentDragHover={movesContents ? contentHover : undefined}
				subscribeNavigation={projectWorkspaceRuntime.subscribeNavigation}
				activateWorkspace={view.activateWorkspace}
				createWorkspace={view.createWorkspace}
				setWorkspaceProject={view.setWorkspaceProject}
				createWorkspaceProject={view.createWorkspaceProject}
				deleteWorkspace={view.deleteWorkspace}
				environmentMarker={environmentMarkerView}
				fileBarMenu={fileBarView?.workspaceMenu}
				navigateAgent={view.navigateAgent}
				acknowledgeAgentCompletion={view.authority.acknowledgeAgentCompletion}
				menuHandlers={agentMenuHandlers}
				label={view.sidebarLabel}
				onSearch={view.search}
				onSettings={view.settings}
				onShortcuts={view.shortcuts}
				machineMarks={machineMarks}
				machineMenu={machineMenu}
				reorderModifier={shortcutPlatform === 'apple' ? 'meta' : 'ctrl'}
				returnToTerminal={view.returnToTerminal}
				projectLabel={view.projectLabel}
				newWorkspaceLabel={view.newWorkspaceLabel}
				newWorkspaceShortcutId={view.newWorkspaceShortcutId}
				newWorkspaceShortcutLabel={view.newWorkspaceShortcutLabel}
				projectNavigationMessages={view.projectNavigationMessages}
				projectWorkspaceState={view.projectWorkspaceState}
				workspaceAgentOverviews={agentPresentation.workspaceAgentOverviews}
				workspaceAgentLaunch={view.workspaceAgentLaunch}
				removeProject={view.removeProject}
				reorderProject={view.reorderProject}
				moveWorkspace={view.moveWorkspace}
				renameProject={view.renameProject}
				searchLabel={view.searchLabel}
				searchShortcutId={view.searchShortcutId}
				searchShortcutLabel={view.searchShortcutLabel}
				focusRequest={view.sidebarFocusRequest}
				settingsLabel={view.settingsLabel}
				settingsShortcutId={view.settingsShortcutId}
				settingsShortcutLabel={view.settingsShortcutLabel}
				toggleProjectExpansion={view.toggleProjectExpansion}
				toggleRecentsExpansion={view.toggleRecentsExpansion}
				toggleMainAgentRow={agentPresentation.toggleMainAgentRow}
				toggleWorkspaceAgents={agentPresentation.toggleWorkspaceAgents}
				update={view.update}
				updateWorkspace={view.updateWorkspace}
				workspaceLocationSource={workspaceLocationSource}
				worktreeCommands={view.worktreeCommands}
			/>
			<div
				aria-hidden='true'
				className={styles['windowDragRegion']}
				data-slot='workbench-window-drag-region'
			>
				{sidebarTogglePlace}
			</div>
			{/* After the drag region, so its no-drag region takes the switcher out of it. */}
			{sessionSwitcher === null || sessionSwitcherPlace !== 'sidebar' ? null : (
				<div className={styles['sessionSwitcher']} data-slot='workbench-session-switcher-position'>
					<WorkbenchSessionSwitcher switcher={sessionSwitcher} touch={view.touchSizes} />
				</div>
			)}
		</div>
	);
	const projectWorkspaceConfirmationSurface =
		view.projectWorkspaceConfirmation === null ? null : (
			// Each question shows its own second.
			<WorkbenchConfirmationDialog
				key={view.projectWorkspaceConfirmation.id}
				appearsOnItsOwn={view.projectWorkspaceConfirmation.appearsOnItsOwn}
				cancelLabel={view.projectWorkspaceConfirmation.cancelLabel}
				confirmLabel={view.projectWorkspaceConfirmation.confirmLabel}
				defaultAnswer={view.projectWorkspaceConfirmation.defaultAnswer}
				description={view.projectWorkspaceConfirmation.description}
				onCancel={view.cancelProjectWorkspaceConfirmation}
				onConfirm={view.confirmProjectWorkspaceAction}
				title={view.projectWorkspaceConfirmation.title}
			/>
		);
	const hostReplacementSurface =
		view.hostReplacement === null ? null : (
			// Restart holds the focus, as in the TUI.
			<WorkbenchConfirmationDialog
				appearsOnItsOwn={false}
				cancelLabel={view.hostReplacement.cancelLabel}
				confirmLabel={view.hostReplacement.confirmLabel}
				defaultAnswer='confirm'
				description={view.hostReplacement.description}
				onCancel={view.hostReplacement.cancel}
				onConfirm={view.hostReplacement.confirm}
				title={view.hostReplacement.title}
			/>
		);
	const nameEditorSurface =
		view.nameEditor === null ? null : (
			<NameDialog
				blank={view.nameEditorMessages.blank}
				finalFocus={view.nameEditorFinalFocus}
				messages={view.nameEditorMessages}
				name={view.nameEditor.draftTitle}
				onClose={view.cancelNameEditor}
				onNameChange={view.updateNameEditor}
				onSubmit={view.submitNameEditor}
				placeholder={view.nameEditorMessages.placeholder}
				submitLabel={view.nameEditorMessages.submit}
				title={view.nameEditorMessages.title}
			/>
		);

	// The surfaces over the layout come before it in the document, which keeps them first in the
	// focus order; the layout marks itself covered while one of them lies over its title bar. The File
	// Bar opened over the terminal area starts below the Tab bar, which keeps its drag region.
	const layoutCovered =
		tabListShown ||
		view.sidebarPresentation === 'overlay' ||
		view.sidebarPresentation === 'fill' ||
		fileBarOverlay?.fill === true;
	// The shown Workspace's docked Areas as this window lays them out, the File Bar on its side.
	const dockedLayout = placeWorkbenchFileBar(dockedTree, fileBar?.position ?? 'right');
	const dockedAreas = listDockedAreaContexts(dockedLayout);
	// With several docked Areas, the one the keys act on marks its Tab row.
	const markedArea = dockedAreas.length > 1 ? keysArea : null;
	// A request to focus the Tab row reaches the docked Area the keys acted on as it was made, else the
	// first.
	const tabRowFocusArea =
		view.tabStripFocusArea !== null && dockedAreas.includes(view.tabStripFocusArea)
			? view.tabStripFocusArea
			: (dockedAreas[0] ?? null);
	// Each docked Area's own Tab row. The first Area's follows the window's route; every other one acts
	// on its own Area, as a floating window's does. Only the rows along the window's top keep the places
	// of the buttons floating over the title bar. No Workspace has no Tab Strip, so its row keeps the
	// toggle's place and the window's drag. The mobile layout's bar takes the strip's place.
	const renderDockedTabRow = (
		context: WorkbenchTerminalContext | null,
		place: WorkbenchDockedAreaPlace,
	): React.ReactNode => {
		if (context === null) {
			return (
				<div
					aria-hidden='true'
					className={styles['noWorkspaceChrome']}
					data-slot='workbench-window-drag-region'
				>
					{view.sidebarPresentation === 'docked' ? null : sidebarTogglePlace}
				</div>
			);
		}
		if (view.mobileLayout) {
			return (
				<WorkbenchMobileBar
					covered={tabListShown || view.sidebarPresentation === 'fill' || fileBarOverlay !== null}
					fileBarTogglePlace={fileBar !== undefined}
					identityIcons={agentPresentation.tabIdentityIcons}
					panelWorkspaceStore={context.panelWorkspaceStore}
					onOpenTabList={view.toggleTabList}
					statusAdornments={agentPresentation.tabStatusAdornments}
					tabListOpen={view.tabListOpen}
					tabModel={context.tabModel}
					touch={view.touchSizes}
					tabStripMessages={tabStripMessages}
				/>
			);
		}
		const { terminalContextId } = context;
		const first = context === terminalContext;
		const areaTabs = view.dockedAreaTabs;
		return (
			<WorkbenchTabBar
				actionRuntime={actionRuntime}
				contentDrops={tabRowContentDrops}
				newTabSections={view.newTabSections}
				onNewTerminal={view.newTab}
				onTabDragDetach={carryTabFrom(terminalContextId)}
				onBlankPointerDown={
					areaDrags === undefined || dockedTreeAreas.length < 2
						? undefined
						: (event) => {
								areaDrags.pressArea({ kind: 'tabs', terminalContextId }, event);
							}
				}
				onCloseTabs={
					first
						? view.onCloseTabs
						: (actionContext, request) => areaTabs.close(terminalContextId, actionContext, request)
				}
				focusRequest={tabRowFocusArea === terminalContextId ? view.tabStripFocusRequest : 0}
				getTabCreationAvailability={view.getTabCreationAvailability}
				onSelectTab={
					first
						? view.selectTab
						: (actionContext, input) => areaTabs.select(terminalContextId, actionContext, input)
				}
				onSetTabTitle={
					first ? view.setTabTitle : (tabId) => areaTabs.rename(terminalContextId, tabId)
				}
				onTabsChange={
					first
						? view.onTabsChange
						: (actionContext, change) => areaTabs.change(terminalContextId, actionContext, change)
				}
				parentActionScope={view.actionScope}
				reserveFileBarToggleSpace={fileBar !== undefined && place.top && place.end}
				reserveSidebarToggleSpace={
					place.top && place.start && view.sidebarPresentation !== 'docked'
				}
				reserveWindowControlsSpace={place.top && place.end}
				panelWorkspaceStore={context.panelWorkspaceStore}
				tabModel={context.tabModel}
				statusAdornments={agentPresentation.tabStatusAdornments}
				tabIdentityIcons={agentPresentation.tabIdentityIcons}
				areaMenu={dockedTreeAreas.length > 1 ? areaMenuOf(terminalContextId) : undefined}
				foldedAreas={
					terminalContextId === namesArea ? (
						<FoldedAreaNames
							names={dockedTreeAreas
								.filter((id) => folds.folded.has(id))
								.map((id) => {
									const tabs = projectWorkspaceRuntime
										.getTerminalContext(id)
										?.tabModel.getSnapshot();
									return describeFoldedArea({
										activeTabId: tabs?.activeTabId ?? null,
										adornments: agentPresentation.tabStatusAdornments,
										shown: shownFold === id,
										tabs: tabs?.tabs ?? [],
										terminalContextId: id,
									});
								})}
							onToggle={toggleFold}
						/>
					) : undefined
				}
				groupMenuItems={groupMenuItemsOf(terminalContextId)}
				moveMenu={tabMoveMenuOf(context)}
				tabMenuItems={tabMenuItemsOf(terminalContextId)}
				tabTitleMarks={tabTitleMarks}
				tabStripMessages={tabStripMessages}
				terminalContextId={terminalContextId}
				titleBar={place.top}
				unsavedContents={unsavedContents}
			/>
		);
	};

	// The Panels of an Area's active Tab, docked or in a floating window, where the terminal keeps the
	// keys first while the keys act on that Area.
	const renderPanelWorkspace = (
		context: WorkbenchTerminalContext,
		floating: boolean,
	): React.ReactNode => (
		<WorkbenchPanelWorkspace
			actionRuntime={actionRuntime}
			authority={view.authority}
			childTerminalCreation={view.childTerminalCreation}
			childTerminalDrawerStart={view.childTerminalDrawerStart}
			closeChildTerminal={view.closeAgentPanel}
			createPanelTerminal={view.createPanelTerminal}
			attachFileContent={fileBarView?.fileOverlay.attachPanelFile}
			focusFileContent={view.focusFileContent}
			webPageMenu={webPageMenu}
			webPages={webPageHost}
			contentMoves={view.contentMoves}
			floating={floating}
			machineMarks={machineMarks}
			machineMenu={machineMenu}
			terminalNotifications={fileBarView?.notifications}
			terminalFileLinks={fileBarView?.terminalFileLinks}
			terminalWebLinks={webPeek.terminalWebLinks}
			panelWorkspaceStore={context.panelWorkspaceStore}
			parentActionScope={view.actionScope}
			presentationAgentStatuses={agentPresentation.presentationAgentStatuses}
			agentConversations={agentConversations}
			reportActionOutcome={view.reportActionOutcome}
			requestTerminalFocus={view.requestTerminalFocus}
			resizeChildTerminalDrawer={view.resizeChildTerminalDrawer}
			shortcutLabelForAction={shortcutLabelForAction}
			terminalAutoFocusAllowed={
				view.terminalAutoFocusAllowed && keysArea === context.terminalContextId
			}
			terminalContextId={context.terminalContextId}
			terminalFocusRequest={view.terminalFocusRequest}
			terminalPathDrops={fileBarView?.terminalPathDrops}
			terminalSelections={fileBarView?.terminalSelections}
			terminalMenuEntries={terminalMenuEntries}
			terminalSurface={terminalSurface}
		/>
	);
	// A floating window's title bar: its Area's own Tab row.
	const renderFloatingTabRow = (context: WorkbenchTerminalContext): React.ReactNode => {
		const { terminalContextId } = context;
		const { floatingAreas } = view;
		return (
			<WorkbenchTabBar
				actionRuntime={actionRuntime}
				contentDrops={tabRowContentDrops}
				floating
				focusRequest={0}
				onNewTerminal={undefined}
				onTabDragDetach={carryTabFrom(terminalContextId)}
				onCloseTabs={(actionContext, request) =>
					floatingAreas.close(terminalContextId, actionContext, request)
				}
				onSelectTab={(actionContext, input) =>
					floatingAreas.select(terminalContextId, actionContext, input)
				}
				onSetTabTitle={(tabId) => floatingAreas.rename(terminalContextId, tabId)}
				onTabsChange={(actionContext, change) =>
					floatingAreas.change(terminalContextId, actionContext, change)
				}
				parentActionScope={view.actionScope}
				reserveSidebarToggleSpace={false}
				panelWorkspaceStore={context.panelWorkspaceStore}
				tabModel={context.tabModel}
				statusAdornments={agentPresentation.tabStatusAdornments}
				tabIdentityIcons={agentPresentation.tabIdentityIcons}
				groupMenuItems={groupMenuItemsOf(terminalContextId)}
				moveMenu={tabMoveMenuOf(context)}
				tabMenuItems={tabMenuItemsOf(terminalContextId)}
				tabTitleMarks={tabTitleMarks}
				tabStripMessages={tabStripMessages}
				terminalContextId={terminalContextId}
				unsavedContents={unsavedContents}
			/>
		);
	};

	// Among several docked Areas of Tabs, a drag of the File Bar's toggles row moves it as a whole Area;
	// beside one, it moves the File Bar to the other side, as it always has. Its ⋯ keeps its press.
	// Over the layout, the File Bar and its scrim step away while it is dragged, as a floating window
	// does for its only Panel, so the layout beneath takes the drop; a move that applies leaves it where
	// it went, and anything else brings it back as it was, with the keys where they were as the press
	// began, before the press and its stepping away took them. Where it docked meanwhile, as room came
	// back, its active view takes keys it held, and the keys' Area comes back only if it is still there.
	const placeFileBar = fileBarOverlay?.placed;
	const fileBarRowDrag =
		areaDrags === undefined || dockedTreeAreas.length < 2
			? (fileBarColumn?.onRowPointerDown ?? null)
			: (event: React.PointerEvent<HTMLElement>) => {
					const menu = event.target instanceof Element && event.target.closest(AREA_MENU) !== null;
					if (menu) return;
					const areaBefore = projectWorkspaceRuntime.getFocusedArea();
					const { activeElement: keys, body } = event.currentTarget.ownerDocument;
					const keysInFileBar = keys instanceof Element && keys.closest(FILE_BAR) !== null;
					areaDrags.pressArea(
						{ kind: 'file-bar' },
						event,
						placeFileBar === undefined
							? undefined
							: {
									ended: (move) => {
										const settle = (moved: boolean) => {
											if (moved) {
												placeFileBar();
												setFileBarAway(false);
												return;
											}
											// Out of sight it takes no keys, so it shows again first.
											flushSync(() => setFileBarAway(false));
											if (
												areaBefore === null ||
												projectWorkspaceRuntime.getTerminalContext(areaBefore) !== null
											) {
												projectWorkspaceRuntime.focusArea(areaBefore);
											}
											if (keys instanceof HTMLElement && keys !== body && keys.isConnected) {
												keys.focus({ preventScroll: true });
											} else if (keysInFileBar) {
												fileBar?.focus();
											}
										};
										if (move === null) settle(false);
										else
											void move.then(
												(result) => settle(result.kind === 'completed'),
												() => settle(false),
											);
									},
									started: () => setFileBarAway(true),
								},
					);
				};
	// A press on the docked row's blank space gives the keys to nothing; over the layout it leaves them
	// where they are, whether or not the row drags, so neither the page nor the terminal beneath takes
	// them.
	const fileBarRowPress =
		fileBarOverlay === null
			? fileBarRowDrag
			: (event: React.PointerEvent<HTMLElement>) => {
					const blank =
						event.button === 0 &&
						event.isPrimary &&
						!(event.target instanceof Element && event.target.closest(ROW_CONTROL) !== null);
					if (blank) event.preventDefault();
					fileBarRowDrag?.(event);
				};

	// At the window's top, docked or filling the window, the File Bar's own top row is its part of the
	// title bar and holds the places of the buttons floating over it; over the terminal area it starts
	// below the Tab row, and floating below its window's title bar.
	const dockedFileBarPlace =
		fileBarColumn === null ? null : findFileBarPlace(dockedLayout, hiddenAreas);
	let fileBarTopRow: {
		readonly leadingPlace: React.ReactElement | null;
		readonly trailingPlaces: boolean;
	} | null = null;
	if (fileBarOverlay?.fill === true) {
		fileBarTopRow = { leadingPlace: sidebarTogglePlace, trailingPlaces: true };
	} else if (dockedFileBarPlace?.top === true) {
		fileBarTopRow = {
			leadingPlace:
				dockedFileBarPlace.start && view.sidebarPresentation !== 'docked'
					? sidebarTogglePlace
					: null,
			trailingPlaces: dockedFileBarPlace.end,
		};
	}
	const fileBarLandmark =
		fileBarView === null || fileBarContent === null ? null : (
			<aside
				aria-label={fileBarContent.label}
				className={styles['fileBarPanel']}
				data-slot='file-bar'
				data-workbench-focus-region='file-bar'
				onKeyDown={fileBarOverlay?.onKeyDown}
				ref={fileBarContent.attachElement}
			>
				{FileBarColumn === null || fileBarView.searchViews === null ? null : (
					// While the active Workspace's machine was deleted the views stay mounted but hidden, so
					// they keep what they show and take no focus when they show again.
					<div
						className={styles['fileBarViews']}
						data-hidden={fileBarContent.machineDeleted === null ? undefined : ''}
					>
						<FileBarColumn
							actionRuntime={actionRuntime}
							actionScope={view.actionScope}
							activeFile={fileBarView.fileOverlay.activeFile}
							activeSide={fileBarView.fileOverlay.activeSide}
							activeView={fileBarContent.activeView}
							areaMenu={fileBarContent.areaMenu}
							downloads={fileBarView.downloads}
							explorerRequest={fileBarContent.explorerRequest}
							fileEditors={fileBarView.fileEditors}
							fileOperations={fileBarView.fileOperations}
							findInFolders={fileBarContent.findInFolders}
							gitSessions={fileBarView.gitSessions}
							localFileHost={fileBarView.localFileHost}
							localHistory={fileBarView.localHistory}
							notifications={fileBarView.sourceControlNotifications}
							onRowPointerDown={fileBarRowPress}
							onSelectView={fileBarContent.onSelectView}
							openEditors={fileBarView.openEditors}
							openEditorsRequest={fileBarContent.openEditorsRequest}
							openExternal={openExternal}
							openFile={fileBarView.fileOverlay.openFile}
							questions={fileBarView.questions}
							platform={shortcutPlatform}
							quickInput={fileBarView.quickInput}
							reportActionOutcome={view.reportActionOutcome}
							returnToTerminal={view.returnToTerminal}
							revealInExplorer={fileBarView.fileBar.revealInExplorer}
							rowMenu={fileBarContent.rowMenu}
							searchEditors={fileBarView.searchEditors}
							searchFind={fileBarContent.searchFind}
							searchViews={fileBarView.searchViews}
							session={fileBarContent.session}
							settings={userSettings}
							shortcutLabelForAction={shortcutLabelForAction}
							storage={fileBarView.recordStorage}
							terminals={fileBarView.terminals}
							textFiles={fileBarView.textFiles}
							timelineFollowing={fileBarView.timelineFollowing}
							toggles={fileBarContent.toggles}
							topRow={fileBarTopRow}
							unsavedFiles={fileBarView.unsavedFiles}
							viewFocusRequest={fileBarContent.viewFocusRequest}
							worktrees={fileBarView.worktrees}
						/>
					</div>
				)}
				{fileBarContent.failure === null || fileBarContent.machineDeleted !== null ? null : (
					<p className={styles['fileBarFailure']}>{fileBarContent.failure}</p>
				)}
				<div className={styles['fileBarNotice']}>
					<fileBarView.MachineDeleted
						deleted={fileBarContent.machineDeleted}
						focusRequest={fileBarContent.viewFocusRequest}
					/>
				</div>
				{fileBarColumn !== null && placedByLayout ? renderAreaDrop({ kind: 'file-bar' }) : null}
			</aside>
		);
	// Docked in the layout, over the terminal area and filling the window, the landmark moves between
	// the places as it is, so its views keep what they show.
	const fileBarPlace =
		fileBar === undefined ? null : (
			<div className={styles['fileBarPlace']} ref={fileBar.surface.standIn} />
		);
	const fileBarHandle =
		fileBarColumn === null ? null : (
			<ResizableHandle
				aria-label={fileBarColumn.label}
				className={styles['resizeHandle']}
				onDoubleClick={fileBarColumn.onDividerDoubleClick}
				onKeyDown={fileBarColumn.onDividerKeyDown}
			/>
		);
	// The File Bar's place in the docked layout, which this window docks it in while it has the room.
	const dockedFileBar: WorkbenchDockedFileBar | null =
		fileBar === undefined
			? null
			: {
					areaReference: fileBar.areaReference,
					column:
						fileBarColumn === null
							? null
							: {
									content: fileBarPlace,
									defaultSize: fileBarColumn.defaultSize,
									handle: fileBarHandle,
									id: fileBarColumn.id,
									maxSize: fileBarColumn.maxSize,
									minSize: fileBarColumn.minSize,
									onResize: fileBarColumn.onResize,
									panelReference: fileBarColumn.panelReference,
									terminalAreaMinSize: fileBarColumn.terminalAreaMinSize,
								},
					onLayoutChanged: fileBar.onLayoutChanged,
				};
	const fileBarMoveCatcher = fileBar?.moveCatcher ?? null;
	// Without room to dock, the File Bar opens over the terminal area from its side, past a scrim that
	// takes the press closing it; in the mobile layout it fills the window, as the sidebar list does.
	let fileBarSurface: React.ReactNode = null;
	if (fileBarOverlay?.fill === true) {
		fileBarSurface = (
			<div className={styles['fileBarFill']} data-slot='workbench-file-bar-fill'>
				{fileBarPlace}
			</div>
		);
	} else if (fileBarOverlay !== null) {
		fileBarSurface = (
			<>
				{/* Nothing dims: the scrim only takes the press that closes the File Bar. */}
				<div
					aria-hidden='true'
					className={styles['fileBarScrim']}
					data-away={fileBarAway || undefined}
					data-slot='workbench-file-bar-scrim'
					onPointerDown={fileBarOverlay.onScrimPointerDown}
				/>
				<div
					className={styles['fileBarOverlay']}
					data-away={fileBarAway || undefined}
					data-side={fileBar?.position}
					data-slot='workbench-file-bar-overlay'
					style={
						{
							'--ob-comp-workbench-file-bar-overlay-inline-end': `${fileBarOverlay.inlineEnd}px`,
							'--ob-comp-workbench-file-bar-overlay-inline-size': `${fileBarOverlay.width}px`,
							'--ob-comp-workbench-file-bar-overlay-inline-start': `${fileBarOverlay.inlineStart}px`,
						} satisfies CSSProperties
					}
				>
					{fileBarPlace}
				</div>
			</>
		);
	}

	const sequenceNotice = view.shortcutSequenceNotice;
	// An offer never covers what just happened: it shows once the line is free.
	const statusLineFree =
		!preferencesUnreadable && sequenceNotice === null && view.authorityNotice === null;
	const terminalsLeftNotice = terminalsLeft.notice;
	const referenceOffer = webPageReferences.offer;
	const statusNotice = (
		<div className={styles['statusNotice']} data-slot='workbench-status-notice' role='status'>
			{sequenceNotice === null ? null : (
				<span className={styles['statusNoticeText']}>
					{sequenceNotice.kind === 'waiting'
						? intl.formatMessage(keyboardShortcutMessages.sequenceWaiting, {
								leader: sequenceNotice.leader,
							})
						: intl.formatMessage(keyboardShortcutMessages.sequenceMissed, {
								key: sequenceNotice.step,
								leader: sequenceNotice.leader,
							})}
				</span>
			)}
			{preferencesUnreadable ? (
				<button
					className={styles['statusNoticeText']}
					data-persistent
					onClick={view.settings}
					type='button'
				>
					{intl.formatMessage(terminalSettingsMessages.sharedUnreadable)}
				</button>
			) : null}
			{view.authorityNotice === null ? null : (
				<span
					className={styles['statusNoticeText']}
					data-persistent={view.authorityNotice.persistent || undefined}
				>
					{view.authorityNotice.message}
				</span>
			)}
			{/* What the person just did comes first: a reference that did not go to its Agent. */}
			{referenceOffer === null || !statusLineFree ? null : (
				<WorkbenchStatusOffer
					answers={[['copy', intl.formatMessage(webPageMessages.referenceCopyAnswer)]]}
					contentId={referenceOffer.contentId}
					message={referenceOffer.message}
					onAnswer={referenceOffer.copy}
				/>
			)}
			{confirmationOffer === null || referenceOffer !== null || !statusLineFree ? null : (
				<WorkbenchAgentConfirmationOffer
					agentLabel={confirmationOffer.agentLabel}
					onAnswer={(answer) =>
						view.chooseAgentConfirmation(
							{ answer, presentationId: confirmationOffer.presentationId },
							'button',
						)
					}
				/>
			)}
			{/* An Agent's question is answered first; the terminals left wait for no one. */}
			{terminalsLeftNotice === null ||
			confirmationOffer !== null ||
			referenceOffer !== null ||
			!statusLineFree ? null : (
				<WorkbenchStatusOffer
					answers={[['show', terminalsLeftNotice.actionLabel]]}
					message={terminalsLeftNotice.message}
					onAnswer={terminalsLeftNotice.open}
				/>
			)}
		</div>
	);
	const terminalProgress = view.progress.find(({ target }) =>
		target.kind === 'terminal'
			? target.terminalContextId === terminalContext?.terminalContextId
			: !view.isSidebarVisible,
	);
	// One docked Area of Tabs: its Tab row over the Panels of its shown Tab. The first Area holds what
	// the window shows while its Workspace has no Tab, and no Workspace leaves it empty; another Area
	// leaves the layout with its last Tab.
	const renderDockedArea = (
		terminalContextId: string,
		place: WorkbenchDockedAreaPlace,
	): React.ReactNode => {
		const context =
			terminalContextId === NO_WORKSPACE_AREA
				? null
				: projectWorkspaceRuntime.getTerminalContext(terminalContextId);
		const first = context === terminalContext;
		const progress = first
			? terminalProgress
			: view.progress.find(
					({ target }) =>
						target.kind === 'terminal' && target.terminalContextId === terminalContextId,
				);
		const shown = !first || view.hasVisibleTerminalTabs;
		return (
			<div
				className={styles['dockedArea']}
				data-marked={markedArea === terminalContextId || undefined}
				data-slot='workbench-docked-area'
				data-terminal-context-id={context?.terminalContextId}
				key={terminalContextId}
			>
				{renderDockedTabRow(context, place)}
				<div
					className={styles['tabContent']}
					data-slot='workbench-tab-content'
					data-workbench-focus-region='terminal'
				>
					{progress === undefined ? null : (
						<ViewProgress label={intl.formatMessage(progress.label)} />
					)}
					{context !== null && shown ? renderPanelWorkspace(context, false) : null}
					{context === null
						? null
						: renderAreaDrop({ kind: 'tabs', terminalContextId: context.terminalContextId })}
					{!first || (context !== null && shown) ? null : (
						<div
							className={styles['emptyWindow']}
							data-slot='workbench-empty-window'
							onDoubleClick={context === null ? undefined : view.onEmptyContentDoubleClick}
						>
							{view.emptyWorkspace === null ? null : (
								<WorkbenchEmptyWorkspace
									fact={view.emptyWorkspace.fact}
									newTabLabel={view.emptyWorkspace.newTabLabel}
									newTabShortcutLabel={shortcutLabelForAction(WORKBENCH_ACTION_IDS.createTerminal)}
									startAgentLabel={view.emptyWorkspace.startAgentLabel}
									startAgentShortcutLabel={shortcutLabelForAction(
										WORKBENCH_ACTION_IDS.openAgentStart,
									)}
								/>
							)}
						</div>
					)}
				</div>
			</div>
		);
	};
	// A floating File Bar is one more window, whose close hides it in this window.
	const floatingFileBarWindow: WorkbenchFloatingFileBar | null =
		floatingFileBar === null || fileBarFloating === null || fileBar === undefined
			? null
			: {
					body: fileBarLandmark,
					detail: fileBarFloating.viewName,
					hide: fileBar.toggle.onToggle,
					id: floatingFileBar.areaId,
					menuEntries: view.areaLayout.floatingFileBarRows(),
					restore: fileBarFloating.focus,
					shrink: () => {
						const { activeElement } = document;
						const heldKeys =
							activeElement !== null && activeElement.closest('[data-slot="file-bar"]') !== null;
						view.floatingAreas.modes.set(floatingFileBar.areaId, 'pip');
						if (heldKeys) view.returnToTerminal();
					},
				};
	// The floating windows lie over the docked Areas below their Tab rows, where a drag that can float
	// what it carries drops it too. The File Bar's file overlay lays out over the same place.
	const dockedLayer = (
		<div
			className={styles['dockedLayer']}
			data-slot='workbench-docked-layer'
			data-touch={(view.mobileLayout && view.touchSizes) || undefined}
			data-workbench-focus-region='terminal'
			ref={fileOverlay?.terminalAreaReference}
		>
			{shownFold === null ? null : (
				<div className={styles['foldedArea']} data-slot='workbench-folded-area'>
					{renderDockedArea(shownFold, FOLDED_AREA_PLACE)}
				</div>
			)}
			{view.floatingTerminalContexts.length === 0 && floatingFileBarWindow === null ? null : (
				<WorkbenchFloatingAreas
					agentStatuses={agentPresentation.presentationAgentStatuses}
					areas={view.floatingTerminalContexts}
					beside={overlayPip}
					fileBar={floatingFileBarWindow}
					lastLines={terminalLastLines}
					lift={floatingPipLift}
					menuEntries={view.floatingAreas.menu}
					modes={view.floatingAreas.modes}
					onClose={view.floatingAreas.closeArea}
					onRestore={view.floatingAreas.restoreArea}
					onShrink={view.floatingAreas.shrinkArea}
					places={view.floatingAreas.places}
					renderBody={(context) => (
						<>
							{renderPanelWorkspace(context, true)}
							{renderAreaDrop(
								{ kind: 'tabs', terminalContextId: context.terminalContextId },
								false,
							)}
						</>
					)}
					renderTabRow={renderFloatingTabRow}
				/>
			)}
			{movesContents ? <WorkbenchFloatDropZone float={contentFloat} /> : null}
			{webPageHost === null ? null : (
				<WorkbenchWebPeek
					closeShortcut={shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeActiveTerminal)}
					host={webPageHost}
					view={webPeek}
				/>
			)}
		</div>
	);
	const workbench = (
		<div
			className={styles['root']}
			data-workbench-touch={view.touchSizes || undefined}
			onBlurCapture={view.onRootBlurCapture}
			onFocusCapture={view.onRootFocusCapture}
			ref={view.shortcutScopeReference}
		>
			{fileBarView === null ? (
				statusNotice
			) : (
				<div className={styles['noticeColumn']}>
					<fileBarView.NotificationCards
						isCovered={fileBarView.fileOverlay.covers}
						queue={fileBarView.notifications}
						returnFocus={fileBarView.fileOverlay.focusFront}
					/>
					<fileBarView.QuestionDialog questions={fileBarView.questions} />
					{statusNotice}
				</div>
			)}
			{view.sidebarPresentation === 'overlay' ? (
				<>
					{/* Nothing dims: the scrim only takes the click that closes the overlay. */}
					<div
						aria-hidden='true'
						className={styles['sidebarScrim']}
						data-slot='workbench-sidebar-scrim'
						onPointerDown={view.onSidebarScrimPointerDown}
					/>
					<div
						className={styles['sidebarOverlay']}
						data-slot='workbench-sidebar-overlay'
						onKeyDown={view.onSidebarOverlayKeyDown}
						style={
							{
								'--ob-comp-workbench-sidebar-overlay-inline-size': `${view.sidebarWidth}px`,
							} satisfies CSSProperties
						}
					>
						{sidebarPanel}
					</div>
				</>
			) : null}
			{view.sidebarPresentation === 'fill' ? (
				<div
					className={styles['sidebarFill']}
					data-slot='workbench-sidebar-fill'
					onKeyDown={view.onSidebarOverlayKeyDown}
				>
					{sidebarPanel}
				</div>
			) : null}
			{fileBarSurface}
			{/* The Tab list covers the sidebar button, as it covers the bar. */}
			{tabListShown ? null : (
				<div className={styles['sidebarToggle']} data-slot='workbench-sidebar-toggle-position'>
					{sidebarToggle}
				</div>
			)}
			{/* The chrome beneath widens the sidebar button's place by the switcher floating after it. */}
			{sessionSwitcher === null || sessionSwitcherPlace !== 'floating' ? null : (
				<div
					className={styles['sessionSwitcher']}
					data-slot='workbench-session-switcher-position'
					ref={sessionSwitcherReference}
				>
					<WorkbenchSessionSwitcher switcher={sessionSwitcher} />
				</div>
			)}
			{/* The list's strip stays mounted through the mobile layout, hidden and inert while the list
			    is closed, because the Tab Actions and their shortcuts resolve through it. */}
			{view.mobileLayout && terminalContext !== null ? (
				<WorkbenchTabList
					actionRuntime={actionRuntime}
					focusRequest={view.tabStripFocusRequest}
					getTabCreationAvailability={view.getTabCreationAvailability}
					identityIcons={agentPresentation.tabIdentityIcons}
					panelWorkspaceStore={terminalContext.panelWorkspaceStore}
					newTabSections={view.newTabSections}
					newTabShortcutLabel={shortcutLabelForAction(WORKBENCH_ACTION_IDS.createTerminal)}
					onClose={view.dismissTabList}
					onCloseTabs={view.onCloseTabs}
					onKeyDown={view.onTabListKeyDown}
					onNewTab={view.newTab}
					onSelectTab={view.selectTab}
					onSetTabTitle={view.setTabTitle}
					onTabsChange={view.onTabsChange}
					open={tabListShown}
					parentActionScope={view.actionScope}
					statusAdornments={agentPresentation.tabStatusAdornments}
					groupMenuItems={groupMenuItemsOf(terminalContext.terminalContextId)}
					tabMenuItems={tabMenuItemsOf(terminalContext.terminalContextId)}
					tabModel={terminalContext.tabModel}
					tabStripMessages={tabStripMessages}
					touch={view.touchSizes}
					unsavedContents={unsavedContents}
					workspaceName={view.activeWorkspaceName}
				/>
			) : null}
			<div
				className={styles['layout']}
				data-covered={layoutCovered || undefined}
				data-slot='workbench-layout'
			>
				<ResizablePanelGroup
					disableCursor
					onLayoutChanged={view.onLayoutChanged}
					orientation='horizontal'
					resizeTargetMinimumSize={WORKBENCH_RESIZE_TARGET_SIZE_PX}
				>
					{view.sidebarPresentation === 'docked' && (
						<>
							{/* Keep the navigation panel on an explicit pixel contract. */}
							<ResizablePanel
								id='left'
								defaultSize={view.leftPanelSize}
								minSize={`${MINIMUM_LEFT_PANEL_WIDTH}px`}
								maxSize={`${MAXIMUM_LEFT_PANEL_WIDTH}px`}
								groupResizeBehavior='preserve-pixel-size'
								onResize={view.onLeftPanelResize}
								panelRef={view.leftPanelReference}
							>
								{sidebarPanel}
							</ResizablePanel>
							<ResizableHandle
								className={styles['resizeHandle']}
								onDoubleClick={view.resetSidebarWidth}
								onKeyDown={view.onSidebarDividerKeyDown}
							/>
						</>
					)}
					{/* The docked Areas and the File Bar share their own group, so resizing the Sidebar or the
					    window leaves the File Bar's width as it was, wherever it stands. */}
					<ResizablePanel id='workbench-main'>
						<div
							className={styles['rightPanel']}
							data-slot='workbench-right-panel'
							ref={folds.roomReference}
						>
							<WorkbenchDockedLayout
								fileBar={dockedFileBar}
								hiddenAreas={hiddenAreas}
								layer={dockedLayer}
								layout={dockedLayout}
								renderArea={renderDockedArea}
								resizeSplit={view.areaLayout.resizeSplit}
							/>
						</div>
					</ResizablePanel>
				</ResizablePanelGroup>
			</div>
			{/* After every place that shows it, so its views start in the document. */}
			{fileBar === undefined || (fileBarColumn === null && fileBarOverlay === null)
				? null
				: createPortal(fileBarLandmark, fileBar.surface.element)}
			{/* The File Bar button floats over the top end of whichever chrome lies beneath it: the Tab
			    bar, which spans the docked File Bar, the mobile bar, the no-Workspace row, or the File
			    Bar's top row while it fills the window. It follows the layout and the File Bar over it,
			    so its no-drag region comes after their drag regions. It stays over the scrim of the File
			    Bar it closes and over the sidebar list filling the window, whose top band leaves its
			    place empty, so the File Bar can take that list's place; the Tab list covers it, as it
			    covers the sidebar button. */}
			{fileBar === undefined || tabListShown ? null : (
				<div
					className={styles['fileBarToggle']}
					data-raised={
						fileBarOverlay !== null || view.sidebarPresentation === 'fill' ? '' : undefined
					}
					data-slot='workbench-file-bar-toggle-position'
				>
					<WorkbenchColumnToggle
						column='file-bar'
						label={fileBar.toggle.label}
						onToggle={fileBar.toggle.onToggle}
						pressed={fileBar.toggle.shown}
						shortcutId={WORKBENCH_ACTION_IDS.toggleFileBar}
						shortcutLabel={shortcutLabelForAction(WORKBENCH_ACTION_IDS.toggleFileBar)}
						side={fileBar.position}
						touch={view.touchSizes}
					/>
				</div>
			)}
			{/* A drag of the docked File Bar's toggles row: the layer over everything that catches it, and
			    the place the File Bar would take while a release there would move it. */}
			{fileBarMoveCatcher === null ? null : (
				<div
					aria-hidden='true'
					className={styles['fileBarMoveCatcher']}
					data-slot='workbench-file-bar-move-catcher'
					ref={fileBarMoveCatcher.reference}
				>
					{fileBarMoveCatcher.zone === null ? null : (
						<div
							className={styles['fileBarMoveZone']}
							data-slot='workbench-file-bar-move-zone'
							style={
								{
									'--ob-comp-workbench-file-bar-move-zone-inline-size': `${fileBarMoveCatcher.zone.inlineSize}px`,
									'--ob-comp-workbench-file-bar-move-zone-inline-start': `${fileBarMoveCatcher.zone.inlineStart}px`,
								} satisfies CSSProperties
							}
						/>
					)}
				</div>
			)}
			{/* The shown Workspace's file overlay lies over the layout, after the File Bar in the focus
			    order, and never takes part in the layout, so the terminal area keeps its size. */}
			{fileBarView === null || fileOverlayHost === null || FileOverlayHost === null ? null : (
				<div className={styles['fileOverlayRegion']} data-workbench-focus-region='file-overlay'>
					<FileOverlayHost
						breadcrumbs={fileBarView.breadcrumbs}
						changeDiffView={fileOverlayHost.changeDiffView}
						changes={fileBarGitSession?.changes ?? null}
						commands={fileOverlayHost.commands}
						contents={fileBarView.fileTabContents}
						diffView={fileOverlayHost.diffView}
						dispatch={fileOverlayHost.dispatch}
						editor={fileBarView.codeEditor}
						focusTerminal={fileOverlayHost.focusTerminal}
						frameDrop={fileOverlayHost.frameDrop}
						gitDecorations={fileBarGitSession?.decorations ?? null}
						movePip={fileOverlayHost.movePip}
						onPipPlace={placeOverlayPip}
						panelViews={fileOverlayHost.panelViews}
						pipPosition={fileOverlayHost.pipPosition}
						pipSize={fileOverlayHost.pipSize}
						platform={fileOverlayHost.platform}
						ref={fileOverlayHost.reference}
						regions={fileOverlayHost.regions}
						renderBlame={fileBarView.renderBlame}
						replacePreviews={fileBarView.replacePreviews(fileOverlayHost.workspaceId)}
						resizePip={fileOverlayHost.resizePip}
						returnFocus={fileOverlayHost.returnFocus}
						scrimDrop={fileOverlayHost.scrimDrop}
						shortcutLabels={fileOverlayHost.shortcutLabels}
						fileBarPosition={fileBarView.fileBar.position}
						sidebarDocked={view.sidebarPresentation === 'docked'}
						store={fileOverlayHost.store}
						underFileBar={fileBarOverlay !== null}
						workspaceId={fileOverlayHost.workspaceId}
					/>
				</div>
			)}
			{/* The floating windows' cards stand here, above the file overlay's picture-in-picture, while
			    that shows, so that a card with no room left in the terminal area shows over it too. */}
			<div
				className={styles['floatingPipLift']}
				data-slot='workbench-floating-pip-lift'
				ref={setFloatingPipLift}
			/>
			{view.searchState.kind === 'closed' ? null : (
				<WorkbenchSearchSurface
					actionRuntime={actionRuntime}
					actionScope={view.actionScope}
					argumentPickerForAction={view.searchArgumentPickerForAction}
					entryFilterOf={view.searchEntryFilter}
					filters={view.searchFilters}
					findInFiles={findInFiles}
					focusScopeId={view.searchFocusScopeId}
					goToLine={fileBarView?.searchGoToLine ?? undefined}
					places={{
						agentOverviews: agentPresentation.workspaceAgentOverviews,
						locationSource: workspaceLocationSource,
						otherMachines,
						state: view.projectWorkspaceState,
					}}
					platform={shortcutPlatform}
					providers={shownSearchProviders}
					reachPlace={view.reachSearchPlace}
					recent={view.searchRecent}
					reportActionOutcome={view.reportActionOutcome}
					settings={searchSettings}
					shortcutLabelForAction={shortcutLabelForAction}
					state={view.searchState}
					update={view.updateSearch}
					onChosen={view.chooseSearchResult}
				/>
			)}
			{fileBarView === null ? null : (
				<fileBarView.QuickInputSurface
					isCovered={fileBarView.fileOverlay.covers}
					platform={shortcutPlatform}
					returnFocus={fileBarView.fileOverlay.focusFront}
					sessions={fileBarView.quickInput}
				/>
			)}
			{fileBarView === null || FileSaveQuestion === null ? null : (
				<FileSaveQuestion
					files={fileBarView.saveQuestion.files}
					notes={fileBarView.saveQuestion.notes}
					onDecide={fileBarView.saveQuestion.onDecide}
					open={fileBarView.saveQuestion.open}
				/>
			)}
			{fileBarView === null || fileBarGitSession === null || FileBarGitSession === null ? null : (
				<FileBarGitSession
					gitSessions={fileBarView.gitSessions}
					notifications={fileBarView.sourceControlNotifications}
					openExternal={openExternal}
					quickInput={fileBarView.quickInput}
					session={fileBarGitSession.session}
					settings={userSettings}
					storage={fileBarView.recordStorage}
					textFiles={fileBarView.textFiles}
				/>
			)}
			{view.agentStart === undefined ? null : (
				<WorkbenchAgentStartDialog
					catalog={view.agentStart.catalog}
					finalFocus={view.agentStart.finalFocus}
					onClose={view.closeAgentStart}
					onStart={view.startAgent}
					places={view.agentStart.places}
				/>
			)}
			{view.worktreeForm === undefined ? null : (
				<WorkbenchWorktreeFormDialog
					branch={view.worktreeForm.branch}
					finalFocus={view.worktreeForm.finalFocus}
					key={view.worktreeForm.key}
					onCancel={view.worktreeForm.onCancel}
					onOpenLocationSetting={view.openWorktreeLocationSetting}
					onSubmit={view.worktreeForm.onSubmit}
					repositoryRoot={view.worktreeForm.repositoryRoot}
					visible={isShortcutScopeActive}
					settings={userSettings}
				/>
			)}
			{view.worktreeRemoval === undefined ? null : (
				<WorkbenchWorktreeRemovalDialog
					key={view.worktreeRemoval.key}
					removal={view.worktreeRemoval}
				/>
			)}
			{projectWorkspaceConfirmationSurface}
			{hostReplacementSurface}
			<WorkbenchTerminalsLeftDialog list={terminalsLeft.list} />
			{nameEditorSurface}
			{sessionSwitcher === null ? null : <WorkbenchSessionDialogs switcher={sessionSwitcher} />}
			<WorkbenchProjectCreation
				messages={view.projectCreationMessages}
				view={view.projectCreation}
			/>
		</div>
	);
	return (
		<WorkbenchKeyboardScopeContext.Provider value={view.keyboardScopeRegistry}>
			{workbench}
		</WorkbenchKeyboardScopeContext.Provider>
	);
}
