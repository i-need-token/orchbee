export { Workbench } from './Workbench';
export { WorkbenchNotificationCards } from './components/workbench-notification-cards/WorkbenchNotificationCards';
export { useWorkbenchNotificationQueue } from './components/workbench-notification-cards/hooks/useWorkbenchNotificationQueue';
export { loadWorkbenchFileBarHost } from './file-bar-host/loadWorkbenchFileBarHost';
export type { WorkbenchFileBarHost } from './file-bar-host/workbench-file-bar-host-contract';
export { useWorkbenchConfiguredCommandKeys } from './hooks/useWorkbenchConfiguredCommandKeys';
export { useWorkbenchSettingsFileDoor } from './hooks/useWorkbenchSettingsFileDoor';

export { WorkbenchProjectWorkspaceRuntime } from './model/WorkbenchProjectWorkspaceRuntime';
export { matchesWorkbenchProjectCreation } from './model/matchesWorkbenchProjectCreation';
export { findActiveTerminalFocusTarget } from './utils/workbench-terminal-focus-target';
export { focusActiveWebPage } from './utils/workbench-focused-panel-content';
export { resolveActiveTerminalPresentationId } from './utils/resolveActiveTerminalPresentationId';
export {
	readWorkbenchClientSelection,
	readWorkbenchShownContentId,
	readWorkbenchShownFileContents,
	readWorkbenchShownAreas,
	readWorkbenchShownPresentationId,
	readWorkbenchShownTabIds,
	showWorkbenchClientTarget,
} from './model/workbench-client-selection';
export type { WorkbenchClientTarget, WorkbenchShownArea } from './model/workbench-client-selection';
export type { WorkbenchWindowView } from './model/workbench-window-view';
export type {
	WorkbenchAgentCatalogSnapshot,
	WorkbenchAgentCatalogSource,
	WorkbenchMachineAgentCatalogs,
	WorkbenchAgentDrafts,
	WorkbenchAgentDraftStart,
	WorkbenchAgentDraftUpdate,
} from './types/workbench-agent-start';
export type { WorkbenchClientBuild } from './types/workbench-client-build';
export type {
	WorkbenchClientUpdate,
	WorkbenchUpdateOffer,
	WorkbenchUpdateCheckAction,
	WorkbenchUpdateCheckAnswer,
	WorkbenchUpdateCheckStatus,
	WorkbenchUpdateCheckUnavailableReason,
	WorkbenchUpdateInstallState,
	WorkbenchUpdatePhase,
	WorkbenchUpdateProgress,
	WorkbenchUpdateWait,
} from './types/workbench-client-update';
export { WorkbenchUpdateCheckModel } from './model/WorkbenchUpdateCheckModel';
export { WorkbenchStarHintModel } from './model/WorkbenchStarHintModel';
export type { WorkbenchStarHintRecord } from './types/workbench-star-hint';
export type { WorkbenchUpdatedVersion } from './types/workbench-updated-version';
export { WorkbenchTerminalsLeftChannel } from './model/WorkbenchTerminalsLeftChannel';
export { invokeWorkbenchClientUpdate } from './actions/invokeWorkbenchClientUpdate';
export { invokeWorkbenchRepositoryStar } from './actions/invokeWorkbenchRepositoryStar';
export type { WorkbenchEnvironmentMarker } from './types/workbench-environment-marker';
export type {
	WorkbenchMachineAct,
	WorkbenchMachineConnection,
	WorkbenchMachineConnections,
	WorkbenchMachineLevels,
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
	WorkbenchMachinePlacementRow,
	WorkbenchMachineRowEnd,
	WorkbenchOtherMachines,
	WorkbenchOtherMachinesSnapshot,
	WorkbenchWorkspaceMachineMark,
} from './types/workbench-other-machines';
export type {
	WorkbenchWebPageEvent,
	WorkbenchWebPageKey,
	WorkbenchWebPageLogins,
	WorkbenchWebPageLoginsCleared,
	WorkbenchWebPageNavigation,
	WorkbenchWebPageReference,
	WorkbenchWebPageSlot,
	WorkbenchWebPageStill,
	WorkbenchWebPages,
	WorkbenchWebPagesSnapshot,
} from './types/workbench-web-pages';
export type {
	WorkbenchSessionChange,
	WorkbenchSessionChangeAnswer,
	WorkbenchSessions,
	WorkbenchSessionsSnapshot,
} from './types/workbench-sessions';
export { currentWorkbenchSession } from './model/workbench-session-rows';
export { WorkbenchSessionDialogs } from './components/workbench-session-dialogs/WorkbenchSessionDialogs';
export { WorkbenchSessionSwitcher } from './components/workbench-session-switcher/WorkbenchSessionSwitcher';
export { useWorkbenchSessionSwitcher } from './hooks/useWorkbenchSessionSwitcher';
export type { WorkbenchSessionSwitcherNotice } from './hooks/useWorkbenchSessionSwitcher';
export type {
	WorkbenchConfiguredCommandOutcome,
	WorkbenchConfiguredCommands,
} from './types/workbench-configured-commands';

