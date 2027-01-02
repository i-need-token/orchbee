import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
	ViewProgress,
} from '@orchbee/ui/components';
import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	fileOverlayMessages,
	keyboardShortcutMessages,
	sessionSwitcherMessages,
	terminalSettingsMessages,
	useOrchbeeIntl,
	webPageMessages,
	workbenchMessages,
} from '@orchbee/i18n';
import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import type {
	TabStripChangeCallback,
	TabStripCloseCallback,
	TabStripDragDetach,
	TabStripSelectCallback,
	TabTitleMark,
} from '@orchbee/tab-strip';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import * as React from 'react';
import { createPortal, flushSync } from 'react-dom';

import type { WorkbenchAgentNavigationSubscription } from './model/project-workbench-agent-overview';
import type { CSSProperties } from 'react';

import type { DesktopFileHostPort, FileSessionPort } from '../file-session';
import { MarkdownDownloadsContext } from '../markdown-preview';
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
import { LastingElementsRest } from '../lasting-elements';
import { WorkbenchKeyboardScopeContext } from '../workbench-keyboard-scopes';
import { WorkbenchAgentConfirmationOffer } from './components/workbench-agent-confirmation-offer/WorkbenchAgentConfirmationOffer';
import { WorkbenchLeavingOffer } from './components/workbench-leaving-offer/WorkbenchLeavingOffer';
import { WorkbenchStatusOffer } from './components/workbench-status-offer/WorkbenchStatusOffer';
import { WorkbenchUpdatedNotice } from './components/workbench-updated-notice/WorkbenchUpdatedNotice';
import { nameWorkbenchTerminals } from './model/nameWorkbenchTerminals';
import { WorkbenchNoticePlace } from './model/WorkbenchNoticePlace';
import type { WorkbenchTerminalsLeftChannel } from './model/WorkbenchTerminalsLeftChannel';
import { workspaceIconReader } from './model/workbench-navigation-icon-views';
import { WorkbenchTerminalsLeftDialog } from './components/workbench-terminals-left-dialog/WorkbenchTerminalsLeftDialog';
import { WorkbenchAgentStartDialog } from './components/workbench-agent-start-dialog/WorkbenchAgentStartDialog';
import { WorkbenchActionContextMenuItems } from './components/workbench-action-context-menu-items/WorkbenchActionContextMenuItems';
import type {
	WorkbenchActionMenuChoice,
	WorkbenchActionMenuEntry,
} from './types/workbench-action-menu';
import type {
	WorkbenchConversationFilePicker,
	WorkbenchPanelAgentConversations,
} from './types/workbench-panel-agent-conversations';
import { WorkbenchColumnToggle } from './components/workbench-column-toggle/WorkbenchColumnToggle';
import { WorkbenchConfirmationDialog } from './components/workbench-confirmation-dialog/WorkbenchConfirmationDialog';
import { WorkbenchEmptyWorkspace } from './components/workbench-empty-workspace/WorkbenchEmptyWorkspace';
import { WorkbenchNoWorkspace } from './components/workbench-no-workspace/WorkbenchNoWorkspace';
import { WorkbenchMachineMarkText } from './components/workbench-machine-mark-text/WorkbenchMachineMarkText';
import { WorkbenchSidebar } from './components/workbench-sidebar/WorkbenchSidebar';
import type { WorkbenchOtherMachines } from './types/workbench-other-machines';
import { WorkbenchProjectCreation } from './components/workbench-project-creation/WorkbenchProjectCreation';
import { WorkbenchPanelWorkspace } from './components/workbench-panel-workspace/WorkbenchPanelWorkspace';
import { WorkbenchSearchSurface } from './components/workbench-search-surface/WorkbenchSearchSurface';
import { WorkbenchSessionDialogs } from './components/workbench-session-dialogs/WorkbenchSessionDialogs';
import { WorkbenchRail } from './components/workbench-rail/WorkbenchRail';
import { WorkbenchSessionSwitcher } from './components/workbench-session-switcher/WorkbenchSessionSwitcher';
import { WorkbenchAreaDrop } from './components/workbench-area-drop/WorkbenchAreaDrop';
import { WorkbenchDropBox } from './components/workbench-drop-box/WorkbenchDropBox';
import { WorkbenchOwnViewTabRow } from './components/workbench-own-view-tab-row/WorkbenchOwnViewTabRow';
import { WorkbenchFloatingWindow } from './components/workbench-floating-window/WorkbenchFloatingWindow';
import type { FileOverlayFrameLayout, FileOverlayWindowLayout } from '../file-overlay';
import type { WorkbenchTabRowDrops } from './components/workbench-tab-bar/hooks/useWorkbenchTabRowDrop';
import type { WorkbenchTabBar } from './components/workbench-tab-bar/WorkbenchTabBar';
import { WorkbenchDockedOwnView } from './components/workbench-docked-own-view/WorkbenchDockedOwnView';
import { useWorkbenchDockedOwnViewPanels } from './hooks/useWorkbenchDockedOwnViewPanels';
import { WorkbenchMobileBar } from './components/workbench-mobile-bar/WorkbenchMobileBar';
import { WorkbenchTabList } from './components/workbench-tab-list/WorkbenchTabList';
import { WorkbenchWindowPage } from './components/workbench-window-page/WorkbenchWindowPage';
import { WorkbenchWindowStartPlace } from './components/workbench-window-start-place/WorkbenchWindowStartPlace';
import { NameDialog } from './components/name-dialog/NameDialog';
import { NewProjectDialog } from './components/new-project-dialog/NewProjectDialog';
import { WorkbenchWorktreeFormDialog } from './components/workbench-worktree-form-dialog/WorkbenchWorktreeFormDialog';
import { WorkbenchWorktreeRemovalDialog } from './components/workbench-worktree-removal-dialog/WorkbenchWorktreeRemovalDialog';
import { WorkbenchMachineMoveDialog } from './components/workbench-machine-move-dialog/WorkbenchMachineMoveDialog';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchAgentConfirmationChooseInput,
} from './actions/workbench-action-ids';
import { invokeWorkbenchRepositoryStar } from './actions/invokeWorkbenchRepositoryStar';
import { EMPTY_WORKBENCH_SEARCH_PROVIDERS } from './constants/search-providers';
import {
	FileContentIconContext,
	readNoFileContentIcon,
} from './contexts/file-content-icon-context';
import { WorkspaceIconContext } from './contexts/workspace-icon-context';
import { useWorkbench } from './hooks/useWorkbench';
import { useWorkbenchNavigationIconChoices } from './hooks/useWorkbenchNavigationIconChoices';
import { useWorkbenchAgentPresentation } from './hooks/useWorkbenchAgentPresentation';
import { usePlanLimitsAllowed } from './hooks/usePlanLimitsAllowed';
import { useWorkbenchLimits } from './hooks/useWorkbenchLimits';
import { useWorkbenchSidebarRowEnd } from './hooks/useWorkbenchSidebarRowEnd';
import { useWorkbenchConversationTitles } from './hooks/useWorkbenchConversationTitles';
import { useWorkbenchFileBarKeys } from './hooks/useWorkbenchFileBarKeys';
import { useWorkbenchFloatingFrame } from './hooks/useWorkbenchFloatingFrame';
import { useWorkbenchTerminalsLeft } from './hooks/useWorkbenchTerminalsLeft';
import { useWorkbenchSessionAgentNotifications } from './hooks/useWorkbenchSessionAgentNotifications';
import { useWorkbenchActionShortcutLabel } from './hooks/useWorkbenchActionShortcutLabel';
import { useWorkbenchMachineMenu } from './hooks/useWorkbenchMachineMenu';
import { useWorkbenchRepositoryStar } from './hooks/useWorkbenchRepositoryStar';
import { useWorkbenchStarHint } from './hooks/useWorkbenchStarHint';
import { useWorkbenchWindowView } from './hooks/useWorkbenchWindowView';
import { useWorkbenchSessionSwitcher } from './hooks/useWorkbenchSessionSwitcher';
import { useWorkbenchMoreMenu } from './hooks/useWorkbenchMoreMenu';
import { useWorkbenchSidebarMenu } from './hooks/useWorkbenchSidebarMenu';
import type {
	WorkbenchFileBarHost,
	WorkbenchFileBarHostOptions,
	WorkbenchFileBarHostView,
} from './file-bar-host/workbench-file-bar-host-contract';
import type { WorkbenchConfiguredCommandKeysView } from './hooks/useWorkbenchConfiguredCommandKeys';
import { useWorkbenchTabStripMessages } from './hooks/useWorkbenchTabStripMessages';
import type { WorkbenchAuthority } from './types/workbench-authority';
import type { WorkbenchClientBuild } from './types/workbench-client-build';
import type { WorkbenchClientUpdate } from './types/workbench-client-update';
import type { WorkbenchTerminalActionShortcutLabels } from './types/workbench-terminal-action-shortcut-labels';
import type {
	WorkbenchHostActionCallback,
	WorkbenchNavigationPort,
	WorkbenchSettingOpenCallback,
	WorkbenchTerminalFontSizeChangeCallback,
} from './types/workbench-host-actions';
import type { WorkbenchWorkspaceServices } from './types/workbench-processes-page';
import type { WorkbenchShortcutPlatform } from './types/workbench-shortcut-platform';
import type { WorkbenchSearchProvider } from './types/workbench-search-provider';
import type { WorkbenchSearchSetting } from './types/workbench-search-settings';
import type { WorkbenchSessions } from './types/workbench-sessions';
import type { WorkbenchTerminalSurface } from './types/workbench-terminal-surface';
import type { WorkbenchAgentNotificationObserver } from './types/workbench-agent-notification';
import type {
	WorkbenchAgentNameSource,
	WorkbenchAgentSource,
} from './types/workbench-agent-observation';
import type { WorkbenchTerminalLastLines } from './types/workbench-terminal-last-lines';
import type { WorkbenchUpdatedVersion } from './types/workbench-updated-version';
import type { WorkbenchWorkspaceLocationSource } from './types/workbench-workspace-location';
import type { WorkbenchWebContentProfileChoice } from './types/workbench-web-contents';
import type { WorkbenchWebPageProfiles, WorkbenchWebPages } from './types/workbench-web-pages';
import type { WorkbenchProjectFolderAcquisition } from './types/workbench-project-folder-acquisition';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from './model/WorkbenchProjectWorkspaceRuntime';
import { workbenchEnvironmentMarkerView } from './model/workbenchEnvironmentMarkerView';
import { WorkbenchAgentStarts } from './model/WorkbenchAgentStarts';
import { WorkbenchConversationSessions } from './model/WorkbenchConversationSessions';
import { WorkbenchRecentCommands } from './model/WorkbenchRecentCommands';
import { WorkbenchStatusLineLook } from './model/WorkbenchStatusLineLook';
import type { WorkbenchStarHintModel } from './model/WorkbenchStarHintModel';
import { WORKBENCH_GROUND_RESIZE_TARGET_SIZE_PX } from './model/workbench-resize-target';
import {
	findFileBarPlace,
	findFileBarSplit,
	implicitWorkbenchDockedLayout,
	minimumWidthBesideFileBar,
	placeWorkbenchFileBar,
	readWorkbenchDockedLayout,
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
import { agentCatalogOn, THIS_COMPUTER } from './utils/agent-catalogs';
import { buildWorkbenchAgentRowMenu } from './utils/workbench-agent-row-menu';
import { captureDividerPointer } from './utils/captureDividerPointer';
import { resolveWorkbenchFileBarFromTarget } from './utils/workbench-focus-dom';
import { subscribeToNothing } from './utils/subscribeToNothing';
import { useWorkbenchProcessesPages } from './processes-page/useWorkbenchProcessesPages';
import type { WorkspacePageKind } from './workspace-pages/findWorkspacePage';
import { useWorkbenchUsagePages } from './usage-page/useWorkbenchUsagePages';
import { useWebPageCommands } from './web-pages/useWebPageCommands';
import { useWebPageNames } from './web-pages/useWebPageNames';
import { useWebPageProfiles } from './web-pages/useWebPageProfiles';
import { useWebPageOpening } from './web-pages/useWebPageOpening';
import { useWebPagesSandboxed } from './web-pages/useWebPagesSandboxed';
import { useWorkbenchWebLinks } from './web-pages/useWorkbenchWebLinks';
import { webPageFilePath } from './web-pages/webPageFilePath';
import { useWorkbenchWebPageReferences } from './web-pages/useWorkbenchWebPageReferences';
import { useWorkbenchWebPages } from './web-pages/useWorkbenchWebPages';
import type { WorkbenchTerminalMenuTarget } from './components/workbench-panel-workspace/types/panel-workspace-view';
import type {
	PanelContent,
	PanelWebContent,
} from './components/workbench-panel-workspace/model/panel-workspace-state';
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

/** A Workbench whose Session reads no conversations has nothing to say of any. */
function readNoReach(): null {
	return null;
}

/** Stands for the one Area the window shows while no Workspace is open. */
const NO_WORKSPACE_AREA = '';
/** A menu button, whose press opens its menu rather than starting a drag of the row it stands in. */
const AREA_MENU = '[aria-haspopup="menu"]';
/** A row's own control, which a press focuses wherever the row stands. */
const ROW_CONTROL = 'button';

/** What a row of an Area's Tabs does with them. */
interface AreaTabCallbacks {
	readonly onCloseTabs: TabStripCloseCallback;
	readonly onSelectTab: TabStripSelectCallback | undefined;
	readonly onSetTabTitle: (tabId: string) => void;
	readonly onTabsChange: TabStripChangeCallback;
}

interface WorkbenchProps {
	readonly actionRuntime: ActionRuntime;
	/** The names the Server reports for Agents, which name Agent rows. */
	readonly agentNameSource?: WorkbenchAgentNameSource | undefined;
	readonly subscribeAgentNavigation?: WorkbenchAgentNavigationSubscription | undefined;
	readonly agentNotificationObserver?: WorkbenchAgentNotificationObserver | undefined;
	readonly agentObservationSource?: WorkbenchAgentSource | undefined;
	/**
	 * Keeps the rail and the Sidebar in the colors the window's theme names for them, each until the
	 * answered call; without it they are in the window's own.
	 */
	readonly attachThemeSide?:
		| ((element: HTMLElement | null) => (() => void) | undefined)
		| undefined;
	/** Decides the shared Workbench structure. */
	readonly authority: WorkbenchAuthority;
	/** What this window is and runs on, which a person's report names; absent where nothing tells. */
	readonly clientBuild?: WorkbenchClientBuild | undefined;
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
	/** The one-time hint that asks for a star, where the window shares a record of the days it is used. */
	readonly starHint?: WorkbenchStarHintModel | undefined;
	/** Suppresses the window-level Update failure toast while another surface presents it. */
	readonly suppressClientUpdateFailureNotice?: boolean | undefined;
	readonly terminalActionShortcutLabels?: WorkbenchTerminalActionShortcutLabels | undefined;
	/** Where the text of each terminal a picture in picture shows ends; without it one shows from its top. */
	readonly terminalLastLines?: WorkbenchTerminalLastLines | undefined;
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
	/** Settings on what the version changed. */
	readonly onShowReleaseNotes?: (() => void) | undefined;
	/** The version this device was just updated to, which the window says once. */
	readonly updatedVersion?: WorkbenchUpdatedVersion | undefined;
	/** The window's own notification cards, stacked with the Workbench's. */
	readonly notices?: React.ReactNode;
}

export function Workbench({
	actionRuntime,
	agentNameSource,
	agentNotificationObserver,
	agentObservationSource,
	attachThemeSide,
	authority,
	clientBuild,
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
	starHint,
	subscribeAgentNavigation,
	suppressClientUpdateFailureNotice = false,
	terminalActionShortcutLabels,
	terminalLastLines,
	terminalSurface,
	terminalsLeft: terminalsLeftChannel,
	userSettings,
	webPages,
	workspaceLocationSource,
	otherMachines,
	onManageMachines,
	onShowReleaseNotes,
	updatedVersion,
	notices,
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
	// The names the sidebar's Agent rows give, which the view below leads to.
	const nameTerminals = useMemoizedFn(() =>
		nameWorkbenchTerminals(projectWorkspaceRuntime, agentPresentation.agentRows),
	);
	// The floating window, or the file overlay in its place, is what shows in front of the layout.
	const coveredByFrame = useMemoizedFn((element: HTMLElement): boolean =>
		floatingFrame.covers(element),
	);
	const focusFront = useMemoizedFn((): void => {
		if (fileBarView === null) view.returnToTerminal();
		else fileBarView.fileOverlay.focusFront();
	});
	const front = React.useMemo(
		() => ({ covers: coveredByFrame, focus: focusFront }),
		[coveredByFrame, focusFront],
	);
	const webPagesSandboxed = useWebPagesSandboxed(webPages);
	const terminalMachine = useMemoizedFn(
		(presentationId: string): string => fileSessionPort?.machineOf(presentationId) ?? THIS_COMPUTER,
	);
	const terminalElsewhere = useMemoizedFn(
		(presentationId: string): boolean => terminalMachine(presentationId) !== THIS_COMPUTER,
	);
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
		nameTerminals,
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
		session: fileSessionPort?.session ?? null,
		shortcutBindings: effectiveShortcutBindings,
		shortcutPlatform,
		storage: layoutStorage,
		suppressClientUpdateFailureNotice,
		terminalSurfaceAvailable: terminalSurface !== undefined,
		userSettings,
		webPages,
		webPagesShown: webPagesSandboxed !== null,
	});
	const { navigateAgent } = view;
	React.useEffect(
		() => subscribeAgentNavigation?.(navigateAgent),
		[subscribeAgentNavigation, navigateAgent],
	);
	useWorkbenchRepositoryStar({
		hint: starHint,
		openExternal,
		registrationScope: hostActionScope ?? view.actionScope,
		runtime: actionRuntime,
	});
	const terminalContext = view.terminalContext;
	const tabListShown = view.tabListOpen && terminalContext !== null;
	// The Session switcher stands in the Sidebar's top row. While the Sidebar hides, showing it is the
	// first step of switching.
	const sessionSwitcher = useWorkbenchSessionSwitcher({
		actionRuntime,
		actionScope: view.actionScope,
		report: view.reportSessionSwitcherFailure,
		reveal: view.toggleSidebar,
		sessions,
		shown: view.isSidebarVisible,
	});
	// Where remote nodes run, every level's menu changes the machine it runs on, and the File Bar
	// offers the active Workspace's list while its machine was deleted.
	const machineMenu = useWorkbenchMachineMenu({
		choose: view.changeMachine,
		offered: authority.machinePlacement === true,
		onManageMachines,
		otherMachines,
	});
	// While the floating window lies large over the layout with the keys, no docked terminal takes them
	// by itself, whichever of the window's views is in front. Once the person takes the keys into the
	// layout beside the window, the terminal they go to takes them as anywhere.
	const readWindowLarge = () => {
		const { activeLocation } = projectWorkspaceRuntime.getSnapshot();
		return (
			activeLocation.kind === 'workspace' &&
			view.floatingWindows.of(activeLocation.workspaceId).mode.kind === 'open' &&
			!view.floatingWindows.keysBeside(activeLocation.workspaceId)
		);
	};
	const windowLarge = React.useSyncExternalStore(
		view.floatingWindows.subscribe,
		readWindowLarge,
		readWindowLarge,
	);
	// The Area of Tabs the keys act on, docked or floating, whose terminals alone take them.
	const readKeysArea = () =>
		projectWorkspaceRuntime.getFocusedTerminalContext()?.terminalContextId ?? null;
	const keysArea = React.useSyncExternalStore(
		projectWorkspaceRuntime.subscribeClientView,
		readKeysArea,
		readKeysArea,
	);
	// The shown Workspace's docked Areas. The mobile layout shows one alone, the one that last had the
	// keys, and no Workspace shows one empty Area. A docked Area maximized in this window covers the
	// others and the File Bar's place until restored, or until the keys go to another docked Area.
	const { activeLocation } = view.projectWorkspaceState;
	// The page a window without a Workspace shows in its own place, until one opens.
	const [windowPage, setWindowPage] = React.useState<WorkspacePageKind | null>(null);
	if (windowPage !== null && activeLocation.kind === 'workspace') setWindowPage(null);
	const emptyWindow = React.useRef<HTMLDivElement>(null);
	const closeWindowPage = useMemoizedFn(() => {
		emptyWindow.current?.focus({ focusVisible: false, preventScroll: true });
		setWindowPage(null);
	});
	const shownWorkspace =
		activeLocation.kind === 'workspace'
			? findWorkbenchWorkspace(view.projectWorkspaceState, activeLocation.workspaceId)
			: undefined;
	const mobileContext =
		!view.mobileLayout || shownWorkspace === undefined
			? null
			: projectWorkspaceRuntime.getTerminalContext(
					projectWorkspaceRuntime.getCurrentDockedArea(shownWorkspace),
				);
	const dockedTree =
		terminalContext === null || shownWorkspace === undefined || view.mobileLayout
			? implicitWorkbenchDockedLayout(
					(mobileContext ?? terminalContext)?.terminalContextId ?? NO_WORKSPACE_AREA,
				)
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
	const hiddenAreas = React.useMemo(
		() =>
			new Set(maximizedArea === null ? [] : dockedTreeAreas.filter((id) => id !== maximizedArea)),
		[dockedTreeAreas, maximizedArea],
	);
	// The docked Areas the person cannot see, whose terminals the Agent notices leave out: those behind
	// a maximized one, and those the mobile layout leaves out.
	const { hiddenDockedAreas } = view.areaLayout;
	React.useLayoutEffect(() => {
		const shown = new Set(dockedTreeAreas.filter((id) => !hiddenAreas.has(id)));
		hiddenDockedAreas.set(
			shownWorkspace === undefined
				? []
				: listWorkspaceDockedContexts(shownWorkspace).filter((id) => !shown.has(id)),
			maximizedArea,
		);
	});
	// Where the authority lays Workspaces out, the File Bar keeps to the side the Workspace's layout
	// gives it, the right without a layout of its own, and its moves change that layout; elsewhere the
	// device's setting places it as it always has. A maximized Area covers its place, where it opens
	// from its side of that Area.
	const placedByLayout =
		view.areaLayout.serves && !view.mobileLayout && shownWorkspace !== undefined;
	const fileBarSplit = findFileBarSplit(dockedTree, hiddenAreas);
	const fileBarLayoutPlace: WorkbenchFileBarHostOptions['layoutPlace'] = {
		areasMinimumWidth: minimumWidthBesideFileBar(dockedTree),
		covered: maximizedArea !== null,
		moveTo: placedByLayout ? view.areaLayout.moveFileBar : undefined,
		side: placedByLayout ? (fileBarSplit?.side ?? 'right') : null,
		uncover:
			maximizedArea === null || shownWorkspace === undefined
				? undefined
				: () => maximizedAreas.set(shownWorkspace.id, null),
	};
	const useFileBarView: (options: WorkbenchFileBarHostOptions) => WorkbenchFileBarHostView | null =
		mountedFileBarHost?.useView ?? useNoFileBarView;
	const nameWebPages = useWebPageNames(projectWorkspaceRuntime, webPages);
	const webLinks = useWorkbenchWebLinks({
		beginTerminalHandover: view.beginTerminalHandover,
		floatingWindows: view.floatingWindows,
		openExternal,
		otherMachines,
		projectWorkspaceRuntime,
		userSettings,
		webContents: authority.webContents,
		webPages: webPages ?? null,
	});
	const fileBarView = useFileBarView({
		actionRuntime,
		areaCommands: authority.areaCommands === true,
		changeAreas: authority.changeAreas,
		closeContent: view.authority.close,
		openFileContent: authority.openFileContent,
		openFilePage: webLinks.openFile,
		updateFileContent: authority.updateFileContent,
		configuredCommandKeys: configuredCommandKeys.keys,
		desktopFileHost,
		fileSessionPort,
		hostActionScope: hostActionScope ?? view.actionScope,
		layoutPlace: fileBarLayoutPlace,
		layoutStorage,
		machineMenu,
		nameWebPages,
		openExternal,
		otherMachines,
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
	// New File stands in the row whose menu asks for it: the floating window's, or a docked Area's.
	const filesOpen = fileOverlay !== undefined;
	const newFileInWindow = useMemoizedFn(() => {
		view.afterMenu(() => fileOverlay?.newUntitledFile('pointer'));
	});
	const newFileInRow = useMemoizedFn((terminalContextId: string) => {
		view.afterMenu(() => fileOverlay?.newUntitledFileIn(terminalContextId, 'pointer'));
	});
	// Git Graph opens in the row whose menu asks for it too, the floating window's among them.
	const openGitGraphIn = fileBarView?.openGitGraphIn;
	const gitGraphInRow = useMemoizedFn((terminalContextId: string) => {
		view.afterMenu(() => openGitGraphIn?.(terminalContextId));
	});
	const newGitGraph = openGitGraphIn === undefined ? undefined : gitGraphInRow;
	// An Area's Tab row takes a dragged content or Panel as a new Tab where the authority moves them,
	// and hands a Tab dragged out of it to the window, which carries it to the other Areas.
	const movesContents = view.authority.changeAreas !== undefined;
	const areaDrags = view.mobileLayout ? undefined : view.areaDrags;
	const carryTabFrom = (terminalContextId: string) =>
		areaDrags === undefined
			? undefined
			: (detach: TabStripDragDetach, icon: React.ReactNode) =>
					areaDrags.carryTab(terminalContextId, detach, icon);
	const { float: contentFloat, hover: contentHover, rowDrag: contentRowDrag } = view.contentMoves;
	// A docked Area, the docked File Bar or the floating window's Area takes a whole Tab dragged to it,
	// and shows where a Panel dropped on it joins its Tabs.
	const renderAreaDrop = (
		context: WorkbenchTerminalContext | null,
		docked = true,
	): React.ReactNode => {
		if (areaDrags === undefined || shownWorkspace === undefined) return null;
		return (
			<WorkbenchAreaDrop
				area={
					context === null
						? { kind: 'file-bar' }
						: { kind: 'tabs', terminalContextId: context.terminalContextId }
				}
				docked={docked}
				float={areaDrags.float}
				rowDrag={areaDrags.rowDrag}
				tabModel={context?.tabModel ?? null}
				workspaceId={shownWorkspace.id}
			/>
		);
	};
	const tabRowContentDrops = React.useMemo<WorkbenchTabRowDrops | undefined>(
		() =>
			movesContents
				? { float: contentFloat, hover: contentHover, rowDrag: contentRowDrag }
				: undefined,
		[contentFloat, contentHover, contentRowDrag, movesContents],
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
	const [fileBarElement, setFileBarElement] = React.useState<HTMLElement | null>(null);
	// While the keys are in the File Bar, the toggle of its current view is the one raised place among
	// the window's rows, and every row's active Tab lies flat. Out of the way of a drag it holds none.
	const fileBarHoldsKeys =
		useWorkbenchFileBarKeys(view.shortcutScopeReference, fileBarElement, webPages) && !fileBarAway;
	const fileBarShown = fileBar?.toggle.shown === true;
	const fileBarContent = fileBarColumn ?? fileBarOverlay;
	// Another function once the File Bar docks or stands over the layout, which attaches it anew, so
	// that its new place can give the keys back.
	const attachFileBarElement = fileBarContent?.attachElement;
	const attachFileBar = React.useMemo(
		() => (element: HTMLElement | null) => {
			const detach = attachFileBarElement?.(element);
			setFileBarElement(element);
			return () => {
				detach?.();
				setFileBarElement(null);
			};
		},
		[attachFileBarElement],
	);
	// The one frame over the layout: the shown Workspace's floating window or, where the authority
	// moves no Areas, its file overlay.
	const { floatingWindows } = view;
	const { workspaces: workspacesWithFrames } = view.projectWorkspaceState;
	const frameWorkspaceIds = React.useMemo(
		() => workspacesWithFrames.map(({ id }) => id),
		[workspacesWithFrames],
	);
	const floatingFrame = useWorkbenchFloatingFrame({
		arrangement: JSON.stringify([fileBar?.position, dockedTree, maximizedArea]),
		fileBar: fileBarColumn === null ? null : fileBarElement,
		fileBarOverContent: fileBarOverlay !== null,
		frame: fileOverlay === undefined ? view.floatingFrame : fileOverlay.frame,
		recordStorage: fileBarView?.recordStorage,
		rootReference: view.shortcutScopeReference,
		storage: layoutStorage,
		windows: floatingWindows,
		workspaceId: shownWorkspace?.id ?? null,
		workspaceIds: frameWorkspaceIds,
	});
	const floatingContext = view.floatingTerminalContext;
	const closeFloatingWindow = useMemoizedFn(() => {
		if (fileOverlay !== undefined) fileOverlay.closeFrame();
		else if (floatingContext !== null) {
			view.floatingAreas.closeArea(floatingContext.terminalContextId);
		}
	});
	const floatingDocks =
		floatingContext === null
			? []
			: view.areaLayout.floatingDocks(floatingContext.terminalContextId);
	const focusOwnViews = useMemoizedFn(() => fileOverlay?.focusRow());
	useWorkbenchWindowView({
		fileBarShown,
		fileBarView: fileBarContent?.activeView ?? null,
		floatingWindows,
		hiddenDockedAreas,
		runtime: projectWorkspaceRuntime,
	});
	const FileBarColumn = fileBarContent?.content ?? null;
	const fileBarGitSession = fileBar?.gitSession ?? null;
	const FileBarGitSession = fileBarGitSession?.GitSession ?? null;
	const fileOverlayHost = fileOverlay?.host ?? null;
	const FileOverlayHost = fileOverlayHost?.content ?? null;
	// The views of this window's own that docked rows show in front are drawn beside the Panels'.
	const ownViewPanels = useWorkbenchDockedOwnViewPanels(
		floatingWindows.docked,
		fileOverlayHost?.panelViews,
	);
	// The save question asked before a quit or a Workspace's close.
	const FileSaveQuestion = fileOverlay?.SaveQuestion ?? null;
	const notificationSession = useMemoizedFn(() =>
		notificationSessionLabel(
			sessions?.getSnapshot() ?? null,
			intl.formatMessage(sessionSwitcherMessages.defaultLabel),
		),
	);
	const agentConversationPort = view.authority.agentConversations;
	const actOnAgentInterface = view.authority.actOnAgentInterface;
	const agentInterfaces = view.authority.agentInterfaces;
	const agentInterfaceIntents = view.authority.agentInterfaceIntents;
	const agentLookups = view.authority.agentLookups;
	const agentPanelViews = view.agentPanelViews;
	const conversationSessions = React.useMemo(
		() =>
			agentConversationPort === undefined
				? undefined
				: new WorkbenchConversationSessions(
						agentConversationPort,
						actOnAgentInterface,
						agentInterfaces,
						agentInterfaceIntents,
						agentPanelViews,
					),
		[
			actOnAgentInterface,
			agentConversationPort,
			agentInterfaceIntents,
			agentInterfaces,
			agentPanelViews,
		],
	);
	React.useEffect(() => () => conversationSessions?.dispose(), [conversationSessions]);
	// What the window keeps of a conversation that shows no more goes with its terminal.
	React.useEffect(
		() =>
			projectWorkspaceRuntime.subscribeTerminalTopology(() =>
				conversationSessions?.retain((presentationId) =>
					projectWorkspaceRuntime.holdsPresentation(presentationId),
				),
			),
		[conversationSessions, projectWorkspaceRuntime],
	);
	React.useEffect(
		() =>
			agentPanelViews.subscribeSwitches((presentationId, shown) =>
				conversationSessions?.switched(presentationId, shown === 'terminal'),
			),
		[agentPanelViews, conversationSessions],
	);
	// The starts of new conversations' Agents, where the Session holds a start for a person to start.
	const agentDrafts = view.authority.agentDrafts;
	const agentStarts = React.useMemo(
		() =>
			agentDrafts === undefined || conversationSessions === undefined
				? undefined
				: new WorkbenchAgentStarts(
						agentDrafts,
						conversationSessions,
						agentInterfaces,
						actOnAgentInterface,
						agentInterfaceIntents?.trust ?? false,
					),
		[
			actOnAgentInterface,
			agentDrafts,
			agentInterfaceIntents,
			agentInterfaces,
			conversationSessions,
		],
	);
	React.useEffect(() => () => agentStarts?.dispose(), [agentStarts]);
	const agentPresentation = useWorkbenchAgentPresentation({
		confirmations: view.authority.agentConfirmations,
		floatingWindows,
		hiddenDockedAreas: view.areaLayout.hiddenDockedAreas,
		machineOf: terminalMachine,
		nameSource: agentNameSource,
		navigateAgent: view.navigateAgent,
		notificationObserver: agentNotificationObserver,
		notificationSession,
		panelViews: agentPanelViews,
		projectWorkspaceRuntime,
		source: agentObservationSource,
		root: view.shortcutScopeReference,
		starts: agentStarts,
		workspaceLocationSource,
	});
	const setGitGraphAgents = fileBarView?.setGitGraphAgents;
	React.useEffect(
		() => setGitGraphAgents?.(agentPresentation.workspaceAgentOverviews),
		[agentPresentation.workspaceAgentOverviews, setGitGraphAgents],
	);
	const { agentsComplete, presentationConversationAgents } = agentPresentation;
	// Those whose conversations the Session reads, on the machines it reads them on.
	const readReach = agentConversationPort?.getReach ?? readNoReach;
	const conversationReach = React.useSyncExternalStore(
		agentConversationPort?.subscribeReach ?? subscribeToNothing,
		readReach,
		readReach,
	);
	const conversationAgents = React.useMemo(
		() =>
			new Map(
				[...presentationConversationAgents].filter(
					([presentationId]) => conversationReach?.reads(presentationId) === true,
				),
			),
		[conversationReach, presentationConversationAgents],
	);
	const { agentCatalog, machineAgentCatalogs } = view.authority;
	const { conversationStart: openConversation, newTabMachine } = view;
	const panelAgentStarts = React.useMemo(
		() =>
			agentStarts === undefined
				? undefined
				: {
						catalogOn: (machine: string) =>
							agentCatalogOn({ agentCatalog, machineAgentCatalogs }, machine),
						folderOf: (presentationId: TerminalPresentationId) =>
							projectWorkspaceRuntime.getPresentationWorkspaceFolder(presentationId),
						newTabMachine,
						openConversation,
						starts: agentStarts,
					},
		[
			agentCatalog,
			agentStarts,
			machineAgentCatalogs,
			newTabMachine,
			openConversation,
			projectWorkspaceRuntime,
		],
	);
	const [recentCommands] = React.useState(() => new WorkbenchRecentCommands(layoutStorage));
	const [statusLineLook] = React.useState(() => new WorkbenchStatusLineLook(layoutStorage));
	React.useEffect(() => statusLineLook.follow(), [statusLineLook]);
	const sidebarRowEnd = useWorkbenchSidebarRowEnd(layoutStorage);
	const [noticePlace] = React.useState(() => new WorkbenchNoticePlace());
	// Desktop tells where files of this computer are, which only an Agent that runs here can read.
	const localFiles = desktopFileHost?.local;
	const conversationFilePicker = React.useMemo(
		(): WorkbenchConversationFilePicker | undefined =>
			localFiles === undefined
				? undefined
				: {
						arriving: async () => {
							const paths = await localFiles.arrivingPaths();
							return paths?.map((path) => (path === '' ? null : path)) ?? null;
						},
						pick: (presentationId, folder) =>
							localFiles.openFiles(
								folder ?? projectWorkspaceRuntime.getPresentationWorkspaceFolder(presentationId),
							),
						picksFor: (presentationId) => !terminalElsewhere(presentationId),
					},
		[localFiles, projectWorkspaceRuntime, terminalElsewhere],
	);
	const { storeTerminalFile, terminalDirectory } = view.authority;
	const terminalFolder = React.useMemo(
		() =>
			terminalDirectory === undefined
				? undefined
				: async (panelId: string, presentationId: TerminalPresentationId) => {
						const workspaceId = projectWorkspaceRuntime.getPresentationWorkspaceId(presentationId);
						return workspaceId === null
							? null
							: terminalDirectory(workspaceId, { panelId, presentationId });
					},
		[projectWorkspaceRuntime, terminalDirectory],
	);
	const showConversation = useMemoizedFn((presentationId: TerminalPresentationId): boolean => {
		const workspaceId = projectWorkspaceRuntime.getPresentationWorkspaceId(presentationId);
		if (workspaceId === null) return false;
		if (conversationAgents.has(presentationId)) {
			agentPanelViews.set(presentationId, 'conversation');
		}
		view.navigateAgent({ presentationId, terminal: true, workspaceId });
		return true;
	});
	const touchSizes = view.touchSizes;
	const agentConversations = React.useMemo<WorkbenchPanelAgentConversations | undefined>(
		() =>
			conversationSessions === undefined
				? undefined
				: {
						agents: conversationAgents,
						clientBuild,
						filePicker: conversationFilePicker,
						keepClear: noticePlace.keepClear,
						openExternal,
						lookups: agentLookups,
						machineOf: terminalMachine,
						recentCommands,
						sessions: conversationSessions,
						shortcutPlatform,
						showConversation,
						starts: panelAgentStarts,
						statusLineLook,
						storeFile: storeTerminalFile,
						terminalFolder,
						touch: touchSizes,
						views: agentPanelViews,
					},
		[
			agentLookups,
			agentPanelViews,
			clientBuild,
			conversationAgents,
			conversationFilePicker,
			conversationSessions,
			noticePlace,
			openExternal,
			panelAgentStarts,
			recentCommands,
			shortcutPlatform,
			showConversation,
			statusLineLook,
			storeTerminalFile,
			terminalFolder,
			terminalMachine,
			touchSizes,
		],
	);
	useWorkbenchConversationTitles(projectWorkspaceRuntime, agentConversations);
	// A Panel whose Agent leaves shows its terminal, and the next Agent there starts as this device's,
	// unless it goes on showing the conversation; an Agent started from its conversation's page counts
	// as running until the Session reports it. Which of the two it is shows from the first frame on.
	React.useLayoutEffect(() => {
		agentPanelViews.retain(
			conversationAgents,
			agentsComplete,
			conversationSessions,
			(presentationId) =>
				projectWorkspaceRuntime.holdsPresentation(presentationId) &&
				conversationReach?.reads(presentationId) === true,
		);
		agentStarts?.retain(conversationAgents);
	}, [
		agentPanelViews,
		agentStarts,
		agentsComplete,
		conversationAgents,
		conversationReach,
		conversationSessions,
		projectWorkspaceRuntime,
	]);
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
		projectWorkspaceRuntime,
		reportActionOutcome: view.reportActionOutcome,
		returnKeyboard: view.returnKeyboard,
		scope: view.actionScope,
		shownWorkspaceId: activeLocation.kind === 'workspace' ? activeLocation.workspaceId : null,
		webPages,
	});
	const webPageHost = useWorkbenchWebPages({
		closeShown: view.closeShown,
		commands: webPageCommands,
		configuredCommandKeys: configuredCommandKeys.keys,
		machines: otherMachines?.connections,
		opensFiles: authority.webContents?.opensFiles === true,
		platform: shortcutPlatform,
		profiles: webPageProfiles,
		projectWorkspaceRuntime,
		references: webPageReferences.references,
		sandboxed: webPagesSandboxed,
		scopedShortcutBindings: effectiveScopedShortcutBindings,
		shortcutBindings: effectiveShortcutBindings,
		stepAside: floatingFrame.stepAside,
		storage: layoutStorage,
		system: desktopFileHost?.local.system ?? 'other',
		webPages,
	});
	const processesPages = useWorkbenchProcessesPages({
		actionRuntime,
		agentRows: agentPresentation.agentRows,
		beginTerminalHandover: view.beginTerminalHandover,
		floatingWindows,
		navigateAgent: view.navigateAgent,
		openExternal,
		openPage: webLinks.openPage,
		otherMachines,
		platform: shortcutPlatform,
		processes: authority.processes,
		projectWorkspaceRuntime,
		reportActionOutcome: view.reportActionOutcome,
		scope: view.actionScope,
		showInWindow: setWindowPage,
		webContents: authority.webContents,
		webPages: webPageHost?.pages ?? null,
	});
	const planLimitsAllowed = usePlanLimitsAllowed(userSettings);
	const limits = useWorkbenchLimits({
		agents: agentObservationSource,
		machineOf: terminalMachine,
		onOpenUsage: () => openUsagePageFromMenu('button'),
		settings: userSettings,
		storage: layoutStorage,
		usage: planLimitsAllowed ? authority.usage : undefined,
	});
	const usagePages = useWorkbenchUsagePages({
		actionRuntime,
		beginTerminalHandover: view.beginTerminalHandover,
		floatingWindows,
		layoutStorage,
		limits: limits?.limits,
		otherMachines,
		projectWorkspaceRuntime,
		reportActionOutcome: view.reportActionOutcome,
		scope: view.actionScope,
		showInWindow: setWindowPage,
		usage: authority.usage,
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
	// The Workbench's own rows of a Tab's menu, in the row of any Area, docked or floating: the whole
	// Tab to the floating window, or out of it, then Change machine, or for a Tab that is one file, where
	// the file is, or for one that is a web page, the page's own rows, its Change machine and its
	// Profile, which lists the profiles it can take; a new one and deleting one are the Profile button's.
	// Each Area keeps its function while what the rows read stays the same, so its Tab row draws again
	// only for its own reasons.
	const tabFloatRow = view.moves?.tabFloatRow;
	// A docked Tab's Maximize is its Area's, so a row has it where the layout draws several docked Areas;
	// the mobile layout shows one.
	const tabMaximizeRow = view.mobileLayout ? undefined : view.areaLayout.maximizeRow;
	const previewTab = fileOverlay?.previewTab ?? undefined;
	const fileTabRows = fileOverlay?.panelTabRows;
	const pagesChangeMachine = authority.webContents !== undefined;
	const tabMenuItemsOf = React.useMemo(() => {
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
		// What a Tab of one Panel shows; null for a Tab of several.
		const contentOf = (terminalContextId: string, tabId: string): PanelContent | null => {
			const root = projectWorkspaceRuntime
				.getTerminalContext(terminalContextId)
				?.panelWorkspaceStore.getSnapshot()
				.tabs.find((tab) => tab.tabId === tabId)?.root;
			return root?.kind === 'panel' ? root.content : null;
		};
		return (terminalContextId: string): ((tabId: string) => React.ReactNode) => {
			const known = byArea.get(terminalContextId);
			if (known !== undefined) return known;
			const items = (tabId: string): React.ReactNode => {
				const content = contentOf(terminalContextId, tabId);
				const page = content?.kind === 'web' ? content : null;
				const machine =
					content === null || content.kind === 'terminal'
						? machineMenu?.({ kind: 'tab', tabId, terminalContextId })
						: undefined;
				const pageMachine =
					page === null || !pagesChangeMachine || webPageFilePath(page.url ?? '') !== null
						? undefined
						: machineMenu?.({ contentId: page.contentId, kind: 'page', machine: page.machine });
				const pageProfile =
					page === null || webPageProfiles === undefined
						? undefined
						: webPageProfileChoice(page, webPageProfiles);
				const fileRows = content?.kind === 'file' ? (fileTabRows?.(content) ?? []) : [];
				const contentRows: readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[] =
					page === null
						? fileRows
						: [
								...webPageMenu(page.contentId, 'context-menu'),
								...(pageMachine === undefined ? [] : [pageMachine]),
								...(pageProfile === undefined ? [] : [pageProfile]),
							];
				const floatRow = tabFloatRow?.(terminalContextId, tabId) ?? null;
				// Maximize first shows the Tab the menu is of, in front of a view of this window's own.
				const maximizeRow =
					tabMaximizeRow?.(terminalContextId, () => {
						const context = projectWorkspaceRuntime.getTerminalContext(terminalContextId);
						if (context !== null && context.panelWorkspaceStore.getActiveTabId() !== tabId) {
							context.tabModel.selectTab(tabId);
						}
						projectWorkspaceRuntime.showArea(terminalContextId);
					}) ?? null;
				const entries: readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[] = [
					...(previewTab?.ids.has(tabId) === true
						? [
								{
									icon: 'file',
									id: 'keep-open',
									kind: 'command',
									label: intl.formatMessage(fileOverlayMessages.tabMenuKeepOpen),
									onSelect: () => previewTab.keep('context-menu'),
									shortcut: shortcutLabelForAction(WORKBENCH_ACTION_IDS.keepFileOverlayTab),
								} as const,
							]
						: []),
					// In the order an Area's and a Panel's menus have them: Maximize, then the move out.
					...(maximizeRow === null ? [] : [maximizeRow]),
					...(floatRow === null ? [] : [floatRow]),
					...(machine === undefined ? [] : [machine]),
					...(contentRows.length === 0
						? []
						: [
								...(floatRow === null && maximizeRow === null
									? []
									: [{ id: 'content-separator', kind: 'separator' } as const]),
								...contentRows,
							]),
				];
				return entries.length === 0 ? null : <WorkbenchActionContextMenuItems entries={entries} />;
			};
			byArea.set(terminalContextId, items);
			return items;
		};
	}, [
		fileTabRows,
		intl,
		machineMenu,
		pagesChangeMachine,
		previewTab,
		projectWorkspaceRuntime,
		shortcutLabelForAction,
		tabFloatRow,
		tabMaximizeRow,
		webPageMenu,
		webPageProfiles,
	]);
	// The Workbench's own row of a Tab Group's menu, in the row of any Area: the whole group to the
	// floating window, or out of it. Each Area keeps its function, as for a Tab's rows.
	const groupFloatRow = view.moves?.groupFloatRow;
	const groupMenuItemsOf = React.useMemo((): ((
		terminalContextId: string,
	) => ((groupId: string) => React.ReactNode) | undefined) => {
		if (groupFloatRow === undefined) return () => undefined;
		const byArea = new Map<string, (groupId: string) => React.ReactNode>();
		return (terminalContextId) => {
			const known = byArea.get(terminalContextId);
			if (known !== undefined) return known;
			const items = (groupId: string): React.ReactNode => {
				const floatRow = groupFloatRow(terminalContextId, groupId);
				return floatRow === null ? null : <WorkbenchActionContextMenuItems entries={[floatRow]} />;
			};
			byArea.set(terminalContextId, items);
			return items;
		};
	}, [groupFloatRow]);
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
	// The maximized Area's Restore, the same function for an Area across renders.
	const { restoreMaximized } = view.areaLayout;
	const restoreAreaOf = React.useMemo(() => {
		const restores = new Map<string, () => void>();
		return (terminalContextId: string) => {
			let restore = restores.get(terminalContextId);
			if (restore === undefined) {
				restore = () => restoreMaximized(terminalContextId);
				restores.set(terminalContextId, restore);
			}
			return restore;
		};
	}, [restoreMaximized]);
	const tabMoveMenuOf = (
		context: WorkbenchTerminalContext,
	): React.ComponentProps<typeof WorkbenchTabBar>['moveMenu'] => {
		const { moves } = view;
		const target = moves?.tabMenuTarget;
		if (moves === undefined || target?.terminalContextId !== context.terminalContextId) {
			return undefined;
		}
		return {
			entries: moves.tabEntries(target.terminalContextId, target.tabId),
			onClose: moves.closeTabMenu,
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
	const sequenceNotice = view.shortcutSequenceNotice;
	// Where an update stands is said once: by the notice at the Sidebar's foot while that shows.
	const updateStandingSaid =
		view.isSidebarVisible && view.update?.shows === 'sign' && view.update.saysStanding;
	const authorityNotice =
		updateStandingSaid && view.authorityNotice?.updateStanding === true
			? null
			: view.authorityNotice;
	// An offer never covers what just happened: it shows once the line is free.
	const statusLineFree =
		!preferencesUnreadable && sequenceNotice === null && authorityNotice === null;
	const terminalsLeftNotice = terminalsLeft.notice;
	const referenceOffer = webPageReferences.offer;
	const { leftWorktrees } = view;
	// What the person just did comes first.
	const justDone = referenceOffer !== null || leftWorktrees !== null;
	const [versionTold, setVersionTold] = React.useState(false);
	const untoldVersion = versionTold ? undefined : updatedVersion;
	// One that installed itself has its sign on the rail; the line is for one the person asked for.
	const signedVersion = untoldVersion?.installedOnOpening === true ? untoldVersion : undefined;
	const announcedVersion = signedVersion === undefined ? untoldVersion : undefined;
	const settleVersionTold = useMemoizedFn((): void => {
		updatedVersion?.told();
		setVersionTold(true);
	});
	const starHintShown = useWorkbenchStarHint({
		agentOverviews: agentPresentation.workspaceAgentOverviews,
		cards: fileBarView?.notifications,
		hint: starHint,
		quiet:
			view.isSidebarVisible &&
			view.update?.shows !== 'sign' &&
			statusLineFree &&
			!justDone &&
			confirmationOffer === null &&
			terminalsLeftNotice === null &&
			untoldVersion === undefined,
		rootReference: view.shortcutScopeReference,
		sessions,
	});
	const starHintCard = React.useMemo(
		() =>
			starHint === undefined
				? undefined
				: {
						onClose: starHint.close,
						onStar: () => invokeWorkbenchRepositoryStar(actionRuntime, view.actionScope),
					},
		[actionRuntime, starHint, view.actionScope],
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
	// In the mobile layout the sidebar button floats over the top start of whichever chrome lies beneath
	// it: the mobile bar, the no-Workspace row, or the File Bar's top row. Each keeps its place.
	const sidebarTogglePlace = (
		<span className={styles['sidebarTogglePlace']} data-sidebar-toggle-place='' />
	);
	// Everywhere else the rail stands at the window's start, and while the Sidebar is not docked beside
	// it the row after it at the window's top keeps the button's place, after what a desktop window's
	// own buttons reach past the rail. The Sidebar open over the content changes nothing beneath it.
	const railShown = !view.mobileLayout;
	const windowStartPlaceShown = railShown && view.sidebarPresentation !== 'docked';
	// Every place that names a Workspace or a Project shows the icon chosen for it.
	const navigationIconChoices = useWorkbenchNavigationIconChoices(view.authority.navigationIcons);
	const { openShown: openShownProcessesPage } = processesPages;
	const openProcessesPageFromMenu = useMemoizedFn((source: 'button' | 'keyboard') => {
		view.closeSurfacesOverContent();
		openShownProcessesPage?.(source);
	});
	const { host: processesHost } = processesPages;
	const openServiceFromCard = useMemoizedFn<
		void,
		Parameters<WorkbenchWorkspaceServices['open']>,
		void
	>((...asked) => {
		view.closeSurfacesOverContent();
		processesHost?.commands.openInWorkspace(...asked);
	});
	// The cards of the Sidebar's Workspaces name the services that run there.
	const workspaceServices = React.useMemo<WorkbenchWorkspaceServices | undefined>(() => {
		if (processesHost === null) return undefined;
		const { otherMachines: machines, processes, terminals } = processesHost;
		return { open: openServiceFromCard, otherMachines: machines, processes, terminals };
	}, [openServiceFromCard, processesHost]);
	const { openShown: openShownUsagePage } = usagePages;
	const openUsagePageFromMenu = useMemoizedFn((source: 'button' | 'keyboard') => {
		view.closeSurfacesOverContent();
		openShownUsagePage?.(source);
	});
	const sidebarMenu = useWorkbenchSidebarMenu({
		afterMenu: view.afterMenu,
		limits,
		machinesSaved: machineMarks !== null,
		rowEnd: sidebarRowEnd,
		sidebarShortcutLabel: view.sidebarShortcutLabel,
		sidebarToggleLabel: view.sidebarToggleLabel,
		toggleSidebar: view.toggleSidebar,
	});
	const openRepository = useMemoizedFn(() =>
		invokeWorkbenchRepositoryStar(actionRuntime, view.actionScope),
	);
	const moreMenu = useWorkbenchMoreMenu({
		afterMenu: view.afterMenu,
		openExternal,
		openProcessesPage: openShownProcessesPage === undefined ? undefined : openProcessesPageFromMenu,
		openReleaseNotes: onShowReleaseNotes,
		openRepository,
		openSettings: view.settings,
		openShortcuts: view.shortcuts,
		openUsagePage: openShownUsagePage === undefined ? undefined : openUsagePageFromMenu,
		processesPageShortcutLabel: shortcutLabelForAction(WORKBENCH_ACTION_IDS.openProcessesPage),
		settingsLabel: view.settingsLabel,
		settingsShortcutLabel: view.settingsShortcutLabel,
		shortcutsShortcutLabel: shortcutLabelForAction(WORKBENCH_ACTION_IDS.openShortcuts),
		update: view.update,
		usagePageShortcutLabel: shortcutLabelForAction(WORKBENCH_ACTION_IDS.openUsagePage),
	});
	const reorderModifier = shortcutPlatform === 'apple' ? 'meta' : 'ctrl';
	const rail = (
		<WorkbenchRail
			iconChoices={navigationIconChoices}
			limits={limits}
			machineMarks={machineMarks}
			messages={view.projectNavigationMessages}
			moreMenu={moreMenu}
			navigationIcons={view.authority.navigationIcons}
			newLabel={view.newLabel}
			listOpen={railShown ? view.isSidebarVisible : undefined}
			onScope={view.pressSidebarScope}
			onSearch={view.search}
			onShowReleaseNotes={onShowReleaseNotes}
			onVersionTold={settleVersionTold}
			projectAgents={agentPresentation.projectAgents}
			projectWorkspaceState={view.projectWorkspaceState}
			removeProject={view.removeProject}
			renameProject={view.renameProject}
			reorderModifier={reorderModifier}
			searchLabel={view.searchLabel}
			searchShortcutId={view.searchShortcutId}
			searchShortcutLabel={view.searchShortcutLabel}
			sidebarMenu={sidebarMenu}
			startWork={view.startWork}
			update={view.update}
			updatedVersion={signedVersion}
			workspaceLocationSource={workspaceLocationSource}
			worktreeCommands={view.worktreeCommands}
		/>
	);
	// One sidebar, docked in its resizable panel, opened over the content in a narrow window, or
	// filling the window in the mobile layout, where it keeps the window's colors: the window's own
	// buttons and the File Bar's lie over it.
	const sidebarPanel = (
		<div
			className={styles['leftPanel']}
			data-file-bar-toggle={
				(view.sidebarPresentation === 'fill' && fileBar !== undefined) || undefined
			}
			data-slot='workbench-left-panel'
			ref={view.sidebarPresentation === 'docked' ? attachThemeSide : undefined}
		>
			{/* Before the controls over it, so each takes itself out of the region. */}
			<div
				aria-hidden='true'
				className={styles['windowDragRegion']}
				data-slot='workbench-window-drag-region'
			/>
			{/* The name stands right after the rail's mark. The controls are of no focus region, so a press
			    on one leaves the keys where they were. */}
			<div className={styles['sidebarTopRow']} data-slot='workbench-sidebar-top-row'>
				<span className={styles['productName']}>
					{intl.formatMessage(workbenchMessages.productName)}
				</span>
				{sessionSwitcher === null ? null : (
					<div
						className={styles['sessionSwitcher']}
						data-slot='workbench-session-switcher-position'
					>
						<WorkbenchSessionSwitcher switcher={sessionSwitcher} touch={view.touchSizes} />
					</div>
				)}
				{sidebarToggle}
			</div>
			<div className={styles['sidebarList']} data-workbench-focus-region='sidebar'>
				<WorkbenchSidebar
					progress={view.progress}
					rowEnd={sidebarRowEnd}
					contentDragHover={movesContents ? contentHover : undefined}
					activateWorkspace={view.activateWorkspace}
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
					onShortcuts={view.shortcuts}
					machineMarks={machineMarks}
					machineMenu={machineMenu}
					navigationIcons={view.authority.navigationIcons}
					reorderModifier={reorderModifier}
					returnToTerminal={view.returnToTerminal}
					projectLabel={view.projectLabel}
					projectNavigationMessages={view.projectNavigationMessages}
					projectWorkspaceState={view.projectWorkspaceState}
					workspaceAgentOverviews={agentPresentation.workspaceAgentOverviews}
					workspaceAgentLaunch={view.workspaceAgentLaunch}
					removeProject={view.removeProject}
					reorderProject={view.reorderProject}
					moveWorkspace={view.moveWorkspace}
					renameProject={view.renameProject}
					focusRequest={view.sidebarFocusRequest}
					sidebarMenu={sidebarMenu}
					starHint={starHintShown ? starHintCard : undefined}
					startWork={view.startWork}
					update={view.update}
					onShowReleaseNotes={onShowReleaseNotes}
					toggleProjectExpansion={view.toggleProjectExpansion}
					toggleRecentsExpansion={view.toggleRecentsExpansion}
					toggleMainAgentRow={agentPresentation.toggleMainAgentRow}
					toggleWorkspaceAgents={agentPresentation.toggleWorkspaceAgents}
					updateWorkspace={view.updateWorkspace}
					workspaceLocationSource={workspaceLocationSource}
					workspaceServices={workspaceServices}
					worktreeCommands={view.worktreeCommands}
				/>
			</div>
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
				option={view.projectWorkspaceConfirmation.option}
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
	// With several rows of Tabs in sight, the docked Areas' and the open floating window's, the Area
	// the keys act on marks its Tab row, and while that is the window's no docked row is marked. While
	// the keys are in the File Bar no row is marked at all: the Area they act on stays the same, and
	// its active Tab lies flat with every other row's, a lone row's too.
	const windowQuiet = view.floatingFrame !== null && floatingFrame.layout.inactive;
	const keysInWindow = view.floatingFrame !== null && windowLarge;
	const markedArea =
		!fileBarHoldsKeys &&
		(dockedAreas.length > 1 || windowQuiet) &&
		keysArea !== null &&
		dockedAreas.includes(keysArea)
			? keysArea
			: null;
	// A request to focus the Tab row reaches the docked Area the keys acted on as it was made, else the
	// first.
	const tabRowFocusArea =
		view.tabStripFocusArea !== null && dockedAreas.includes(view.tabStripFocusArea)
			? view.tabStripFocusArea
			: (dockedAreas[0] ?? null);
	// What an Area's row of Tabs does with them. The first docked Area's follows the window's route;
	// every other one acts on its own Area, as the floating window's does.
	const tabCallbacksOf = (context: WorkbenchTerminalContext): AreaTabCallbacks => {
		if (context === terminalContext) {
			return {
				onCloseTabs: view.onCloseTabs,
				onSelectTab: view.selectTab,
				onSetTabTitle: view.setTabTitle,
				onTabsChange: view.onTabsChange,
			};
		}
		const { terminalContextId } = context;
		const { areaTabs } = view;
		return {
			onCloseTabs: (actionContext, request) =>
				areaTabs.close(terminalContextId, actionContext, request),
			onSelectTab: (actionContext, input) =>
				areaTabs.select(terminalContextId, actionContext, input),
			onSetTabTitle: (tabId) => areaTabs.rename(terminalContextId, tabId),
			onTabsChange: (actionContext, change) =>
				areaTabs.change(terminalContextId, actionContext, change),
		};
	};
	const mobileTabCallbacks = mobileContext === null ? null : tabCallbacksOf(mobileContext);
	// Each docked Area's own Tab row. Only the rows along the window's top keep the places of the
	// buttons floating over the title bar. No Workspace has no Tab Strip, so its row keeps the Sidebar
	// button's place and the window's drag. The mobile layout's bar takes the strip's place.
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
					{view.mobileLayout ? sidebarTogglePlace : null}
					{windowStartPlaceShown ? <WorkbenchWindowStartPlace /> : null}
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
		const tabCallbacks = tabCallbacksOf(context);
		return (
			<WorkbenchOwnViewTabRow
				key={terminalContextId}
				actionRuntime={actionRuntime}
				contentDrops={tabRowContentDrops}
				newTabSections={view.newTabSections(
					terminalContextId,
					filesOpen ? newFileInRow : undefined,
					newGitGraph,
				)}
				onNewTerminal={(request) => view.newTab(terminalContextId, request)}
				onTabDragDetach={carryTabFrom(terminalContextId)}
				onBlankPointerDown={
					areaDrags === undefined || dockedTreeAreas.length < 2
						? undefined
						: (event, icon) => {
								areaDrags.pressArea({ kind: 'tabs', terminalContextId }, event, icon);
							}
				}
				onCloseTabs={tabCallbacks.onCloseTabs}
				focusRequest={tabRowFocusArea === terminalContextId ? view.tabStripFocusRequest : 0}
				getTabCreationAvailability={(intent) =>
					view.getTabCreationAvailability(terminalContextId, intent)
				}
				marked={markedArea === terminalContextId}
				onSelectTab={tabCallbacks.onSelectTab}
				onSetTabTitle={tabCallbacks.onSetTabTitle}
				onTabsChange={tabCallbacks.onTabsChange}
				parentActionScope={view.actionScope}
				reserveFileBarToggleSpace={fileBar !== undefined && place.top && place.end}
				reserveWindowControlsSpace={place.top && place.end}
				reserveWindowStartSpace={place.top && place.start && windowStartPlaceShown}
				ownViewMaximizeRow={(before) => view.areaLayout.maximizeRow(terminalContextId, before)}
				ownViewTabs={fileBarView?.ownViewTabs ?? null}
				panelWorkspaceStore={context.panelWorkspaceStore}
				runtime={projectWorkspaceRuntime}
				source={floatingWindows.docked.rowOf(terminalContextId)}
				statusAdornments={agentPresentation.tabStatusAdornments}
				tabIdentityIcons={agentPresentation.tabIdentityIcons}
				areaMenu={dockedTreeAreas.length > 1 ? areaMenuOf(terminalContextId) : undefined}
				onRestoreArea={
					maximizedArea === terminalContextId ? restoreAreaOf(terminalContextId) : undefined
				}
				groupMenuItems={groupMenuItemsOf(terminalContextId)}
				moveMenu={tabMoveMenuOf(context)}
				tabMenuItems={tabMenuItemsOf(terminalContextId)}
				tabTitleMarks={tabTitleMarks}
				tabStripMessages={tabStripMessages}
				preview={previewTab}
				terminalContextId={terminalContextId}
				titleBar={place.top}
				unsavedContents={unsavedContents}
			/>
		);
	};

	// The Panels of an Area's active Tab, docked or in the floating window, where the terminal keeps the
	// keys first while the keys act on that Area.
	const renderPanelWorkspace = (
		context: WorkbenchTerminalContext,
		floating: boolean,
	): React.ReactNode => (
		<WorkbenchPanelWorkspace
			actionRuntime={actionRuntime}
			authority={view.authority}
			childTerminalCreation={view.childTerminalCreation}
			terminalAgentStart={view.terminalAgentStart}
			childTerminalDrawerStart={view.childTerminalDrawerStart}
			closeChildTerminal={view.closeAgentPanel}
			closeQuestionOption={view.closeQuestionOption}
			createPanelTerminal={view.createPanelTerminal}
			fileTitles={fileOverlay?.panelFileTitles}
			fileViews={fileBarView?.fileOverlay.panelFiles}
			focusFileContent={view.focusFileContent}
			webPageMenu={webPageMenu}
			webPages={webPageHost}
			processesPages={processesPages.host}
			usagePages={usagePages.host}
			contentMoves={view.contentMoves}
			floating={floating}
			machineMarks={machineMarks}
			machineMenu={machineMenu}
			terminalNotifications={fileBarView?.notifications}
			terminalFileLinks={fileBarView?.terminalFileLinks}
			terminalWebLinks={webLinks.terminalWebLinks}
			panelWorkspaceStore={context.panelWorkspaceStore}
			parentActionScope={view.actionScope}
			presentationAgentStatuses={agentPresentation.presentationAgentStatuses}
			agentConversations={agentConversations}
			reportActionOutcome={view.reportActionOutcome}
			requestTerminalFocus={view.requestTerminalFocus}
			resizeChildTerminalDrawer={view.resizeChildTerminalDrawer}
			shortcutLabelForAction={shortcutLabelForAction}
			terminalAutoFocusAllowed={
				view.terminalAutoFocusAllowed &&
				keysArea === context.terminalContextId &&
				(floating || !windowLarge)
			}
			terminalContextId={context.terminalContextId}
			terminalFocusRequest={view.terminalFocusRequest}
			terminalPathDrops={fileBarView?.terminalPathDrops}
			terminalSelections={fileBarView?.terminalSelections}
			terminalMenuEntries={terminalMenuEntries}
			terminalSurface={terminalSurface}
		/>
	);
	// The floating window's one row: the Tabs of its Area, and those of this window's own views.
	const renderFloatingTabRow = (
		context: WorkbenchTerminalContext | null,
		onBlankDoubleClick: () => void,
	): React.ReactNode => {
		if (shownWorkspace === undefined) return null;
		const tabCallbacks = context === null ? null : tabCallbacksOf(context);
		const areaId = context?.terminalContextId;
		return (
			<WorkbenchOwnViewTabRow
				key={shownWorkspace.id}
				actionRuntime={actionRuntime}
				// The window that holds only this window's own views has their row's menu.
				areaMenu={
					areaId === undefined
						? fileBarView?.ownViewTabs?.rowMenu
						: () => view.floatingAreas.menu(areaId)
				}
				contentDrops={tabRowContentDrops}
				floating
				focusRequest={0}
				newTabSections={
					areaId === undefined
						? undefined
						: view.newTabSections(areaId, filesOpen ? newFileInWindow : undefined, newGitGraph)
				}
				// The row is the window's title bar, so a double click on its blank space is the window's.
				onBlankDoubleClick={onBlankDoubleClick}
				onNewTerminal={areaId === undefined ? undefined : (request) => view.newTab(areaId, request)}
				onTabDragDetach={areaId === undefined ? undefined : carryTabFrom(areaId)}
				onCloseTabs={tabCallbacks?.onCloseTabs}
				onSelectTab={tabCallbacks?.onSelectTab}
				onSetTabTitle={tabCallbacks?.onSetTabTitle}
				onTabsChange={tabCallbacks?.onTabsChange}
				ownViewTabs={fileBarView?.ownViewTabs ?? null}
				parentActionScope={view.actionScope}
				panelWorkspaceStore={context?.panelWorkspaceStore}
				runtime={projectWorkspaceRuntime}
				source={floatingWindows.rowOf(shownWorkspace.id)}
				statusAdornments={agentPresentation.tabStatusAdornments}
				tabIdentityIcons={agentPresentation.tabIdentityIcons}
				groupMenuItems={areaId === undefined ? undefined : groupMenuItemsOf(areaId)}
				moveMenu={context === null ? undefined : tabMoveMenuOf(context)}
				tabMenuItems={areaId === undefined ? undefined : tabMenuItemsOf(areaId)}
				tabTitleMarks={tabTitleMarks}
				preview={previewTab}
				tabStripMessages={tabStripMessages}
				terminalContextId={areaId}
				unsavedContents={unsavedContents}
			/>
		);
	};

	// Among several docked Areas of Tabs, a drag of the File Bar's toggles row moves it as a whole Area;
	// beside one, it moves the File Bar to the other side, as it always has. Its ⋯ keeps its press.
	// Over the layout, the File Bar and its scrim step away while it is dragged, so the layout beneath
	// takes the drop; a move that applies leaves it where it went, and anything else brings it back as
	// it was, with the keys where they were as the press began, before the press and its stepping away
	// took them. Where it docked meanwhile, as room came back, its active view takes keys it held, and
	// the keys' Area comes back only if it is still there.
	const placeFileBar = fileBarOverlay?.placed;
	const fileBarRowDrag =
		areaDrags === undefined || dockedTreeAreas.length < 2
			? (fileBarColumn?.onRowPointerDown ?? null)
			: (event: React.PointerEvent<HTMLElement>) => {
					const menu = event.target instanceof Element && event.target.closest(AREA_MENU) !== null;
					if (menu) return;
					const areaBefore = projectWorkspaceRuntime.getFocusedArea();
					const { activeElement: keys, body } = event.currentTarget.ownerDocument;
					const keysInFileBar = resolveWorkbenchFileBarFromTarget(keys) !== null;
					areaDrags.pressArea(
						{ kind: 'file-bar' },
						event,
						null,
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
											if (areaBefore !== null) projectWorkspaceRuntime.focusArea(areaBefore);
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
	// below the Tab row.
	const dockedFileBarPlace = fileBarColumn === null ? null : findFileBarPlace(dockedLayout);
	let fileBarTopRow: {
		readonly leadingPlace: React.ReactElement | null;
		readonly trailingPlaces: boolean;
	} | null = null;
	if (fileBarOverlay?.fill === true) {
		fileBarTopRow = { leadingPlace: sidebarTogglePlace, trailingPlaces: true };
	} else if (dockedFileBarPlace?.top === true) {
		fileBarTopRow = {
			leadingPlace:
				dockedFileBarPlace.start && windowStartPlaceShown ? <WorkbenchWindowStartPlace /> : null,
			trailingPlaces: dockedFileBarPlace.end,
		};
	}
	const fileBarLandmark =
		fileBarView === null || fileBarContent === null ? null : (
			<aside
				aria-label={fileBarContent.label}
				className={styles['fileBarPanel']}
				data-docked={fileBarColumn === null ? undefined : ''}
				data-slot='file-bar'
				data-trailing-places={fileBarTopRow?.trailingPlaces === true ? '' : undefined}
				data-workbench-focus-region='file-bar'
				onKeyDown={fileBarOverlay?.onKeyDown}
				ref={attachFileBar}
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
							holdsKeys={fileBarHoldsKeys}
							localFileHost={fileBarView.localFileHost}
							localHistory={fileBarView.localHistory}
							notifications={fileBarView.sourceControlNotifications}
							onRowPointerDown={fileBarRowPress}
							onSelectView={fileBarContent.onSelectView}
							openEditors={fileBarView.openEditors}
							openEditorsRequest={fileBarContent.openEditorsRequest}
							openExternal={openExternal}
							openFile={fileBarView.fileOverlay.openFile}
							place={fileBarContent.place}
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
							settings={userSettings}
							shortcutLabelForAction={shortcutLabelForAction}
							storage={fileBarView.recordStorage}
							surface={fileBarColumn === null ? 'ground' : 'sheet'}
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
				{/* What stands in place of the views while they load, cannot load or have no machine to
				    show: docked, on the sheet the views stand on, under a row's height of ground. */}
				<div className={styles['fileBarInstead']}>
					{fileBarContent.failure === null || fileBarContent.machineDeleted !== null ? null : (
						<p className={styles['fileBarFailure']}>{fileBarContent.failure}</p>
					)}
					<div className={styles['fileBarNotice']}>
						<fileBarView.MachineDeleted
							deleted={fileBarContent.machineDeleted}
							focusRequest={fileBarContent.viewFocusRequest}
						/>
					</div>
				</div>
				{fileBarColumn !== null && placedByLayout ? renderAreaDrop(null) : null}
			</aside>
		);
	// Docked in the layout, over the terminal area and filling the window, the landmark moves between
	// the places as it is, so its views keep what they show.
	const fileBarPlace =
		fileBar === undefined ? null : (
			<div className={styles['fileBarPlace']} ref={fileBar.surface.standIn} />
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
									dividerLabel: fileBarColumn.label,
									id: fileBarColumn.id,
									minSize: fileBarColumn.minSize,
									neighborMinSize: fileBarColumn.neighborMinSize,
									onDividerDoubleClick: fileBarColumn.onDividerDoubleClick,
									onDividerKeyDown: fileBarColumn.onDividerKeyDown,
									onResize: fileBarColumn.onResize,
									panelReference: fileBarColumn.panelReference,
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
			{authorityNotice === null ? null : (
				<span
					className={styles['statusNoticeText']}
					data-persistent={authorityNotice.persistent || undefined}
				>
					{authorityNotice.message}
				</span>
			)}
			{/* What the person just did comes first: a reference that did not go to its Agent, and what the
			    Workspace they closed left on disk. */}
			{referenceOffer === null || !statusLineFree ? null : (
				<WorkbenchStatusOffer
					answers={[['copy', intl.formatMessage(webPageMessages.referenceCopyAnswer)]]}
					message={referenceOffer.message}
					onAnswer={referenceOffer.copy}
				/>
			)}
			{leftWorktrees === null || referenceOffer !== null || !statusLineFree ? null : (
				<WorkbenchLeavingOffer
					answers={[
						['reopen', intl.formatMessage(workbenchMessages.worktreesLeftReopen)],
						['delete', intl.formatMessage(workbenchMessages.worktreesLeftDelete)],
					]}
					key={leftWorktrees.path}
					message={intl.formatMessage(workbenchMessages.worktreesLeft, {
						name: leftWorktrees.name,
					})}
					onAnswer={leftWorktrees.answer}
					onEnd={leftWorktrees.end}
				/>
			)}
			{confirmationOffer === null || justDone || !statusLineFree ? null : (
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
			{/* An Agent's question is answered first; an update leaves by itself, before what stays. */}
			{announcedVersion === undefined ||
			confirmationOffer !== null ||
			justDone ||
			!statusLineFree ? null : (
				<WorkbenchUpdatedNotice
					onEnd={settleVersionTold}
					onShowReleaseNotes={onShowReleaseNotes}
					version={announcedVersion.version}
				/>
			)}
			{/* The terminals left wait for no one. */}
			{terminalsLeftNotice === null ||
			announcedVersion !== undefined ||
			confirmationOffer !== null ||
			justDone ||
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
		const ownContent = (
			<>
				{context !== null && shown ? renderPanelWorkspace(context, false) : null}
				{!first || (context !== null && shown) ? null : (
					<div
						className={styles['emptyWindow']}
						data-slot='workbench-empty-window'
						onDoubleClick={context === null ? undefined : view.onEmptyContentDoubleClick}
						ref={emptyWindow}
						tabIndex={context === null ? -1 : undefined}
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
						{view.projectWorkspaceState.workspaces.length > 0 || windowPage !== null ? null : (
							<WorkbenchNoWorkspace startWork={view.startWork} />
						)}
						{windowPage === null ? null : (
							<WorkbenchWindowPage
								key={windowPage}
								kind={windowPage}
								processes={processesPages.host}
								usage={usagePages.host}
								onClose={closeWindowPage}
							/>
						)}
					</div>
				)}
			</>
		);
		return (
			<div
				className={styles['dockedArea']}
				data-slot='workbench-docked-area'
				data-terminal-context-id={context?.terminalContextId}
				key={terminalContextId}
				// The row's first Tab stands where the sheet starts.
				style={
					{
						'--ob-comp-tab-strip-row-start-inset': 'var(--ob-comp-workbench-sheet-inset)',
					} satisfies CSSProperties
				}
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
					{/* A view of this window's own that the Area's row shows in front lies over its content. */}
					{context === null ? (
						ownContent
					) : (
						<WorkbenchDockedOwnView
							areaId={context.terminalContextId}
							docked={floatingWindows.docked}
							onBody={ownViewPanels.setBody}
						>
							{ownContent}
						</WorkbenchDockedOwnView>
					)}
				</div>
				{context === null ? null : renderAreaDrop(context)}
			</div>
		);
	};
	// The place below the window's top Tab rows, which the floating window and a File Bar without room
	// of its own lie over.
	const dockedLayer = (
		<div
			className={styles['dockedLayer']}
			data-slot='workbench-docked-layer'
			data-touch={(view.mobileLayout && view.touchSizes) || undefined}
			data-workbench-focus-region='terminal'
			ref={floatingFrame.terminalAreaReference}
		/>
	);
	const renderFileOverlay = (
		layout: FileOverlayFrameLayout | FileOverlayWindowLayout,
	): React.ReactNode =>
		fileBarView === null || fileOverlayHost === null || FileOverlayHost === null ? null : (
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
				layout={layout}
				listFolderImages={fileBarView.listFolderImages}
				platform={fileOverlayHost.platform}
				ref={fileOverlayHost.reference}
				renderBlame={fileBarView.renderBlame}
				renderGitGraph={fileBarView.renderGitGraph}
				replacePreviews={fileBarView.replacePreviews(fileOverlayHost.workspaceId)}
				returnFocus={fileOverlayHost.returnFocus}
				shortcutLabels={fileOverlayHost.shortcutLabels}
				store={fileOverlayHost.store}
				workspaceId={fileOverlayHost.workspaceId}
			/>
		);
	const floatingWindow =
		view.floatingFrame === null || shownWorkspace === undefined ? (
			renderFileOverlay({ ...floatingFrame.layout, kind: 'frame' })
		) : (
			<WorkbenchFloatingWindow
				agentStatuses={agentPresentation.presentationAgentStatuses}
				close={closeFloatingWindow}
				context={floatingContext}
				docks={floatingDocks}
				floatDrop={contentFloat}
				focusArea={view.requestTerminalFocus}
				focusOwnViews={focusOwnViews}
				frame={view.floatingFrame}
				keysInFileBar={fileBarHoldsKeys}
				lastLines={terminalLastLines}
				layout={floatingFrame.layout}
				renderOwnViews={({ front: shown, slots }) =>
					renderFileOverlay({
						front: shown === 'own-views',
						kind: 'window',
						panelViews: ownViewPanels.panelViews,
						slots,
					})
				}
				renderPanels={(context) => (
					<>
						{renderPanelWorkspace(context, true)}
						{renderAreaDrop(context, false)}
					</>
				)}
				renderTabs={renderFloatingTabRow}
				previewTabs={previewTab?.ids}
				returnToTerminal={view.returnToTerminal}
				shortcuts={{
					close: fileOverlayHost?.shortcutLabels.closeOverlay,
					toggleFull: fileOverlayHost?.shortcutLabels.toggleFull,
				}}
				supplyFocusRegion={view.supplyFocusRegion}
				tabIdentityIcons={agentPresentation.tabIdentityIcons}
				unsavedContents={unsavedContents}
				windows={floatingWindows}
				workspaceId={shownWorkspace.id}
			/>
		);
	const listedWorkspaces = view.projectWorkspaceState.workspaces;
	const readWorkspaceIcon = React.useMemo(
		() => workspaceIconReader(navigationIconChoices, listedWorkspaces),
		[listedWorkspaces, navigationIconChoices],
	);
	const workbench = (
		<div
			className={styles['root']}
			data-rail={railShown || undefined}
			data-workbench-touch={view.touchSizes || undefined}
			onBlurCapture={view.onRootBlurCapture}
			onFocusCapture={view.onRootFocusCapture}
			ref={view.shortcutScopeReference}
		>
			<div className={styles['noticeColumn']} ref={noticePlace.attach}>
				{fileBarView === null ? null : (
					<>
						<fileBarView.NotificationCards
							isCovered={floatingFrame.covers}
							queue={fileBarView.notifications}
							returnFocus={fileBarView.fileOverlay.focusFront}
						/>
						<fileBarView.QuestionDialog questions={fileBarView.questions} />
						<fileBarView.FileHoverCard hover={fileBarView.fileHover} />
					</>
				)}
				{notices}
				{statusNotice}
			</div>
			{/* Before the Sidebar in the focus order, wherever the Sidebar opens. */}
			{railShown ? (
				<div
					className={styles['rail']}
					data-over-content={view.sidebarPresentation === 'overlay' || undefined}
					onKeyDown={
						view.sidebarPresentation === 'overlay' ? view.onSidebarOverlayKeyDown : undefined
					}
					ref={attachThemeSide}
				>
					{rail}
				</div>
			) : null}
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
						ref={attachThemeSide}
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
					{rail}
					{sidebarPanel}
				</div>
			) : null}
			{fileBarSurface}
			{/* While the Sidebar hides, its button floats over the start of the row at the content's upper
			    left, whichever row that is, so it stays in one place as Areas and Tabs come and go. The Tab
			    list covers it, as it covers the bar. */}
			{view.isSidebarVisible || tabListShown ? null : (
				<div
					className={styles['sidebarToggle']}
					data-beside-rail={railShown || undefined}
					data-slot='workbench-sidebar-toggle-position'
				>
					{sidebarToggle}
				</div>
			)}
			{/* The list's strip stays mounted through the mobile layout, hidden and inert while the list
			    is closed, because the Tab Actions and their shortcuts resolve through it. */}
			{mobileContext === null || mobileTabCallbacks === null ? null : (
				<WorkbenchTabList
					actionRuntime={actionRuntime}
					focusRequest={view.tabStripFocusRequest}
					getTabCreationAvailability={(intent) =>
						view.getTabCreationAvailability(mobileContext.terminalContextId, intent)
					}
					identityIcons={agentPresentation.tabIdentityIcons}
					panelWorkspaceStore={mobileContext.panelWorkspaceStore}
					newTabSections={view.newTabSections(
						mobileContext.terminalContextId,
						undefined,
						undefined,
					)}
					newTabShortcutLabel={shortcutLabelForAction(WORKBENCH_ACTION_IDS.createTerminal)}
					onClose={view.dismissTabList}
					onCloseTabs={mobileTabCallbacks.onCloseTabs}
					onKeyDown={view.onTabListKeyDown}
					onNewTab={(request) => view.newTab(mobileContext.terminalContextId, request)}
					onSelectTab={mobileTabCallbacks.onSelectTab}
					onSetTabTitle={mobileTabCallbacks.onSetTabTitle}
					onTabsChange={mobileTabCallbacks.onTabsChange}
					open={tabListShown}
					parentActionScope={view.actionScope}
					statusAdornments={agentPresentation.tabStatusAdornments}
					groupMenuItems={groupMenuItemsOf(mobileContext.terminalContextId)}
					tabMenuItems={tabMenuItemsOf(mobileContext.terminalContextId)}
					tabModel={mobileContext.tabModel}
					preview={previewTab}
					tabStripMessages={tabStripMessages}
					touch={view.touchSizes}
					unsavedContents={unsavedContents}
					workspaceId={activeLocation.kind === 'workspace' ? activeLocation.workspaceId : null}
					workspaceName={view.activeWorkspaceName}
				/>
			)}
			<div
				className={styles['layout']}
				data-covered={layoutCovered || undefined}
				data-slot='workbench-layout'
			>
				<ResizablePanelGroup
					disableCursor
					onLayoutChanged={view.onLayoutChanged}
					orientation='horizontal'
					resizeTargetMinimumSize={WORKBENCH_GROUND_RESIZE_TARGET_SIZE_PX}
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
								panelRef={view.leftPanelReference}
							>
								{sidebarPanel}
							</ResizablePanel>
							<ResizableHandle
								className={styles['sidebarEdge']}
								onDoubleClick={view.resetSidebarWidth}
								onKeyDown={view.onSidebarDividerKeyDown}
								onPointerDown={captureDividerPointer}
							/>
						</>
					)}
					{/* The docked Areas and the File Bar share their own group, so resizing the Sidebar or the
					    window leaves the File Bar's width as it was, wherever it stands. */}
					<ResizablePanel id='workbench-main'>
						<div className={styles['rightPanel']} data-slot='workbench-right-panel'>
							<WorkbenchDockedLayout
								besideRail={railShown}
								fileBar={dockedFileBar}
								hiddenAreas={hiddenAreas}
								layer={dockedLayer}
								layout={dockedLayout}
								raisesOne={keysInWindow || fileBarHoldsKeys || markedArea !== null}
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
			    the place the File Bar would take while a release there would move it, where it shows as
			    it will stand: its row over its sheet. */}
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
							data-beside-rail={(fileBarMoveCatcher.zone.side === 'left' && railShown) || undefined}
							data-side={fileBarMoveCatcher.zone.side}
							data-slot='workbench-file-bar-move-zone'
							style={
								{
									'--ob-comp-workbench-file-bar-move-zone-inline-size': `${fileBarMoveCatcher.zone.inlineSize}px`,
									'--ob-comp-workbench-file-bar-move-zone-inline-start': `${fileBarMoveCatcher.zone.inlineStart}px`,
								} satisfies CSSProperties
							}
						>
							<WorkbenchDropBox ghost={null} head='tab-row' />
						</div>
					)}
				</div>
			)}
			{/* The shown Workspace's floating window lies over the layout, after the File Bar in the focus
			    order, and never takes part in the layout, so the terminal area keeps its size. */}
			<div className={styles['fileOverlayRegion']} data-workbench-focus-region='file-overlay'>
				{floatingWindow}
			</div>
			{fileBarView === null ? null : (
				<LastingElementsRest elements={fileBarView.fileOverlay.panelFiles} />
			)}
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
						navigationIcons: view.authority.navigationIcons,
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
					isCovered={floatingFrame.covers}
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
					terminalFolders={fileBarView.terminalFolders}
					textFiles={fileBarView.textFiles}
				/>
			)}
			{view.agentStart === undefined ? null : (
				<WorkbenchAgentStartDialog
					catalogOf={view.agentStart.catalogOf}
					finalFocus={view.agentStart.finalFocus}
					onClose={view.closeAgentStart}
					onStart={view.startAgent}
					places={view.agentStart.places}
				/>
			)}
			{view.worktreeForm === undefined ? null : (
				<WorkbenchWorktreeFormDialog
					folderPicker={projectFolderAcquisition}
					form={view.worktreeForm}
					key={view.worktreeForm.key}
					onOpenSetting={view.openWorktreeSetting}
					settings={userSettings}
					visible={isShortcutScopeActive}
				/>
			)}
			{view.worktreeRemoval === undefined ? null : (
				<WorkbenchWorktreeRemovalDialog
					key={view.worktreeRemoval.key}
					removal={view.worktreeRemoval}
				/>
			)}
			{view.machineMove === undefined ? null : (
				<WorkbenchMachineMoveDialog key={view.machineMove.key} move={view.machineMove} />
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
			{view.newProjectDialog.open ? (
				<NewProjectDialog onClose={view.newProjectDialog.close} onCreate={view.createProject} />
			) : null}
		</div>
	);
	return (
		<WorkbenchKeyboardScopeContext.Provider value={view.keyboardScopeRegistry}>
			<FileContentIconContext.Provider
				value={fileBarView?.readFileContentIcon ?? readNoFileContentIcon}
			>
				<WorkspaceIconContext.Provider value={readWorkspaceIcon}>
					<MarkdownDownloadsContext value={desktopFileHost?.downloads ?? null}>
						{workbench}
					</MarkdownDownloadsContext>
				</WorkspaceIconContext.Provider>
			</FileContentIconContext.Provider>
		</WorkbenchKeyboardScopeContext.Provider>
	);
}