export { resolveTerminalMetadataObservation } from './model/resolveTerminalMetadataObservation';
export type { WorkbenchTerminalMetadataObservation } from './model/resolveTerminalMetadataObservation';
export { WorkbenchTerminalBellEffectCoordinator } from './model/WorkbenchTerminalBellEffectCoordinator';
export type { WorkbenchTerminalBellEffect } from './model/WorkbenchTerminalBellEffectCoordinator';
export type {
	WorkbenchProjectFolderAcquisition,
	WorkbenchProjectFolderAcquisitionFailureCode,
	WorkbenchProjectFolderAcquisitionResult,
	WorkbenchProjectCreationReceipt,
	WorkbenchNewProjectFolderCapability,
	WorkbenchNewProjectFolderParent,
	WorkbenchNewProjectFolderParentResult,
	WorkbenchNewProjectFolderResult,
} from './types/workbench-project-folder-acquisition';
export type {
	WorkbenchFocusedPanel,
	WorkbenchPanelTerminal,
} from './types/workbench-focused-panel';
export type {
	WorkbenchRepository,
	WorkbenchRepositorySurvey,
} from './types/workbench-repositories';
export type {
	WorkbenchLeftWorktrees,
	WorkbenchWorktreeCommand,
	WorkbenchWorktreeDiscovery,
	WorkbenchWorktreeDiscoveryResult,
	WorkbenchWorktreeFailureCause,
	WorkbenchWorktreeFinding,
	WorkbenchWorktreeInUse,
	WorkbenchWorktreeMember,
	WorkbenchWorktreeOutcome,
	WorkbenchWorktreeRemoval,
	WorkbenchWorktreeRemovalFacts,
	WorkbenchWorktreeStoppedRemoval,
	WorkbenchWorktrees,
} from './types/workbench-worktrees';
export type {
	WorkbenchAgentNotResumed,
	WorkbenchAgentResumeNotices,
	WorkbenchAgentStartFailure,
	WorkbenchAgentStartNotices,
	WorkbenchAuthority,
	WorkbenchAuthorityChange,
	WorkbenchAuthorityClosure,
	WorkbenchAuthorityCloseContext,
	WorkbenchAuthorityContext,
	WorkbenchAuthorityCreation,
	WorkbenchAuthorityMachineChange,
	WorkbenchAuthorityPanelTerminalCreation,
	WorkbenchAuthorityChildTerminalCreation,
	WorkbenchAuthorityPanelTerminalReceipt,
	WorkbenchAuthorityProjectReceipt,
	WorkbenchAuthoritySplitRatioChange,
	WorkbenchFileContentOpened,
	WorkbenchAreaChange,
	WorkbenchAreaChangeReceipt,
	WorkbenchAuthorityTabCreation,
	WorkbenchAuthorityTabDuplication,
	WorkbenchAuthorityTabDuplicationReport,
	WorkbenchAuthorityTabReceipt,
	WorkbenchBusyTerminals,
	WorkbenchHeldRestoreOutcome,
	WorkbenchHeldRestores,
	WorkbenchTabDuplicationStop,
} from './types/workbench-authority';
export type {
	WorkbenchPortsReport,
	WorkbenchProcessEnd,
	WorkbenchProcessReference,
	WorkbenchProcesses,
	WorkbenchProcessesFailure,
	WorkbenchProcessesReading,
	WorkbenchProcessesReport,
} from './types/workbench-processes';
export type { WorkbenchUsage } from './types/workbench-usage';
export type { WorkbenchWorkspacePageOpened } from './types/workbench-workspace-page';
export type {
	WorkbenchNavigationIconChoices,
	WorkbenchNavigationIconRefusal,
	WorkbenchNavigationIcons,
	WorkbenchNavigationIconTarget,
} from './types/workbench-navigation-icons';
export type {
	WorkbenchBrowserProfile,
	WorkbenchBrowserProfiles,
	WorkbenchWebContentOpened,
	WorkbenchWebContents,
} from './types/workbench-web-contents';
export {
	WORKBENCH_SHORTCUTS,
	defaultWorkbenchShortcutBindings,
	widerWorkbenchShortcutScopes,
	workbenchScopeAdmitsSequences,
	workbenchScopedShortcutRule,
} from './utils/workbench-shortcuts';
export type {
	WorkbenchPublication,
	WorkbenchPublishedTab,
	WorkbenchPublishedTerminalContext,
} from './model/workbench-publication';
export { createDefaultWorkbenchClientView, createWorkbenchClientView } from './document';
export type { WorkbenchClientView } from './document';

export type { WorkbenchPanelPosition, WorkbenchTabPosition } from './actions/workbench-action-ids';
export {
	TERMINAL_ACTION_IDS,
	workbenchTerminalPathsInput,
	workbenchTerminalTextInput,
} from './actions/terminal-action-contracts';
export type {
	WorkbenchTerminalActionCatalog,
	WorkbenchTerminalFindInput,
	WorkbenchTerminalLinkActionInput,
} from './actions/terminal-action-contracts';
export type { WorkbenchTerminalActionShortcutLabels } from './types/workbench-terminal-action-shortcut-labels';
export type {
	WorkbenchHostActionCallback,
	WorkbenchNavigationPort,
	WorkbenchNavigationTarget,
	WorkbenchSettingOpenCallback,
	WorkbenchTerminalFontSizeChangeCallback,
} from './types/workbench-host-actions';
export type { WorkbenchShortcutClaim } from './types/workbench-shortcut-claims';
export type { WorkbenchShortcutPlatform } from './types/workbench-shortcut-platform';
export type {
	WorkbenchAgentNotification,
	WorkbenchAgentNotificationObserver,
} from './types/workbench-agent-notification';
export type {
	WorkbenchAgentConfirmation,
	WorkbenchAgentConfirmationChoice,
	WorkbenchAgentConfirmations,
} from './types/workbench-agent-confirmations';
export type {
	WorkbenchAgentConversationFollow,
	WorkbenchAgentConversations,
	WorkbenchAgentConversationState,
	WorkbenchAgentInterfaces,
	WorkbenchAgentInterfaceWatch,
	WorkbenchAgentLookups,
	WorkbenchAgentStartProgress,
	WorkbenchConversationName,
	WorkbenchConversationPlace,
	WorkbenchConversationPresence,
	WorkbenchConversationProvider,
	WorkbenchConversationReach,
	WorkbenchConversationSubagent,
} from './types/workbench-agent-conversations';
export type {
	WorkbenchAgentNames,
	WorkbenchAgentNameSource,
	WorkbenchAgentObservation,
	WorkbenchAgentSnapshot,
	WorkbenchAgentSource,
} from './types/workbench-agent-observation';
export type { WorkbenchTerminalLastLines } from './types/workbench-terminal-last-lines';
export type {
	WorkbenchWorkspaceGit,
	WorkbenchWorkspaceLocation,
	WorkbenchWorkspaceLocationSource,
} from './types/workbench-workspace-location';
export type {
	WorkbenchScopedShortcutBinding,
	WorkbenchScopedShortcutDefinition,
	WorkbenchScopedShortcutScope,
	WorkbenchShortcutBindings,
	WorkbenchShortcutId,
} from './utils/workbench-shortcuts';
export type {
	WorkbenchScopedShortcutEntry,
	WorkbenchScopedShortcutId,
} from './file-bar-host/workbench-scoped-shortcuts';
export type {
	WorkbenchTerminalActionContextProvider,
	WorkbenchTerminalPresentation,
	WorkbenchTerminalSurface,
	WorkbenchTerminalSurfaceProps,
} from './types/workbench-terminal-surface';

export { hasWorkbenchExclusiveFocusSurface } from './utils/workbench-focus-dom';

export { resolveWorkbenchAgentDisplayState } from './utils/resolveWorkbenchAgentDisplayState';
export { resolveWorkbenchAgentRowName } from './utils/workbench-agent-names';
export type {
	WorkbenchAgentNavigationInput,
	WorkbenchAgentNavigationSubscription,
} from './model/project-workbench-agent-overview';
