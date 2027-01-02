//! Defines the closed correlated Workbench request and response vocabulary and validates each
//! variant's semantic and encoded-size constraints. It carries intents and observations
//! without dispatching effects, retaining authoritative state, or admitting a Client
//! connection.

mod close_operation;
mod creation;
mod machine_change;
pub use close_operation::{
    CloseOperationOutcome, CloseOperationRead, CloseOperationResult, CloseOperationTarget,
};
mod configured_command;
mod events;
pub use events::{
    MAXIMUM_EVENT_FILTERS, MAXIMUM_EVENT_PAGE, MAXIMUM_EVENTS_BYTES, SemanticEvent,
    SemanticEventCursor, SemanticEventData, SemanticEventFilter, SemanticEventGap,
    SemanticEventKind, SemanticEventMatch, SemanticEventPosition, SemanticEventScope,
    SemanticEventSource, SemanticEventsAction, SemanticEventsFailure, SemanticEventsOutcome,
    SemanticEventsRequest, SemanticEventsResult, SemanticOutputMatch, SemanticOutputSource,
    SemanticPane, matches_semantic_filter,
};
mod graphics;
pub use configured_command::{
    ConfiguredCommandAction, ConfiguredCommandDescriptor, ConfiguredCommandFailure,
    ConfiguredCommandInvocation, ConfiguredCommandKind, ConfiguredCommandOutcome,
    ConfiguredCommandPopupSpec, ConfiguredCommandRequest, ConfiguredCommandResult,
    ConfiguredCommandSelection, ConfiguredCommandSource, ConfiguredCommandTextPoint,
    MAXIMUM_CONFIGURED_COMMAND_BYTES, MAXIMUM_CONFIGURED_COMMAND_DISPLAY_BYTES,
};
pub use graphics::{
    MAXIMUM_GRAPHICS_CHUNK_BYTES, MAXIMUM_GRAPHICS_DECODED_BYTES, MAXIMUM_GRAPHICS_LAYERS,
    MAXIMUM_GRAPHICS_LAYERS_PER_PANE, MAXIMUM_GRAPHICS_REQUEST_BYTES,
    MAXIMUM_GRAPHICS_RESIDENT_BYTES, MAXIMUM_GRAPHICS_RESULT_BYTES, MAXIMUM_GRAPHICS_SET_BYTES,
    MAXIMUM_GRAPHICS_STREAM_BYTES, PaneGraphicsAction, PaneGraphicsCapabilities,
    PaneGraphicsCellPixels, PaneGraphicsClientObservation, PaneGraphicsClientPane,
    PaneGraphicsDamage, PaneGraphicsFailure, PaneGraphicsFormat, PaneGraphicsFrame,
    PaneGraphicsLayer, PaneGraphicsOutcome, PaneGraphicsPlacement, PaneGraphicsRequest,
    PaneGraphicsResult, PaneGraphicsStreamImage, PaneGraphicsTarget, PaneGraphicsTransport,
    graphics_base64_bytes, graphics_layer_id, graphics_rgba_bytes,
};
mod plugin_popup;
pub use plugin_popup::{ClientPopupSource, PluginPopupSize, PluginPopupSpec};
mod plugins;
pub use plugins::{
    MAXIMUM_ENCODED_PLUGIN_REQUEST_BYTES, MAXIMUM_ENCODED_PLUGIN_RESULT_BYTES, PluginAction,
    PluginCommandFailure, PluginCommandLog, PluginFailure, PluginInvocationContext,
    PluginLinkCatalogGuard, PluginLogCursor, PluginOutcome, PluginPaneInfo, PluginRequest,
    PluginResult, PluginWorker, PluginWorktreeContext, plugin_identifier, plugin_job_identifier,
};
mod window_title;
pub use window_title::{
    WindowTitle, WindowTitleAction, WindowTitleContext, WindowTitleFailure, WindowTitleOutcome,
    WindowTitleReason, WindowTitleRequest, WindowTitleResult, WindowTitleSnapshot,
};
pub(crate) mod notification;
use notification::{NotificationRequest, NotificationResult};
pub(crate) mod configuration;
use configuration::{ConfigurationRequest, ConfigurationResult, MAXIMUM_CONFIGURATION_BYTES};
pub(crate) mod settings;
use settings::{MAXIMUM_SETTINGS_REQUEST_BYTES, SettingsRequest, SettingsResult};
pub(crate) mod agent_manifest_update;
pub(crate) mod agent_manifests;
use agent_manifests::{
    AgentManifestsRequest, AgentManifestsResult, MAXIMUM_ENCODED_AGENT_MANIFESTS_BYTES,
};
mod panel_agent;
pub use panel_agent::{
    AgentCompletion, AgentConfirmationChoice, AgentConfirmationKind, AgentConfirmationPress,
    AgentConfirmationView, AgentConfirmationWait, AgentConversation, AgentConversationAbsence,
    AgentConversationEarlier, AgentConversationEnd, AgentConversationName, AgentConversationPlace,
    AgentConversationPresence, AgentConversationProvider, AgentDetectionEvaluation,
    AgentDetectionEvidence, AgentDetectionManifest, AgentDetectionRule, AgentDetectionSample,
    AgentInterface, AgentInterfaceAbsence, AgentInterfaceAtWork, AgentInterfaceChoice,
    AgentInterfaceDecision, AgentInterfaceDialog, AgentInterfaceDraft, AgentInterfaceEnding,
    AgentInterfaceField, AgentInterfaceFormField, AgentInterfaceIntent, AgentInterfaceMeaning,
    AgentInterfaceMode, AgentInterfaceModel, AgentInterfaceModels, AgentInterfaceOption,
    AgentInterfacePage, AgentInterfacePageAction, AgentInterfacePageAsk, AgentInterfaceQueued,
    AgentInterfaceReply, AgentInterfaceResult, AgentInterfaceRetry, AgentInterfaceRow,
    AgentInterfaceRowKind, AgentInterfaceRowName, AgentInterfaceShell, AgentInterfaceShellState,
    AgentInterfaceSideQuestion, AgentInterfaceSideState, AgentInterfaceSize, AgentInterfaceStart,
    AgentInterfaceStatus, AgentInterfaceStop, AgentInterfaceSubagent, AgentInterfaceSurface,
    AgentInterfaceTab, AgentInterfaceWindow, AgentLastAnswer, AgentLastAnswerAbsence,
    AgentManifestSource, AgentManifestWarning, AgentManifestWarningKind, AgentScreenColor,
    AgentScreenExplanation, AgentScreenRow, AgentScreenStretch, AgentStartState, AgentStartStop,
    MAXIMUM_AGENT_ANSWER_BYTES, MAXIMUM_AGENT_COMMAND_NAME_BYTES, MAXIMUM_AGENT_CONFIRMATION_ROWS,
    MAXIMUM_AGENT_CONFIRMATION_TEXT_BYTES, MAXIMUM_AGENT_CONVERSATION_EARLIER,
    MAXIMUM_AGENT_CONVERSATION_ID_BYTES, MAXIMUM_AGENT_CONVERSATION_PATH_BYTES,
    MAXIMUM_AGENT_INTERFACE_ANSWER_BYTES, MAXIMUM_AGENT_INTERFACE_DECISIONS,
    MAXIMUM_AGENT_INTERFACE_EFFORTS, MAXIMUM_AGENT_INTERFACE_FIELD_BYTES,
    MAXIMUM_AGENT_INTERFACE_FORM_FIELDS, MAXIMUM_AGENT_INTERFACE_MODELS,
    MAXIMUM_AGENT_INTERFACE_OPTIONS, MAXIMUM_AGENT_INTERFACE_PAGE_ACTIONS,
    MAXIMUM_AGENT_INTERFACE_PAGE_ROWS, MAXIMUM_AGENT_INTERFACE_QUEUED,
    MAXIMUM_AGENT_INTERFACE_SHELLS, MAXIMUM_AGENT_INTERFACE_SUBJECT_ROWS,
    MAXIMUM_AGENT_INTERFACE_TEXT_BYTES, MAXIMUM_AGENT_INTERFACE_TEXTS, MAXIMUM_AGENT_SCREEN_ROWS,
    MAXIMUM_AGENT_SCREEN_STRETCHES, MAXIMUM_AGENT_SCREEN_TEXT_BYTES, MAXIMUM_AGENT_START_ROW_BYTES,
    MAXIMUM_AGENT_START_ROWS, MAXIMUM_AGENT_STATUS_LINE_ROWS, MAXIMUM_AGENT_WRITTEN_ANSWER_BYTES,
    MAXIMUM_ENCODED_PANEL_AGENT_REQUEST_BYTES, MAXIMUM_ENCODED_PANEL_AGENT_RESULT_BYTES,
    MAXIMUM_PANEL_AGENT_READ_ROWS, MAXIMUM_PRESENTATION_TITLE_BYTES,
    MAXIMUM_PRESENTATION_TITLE_ROWS, MAXIMUM_TERMINAL_AGENT_CHANGES,
    MAXIMUM_TERMINAL_AGENT_STATE_ROWS, MAXIMUM_TERMINAL_TITLE_BYTES, MAXIMUM_TERMINAL_TITLE_ROWS,
    PanelAgentAction, PanelAgentDisposition, PanelAgentFailure, PanelAgentOutcome,
    PanelAgentReport, PanelAgentRequest, PanelAgentResult, PanelAgentRow, PanelAgentState,
    PanelAgentView, PresentationAgentRow, PresentationConfirmationRow, PresentationDirectoryRow,
    PresentationQuotaResumeRow, PresentationTitle, PresentationTitleRow, QuotaResumeChoice,
    QuotaResumeState, QuotaResumeView, TerminalAgentChange, TerminalAgentExplanation,
    TerminalAgentObservation, TerminalAgentStateRow, TerminalAgentStateSnapshot,
    TerminalTitleObservation, TerminalTitleRow, agent_command_line, agent_command_name,
    agent_written_answer, project_terminal_title, strip_terminal_title,
};
mod panel_metadata;
pub use panel_metadata::{
    MAXIMUM_ENCODED_PANEL_METADATA_RESULT_BYTES, MAXIMUM_PANEL_METADATA_READ_ROWS,
    MAXIMUM_PANEL_METADATA_SOURCES, MetadataState, PanelMetadataAction, PanelMetadataEffective,
    PanelMetadataFailure, PanelMetadataField, PanelMetadataOutcome, PanelMetadataPatch,
    PanelMetadataPresentation, PanelMetadataRequest, PanelMetadataResult, PanelMetadataRow,
    PresentationMetadataRow,
};
mod client_navigation;
mod client_presentation;
mod client_viewport;
pub use client_navigation::{
    ClientContextSelection, ClientNavigationSnapshot, MAXIMUM_CLIENT_SELECTION_CONTEXTS,
    MAXIMUM_ENCODED_CLIENT_NAVIGATION_BYTES,
};
pub use client_presentation::{
    ClientPresentationSelection, ClientPresentationSnapshot,
    MAXIMUM_ENCODED_CLIENT_PRESENTATION_BYTES,
};
pub use client_viewport::{
    ClientPanelViewport, ClientScrollMetrics, ClientViewportMode, ClientViewportObservation,
    ClientViewportPending, ClientViewportSnapshot, ClientViewportSource, ClientViewportUnavailable,
    MAXIMUM_CLIENT_VIEWPORT_PANELS, MAXIMUM_ENCODED_CLIENT_VIEWPORT_BYTES,
};
mod area;
mod client_attention;
mod content;
pub use area::{
    WorkbenchAreaReference, WorkbenchAreaRelocateDestination, WorkbenchTabRelocateDestination,
};
pub use client_attention::{
    ClientAgentAttentionEntry, ClientAgentAttentionSnapshot, ClientAgentAttentionVersion,
    ClientTerminalAgentAttentionEntry, ClientTerminalAgentAttentionSnapshot,
    ClientTerminalAgentAttentionVersion, MAXIMUM_CLIENT_ATTENTION_SESSIONS,
    MAXIMUM_ENCODED_CLIENT_ATTENTION_BYTES,
};
pub use content::{WorkbenchContentMoveDestination, WorkbenchFileOpenDestination};
mod pages;
pub use pages::{
    DesktopPresence, MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES,
    MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES, MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES,
    MAXIMUM_ENCODED_PAGES_RESULT_BYTES, MAXIMUM_PAGE_CONSOLE_ENTRIES,
    MAXIMUM_PAGE_CONSOLE_TEXT_BYTES, MAXIMUM_PAGE_DIALOG_MESSAGE_BYTES,
    MAXIMUM_PAGE_HOST_OPERATIONS, MAXIMUM_PAGE_HOST_RELOADS, MAXIMUM_PAGE_HOST_UNLOADS,
    MAXIMUM_PAGE_INPUT_TEXT_BYTES, MAXIMUM_PAGE_OPERATOR_NAME_BYTES, MAXIMUM_PAGE_RAISED,
    MAXIMUM_PAGE_READ_BYTES, MAXIMUM_PAGE_SCREENSHOT_BYTES, MAXIMUM_PAGE_SELECT_VALUES,
    MAXIMUM_PAGE_TIMEOUT_MS, MAXIMUM_PEEK_PAGES, MAXIMUM_REGISTERED_PAGES, PageCaller,
    PageConsoleEntry, PageConsoleLevel, PageDebugEndpoint, PageDebugToken, PageDialogAnswer,
    PageDialogKind, PageElement, PageElementCause, PageFailure, PageHostAction, PageHostDeparture,
    PageHostFailure, PageHostInbox, PageHostOperation, PageHostOutcome, PageHostReload,
    PageHostRequest, PageHostResult, PageHostUnload, PageImageType, PageInput, PageInputText,
    PageKey, PageLoadId, PageNavigation, PageOperation, PageOperationFailure, PageOperationOutcome,
    PageOperationRequest, PageOperationResult, PageOperator, PageOperatorName, PageRaised,
    PageReadSource, PageReadText, PageRegistry, PageScrollDirection, PageState, PageWaitCondition,
    PagesFailure, PagesOutcome, PagesRequest, PagesResult, PeekPage, RegisteredPage,
};
mod web_content;
pub use web_content::{
    MAXIMUM_ENCODED_WEB_PAGE_REQUEST_BYTES, WebContentPlacement, WebContentPlacementFallback,
    WebContentProfileChoice, WorkbenchWebOpenDestination,
};
mod client_layout;
mod client_layout_adjustment;
pub use client_layout::{
    ClientAreaBeyond, ClientAreasBeyond, ClientCellRect, ClientPanelArea, ClientPanelDirection,
    ClientPanelLayout, ClientPanelNeighbors, ClientSplitArea, ClientSplitRatio,
    MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES,
};
pub use client_layout_adjustment::{
    ClientLayoutAdjustment, ClientLayoutChange, ClientResizeAmount, ClientSplitChange,
    ClientSplitIdentity, ClientSplitPath,
};
mod unsaved_contents;
pub use unsaved_contents::{MAXIMUM_UNSAVED_CONTENTS, UnsavedContents};
mod shown_tabs;
pub use shown_tabs::{MAXIMUM_SHOWN_TABS, ShownTabs};
mod client_workspace_view;
pub use client_workspace_view::{
    ClientAreaView, ClientAreaVisibility, ClientFileBarPane, ClientFileBarView, ClientFloatingMode,
    ClientFloatingView, ClientPeekView, ClientShownTerminal, ClientWindowBounds, ClientWindowSize,
    ClientWindowUnit, ClientWorkspaceFocus, ClientWorkspaceView, MAXIMUM_CLIENT_SHOWN_TERMINALS,
};
mod client_view;
pub use client_view::{
    ClientKind, ClientOverlayMember, ClientViewAction, ClientViewAvailability,
    ClientViewCompletion, ClientViewCompletionOutcome, ClientViewControl, ClientViewControlReason,
    ClientViewControlStatus, ClientViewIntent, ClientViewObservation, ClientViewOperation,
    ClientViewOutcome, ClientViewPhase, ClientViewRecord, ClientViewSelection, ClientViewSequence,
    ClientViewUnavailable, MAXIMUM_CLIENT_VIEWS, MAXIMUM_ENCODED_CLIENT_VIEW_RESULT_BYTES,
    WorkbenchClientViewRequest, WorkbenchClientViewResult,
};
mod workspace_group_close;
pub use workspace_group_close::{
    MAXIMUM_ENCODED_WORKSPACE_GROUP_CLOSE_RESULT_BYTES, MAXIMUM_WORKSPACE_GROUP_CLOSE_ATTEMPTS,
    MAXIMUM_WORKSPACE_GROUP_CLOSE_MEMBERS, WorkbenchWorkspaceGroupCloseRequest,
    WorkbenchWorkspaceGroupCloseResult, WorkspaceGroupCloseAction, WorkspaceGroupCloseChild,
    WorkspaceGroupCloseFailure, WorkspaceGroupCloseMember, WorkspaceGroupCloseObservation,
    WorkspaceGroupCloseOutcome, WorkspaceGroupCloseStatus, WorkspaceGroupCloseUnavailable,
};
mod tab_duplicate;
pub use tab_duplicate::{
    MAXIMUM_ENCODED_TAB_DUPLICATE_RESULT_BYTES, MAXIMUM_TAB_DUPLICATE_MEMBERS, TabDuplicateAction,
    TabDuplicateCopy, TabDuplicateFailure, TabDuplicateMember, TabDuplicateOutcome,
    TabDuplicateRejection, TabDuplicateStatus, TabDuplicateUnavailable,
    WorkbenchTabDuplicateRequest, WorkbenchTabDuplicateResult,
};
mod session_stop;
pub use session_stop::{
    SessionStopOutcome, SessionStopRejection, WorkbenchSessionStopRequest,
    WorkbenchSessionStopResult,
};
mod machine_release;
pub use machine_release::{
    MachineReleaseOutcome, WorkbenchMachineReleaseRequest, WorkbenchMachineReleaseResult,
};
mod update_check;
pub use update_check::{
    UpdateCheckAction, UpdateCheckFinish, UpdateCheckOutcome, UpdateCheckRejection,
    WorkbenchUpdateCheckRequest, WorkbenchUpdateCheckResult,
};
mod tab_set_close;
pub use tab_set_close::{
    MAXIMUM_ENCODED_TAB_SET_CLOSE_RESULT_BYTES, MAXIMUM_TAB_SET_CLOSE_MEMBERS, TabSetCloseAction,
    TabSetCloseChild, TabSetCloseCondition, TabSetCloseFailure, TabSetCloseMember,
    TabSetCloseObservation, TabSetCloseOutcome, TabSetCloseRejection, TabSetCloseStatus,
    TabSetCloseUnavailable, WorkbenchTabSetCloseRequest, WorkbenchTabSetCloseResult,
};
mod json_fields;
mod worktree_query;
pub use worktree_query::{
    MAXIMUM_ENCODED_WORKTREE_QUERY_RESULT_BYTES, WorkbenchWorktreeQuery,
    WorkbenchWorktreeQueryOutcome, WorkbenchWorktreeQueryResult, WorktreeQueryEntry,
    WorktreeQueryFailure, WorktreeQuerySource, WorktreeWorkspaceAssociation,
};
mod agent_integration;
pub use agent_integration::{
    AgentIntegrationAction, AgentIntegrationFailure, AgentIntegrationJob, AgentIntegrationOutcome,
    AgentIntegrationRequest, AgentIntegrationResult,
    MAXIMUM_ENCODED_AGENT_INTEGRATION_REQUEST_BYTES,
    MAXIMUM_ENCODED_AGENT_INTEGRATION_RESULT_BYTES,
};
mod agent_lookup;
pub use agent_lookup::{
    AgentCommandKind, AgentCommandList, AgentConversationList, AgentEffort, AgentLookup,
    AgentLookupCommand, AgentLookupConversation, AgentLookupExchange, AgentLookupFailure,
    AgentLookupKind, AgentLookupModel, AgentLookupOutcome, AgentLookupRequest, AgentLookupResult,
    AgentStartOptions, MAXIMUM_AGENT_COMMAND_DESCRIPTION_BYTES, MAXIMUM_AGENT_COMMAND_HINT_BYTES,
    MAXIMUM_AGENT_LAST_ANSWER_BYTES, MAXIMUM_AGENT_LAST_MESSAGE_BYTES,
    MAXIMUM_AGENT_LOOKUP_COMMANDS, MAXIMUM_AGENT_LOOKUP_CONVERSATIONS, MAXIMUM_AGENT_LOOKUP_MODELS,
    MAXIMUM_AGENT_MODEL_LABEL_BYTES, MAXIMUM_ENCODED_AGENT_LOOKUP_RESULT_BYTES,
};
mod agent_catalog;
pub use agent_catalog::{
    AgentCatalogAction, AgentCatalogEntry, AgentCatalogEntryState, AgentCatalogFailure,
    AgentCatalogLookup, AgentCatalogLookupStatus, AgentCatalogOutcome, AgentCatalogRequest,
    AgentCatalogResult, MAXIMUM_AGENT_CATALOG_ROWS, MAXIMUM_ENCODED_AGENT_CATALOG_BYTES,
    MAXIMUM_RECENT_AGENTS, NEGOTIATED_AGENT_PROVIDER_IDS, WorkbenchAgentCatalog,
};
mod navigation_icons;
pub use navigation_icons::{
    MAXIMUM_ENCODED_NAVIGATION_ICONS_REQUEST_BYTES, MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES,
    MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES, MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES,
    MAXIMUM_NAVIGATION_ICON_LETTERS_BYTES, MAXIMUM_NAVIGATION_ICON_SHAPE_BYTES,
    MAXIMUM_NAVIGATION_ICON_SYMBOL_BYTES, NavigationIconChoice, NavigationIconPicture,
    NavigationIconTarget, NavigationIconsAction, NavigationIconsFailure, NavigationIconsOutcome,
    NavigationIconsRequest, NavigationIconsResult, ProjectNavigationIcon, WorkbenchNavigationIcons,
    WorkspaceNavigationIcon,
};
mod terminal_runtime;
pub use terminal_runtime::{
    MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES, TERMINAL_RUNTIME_MACHINES_MAX,
    TERMINAL_RUNTIME_STOPS_MAX, TerminalRuntimeFailure, TerminalRuntimeHolder,
    TerminalRuntimeMachine, TerminalRuntimeMachineState, TerminalRuntimeOutcome,
    TerminalRuntimeRequest, TerminalRuntimeResult, TerminalRuntimeState, TerminalRuntimeStop,
    TerminalRuntimeStopReason, WorkbenchTerminalRuntime,
};
mod processes;
pub use processes::{
    ListedPortHolder, ListedProcess, ListedService, MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES,
    MAXIMUM_LISTED_PORT_HOLDERS, MAXIMUM_LISTED_PROCESSES, MAXIMUM_LISTED_SERVICES,
    MAXIMUM_LISTENING_ADDRESSES, MAXIMUM_PORT_FORWARDS, MAXIMUM_PROCESS_COMMAND_BYTES,
    MAXIMUM_PROCESS_PORTS, MAXIMUM_PROCESS_PROGRAM_BYTES, MAXIMUM_PROCESSES_MACHINES, PortForward,
    PortHolderKind, ProcessReference, ProcessesAction, ProcessesFailure, ProcessesMachine,
    ProcessesMachineState, ProcessesOutcome, ProcessesReport, ProcessesRequest, ProcessesResult,
    ServiceStarter, TerminalProcesses,
};
mod usage;
pub use usage::{
    MAXIMUM_ENCODED_USAGE_REQUEST_BYTES, MAXIMUM_ENCODED_USAGE_RESULT_BYTES, UsageAction,
    UsageFailure, UsageOutcome, UsageRequest, UsageResult,
};
mod workspace_idle;
pub use workspace_idle::{
    MAXIMUM_ENCODED_WORKSPACE_IDLE_RESULT_BYTES, WorkspaceIdleFailure, WorkspaceIdleMember,
    WorkspaceIdleOutcome, WorkspaceIdleReason, WorkspaceIdleRequest, WorkspaceIdleResult,
};
mod current_directory;
pub use current_directory::{
    CurrentDirectoryFailure, CurrentDirectoryOutcome, CurrentDirectoryPanel,
    CurrentDirectoryRequest, CurrentDirectoryResult, MAXIMUM_CURRENT_DIRECTORY_BYTES,
};
mod workspace_git;
mod workspace_metadata;
pub use workspace_git::{
    GitChanges, GitDivergence, MAXIMUM_WORKSPACE_GIT_BYTES, MAXIMUM_WORKSPACE_REPOSITORIES,
    WorkspaceGitFailure, WorkspaceGitOutcome, WorkspaceGitRequest, WorkspaceGitResult,
    WorkspaceRepository,
};

mod worktree_operation;
use std::fmt;
pub use workspace_metadata::{
    MAXIMUM_ENCODED_WORKSPACE_METADATA_RESULT_BYTES, MAXIMUM_METADATA_PATCH_KEYS,
    MAXIMUM_METADATA_TOKEN_KEYS, MAXIMUM_METADATA_TTL_MILLISECONDS,
    MAXIMUM_WORKSPACE_METADATA_READ_ROWS, MetadataReportDisposition, MetadataSource,
    MetadataTokenKey, MetadataTokenPatch, MetadataTokenValue, MetadataTokens,
    WorkspaceMetadataAction, WorkspaceMetadataFailure, WorkspaceMetadataOutcome,
    WorkspaceMetadataRequest, WorkspaceMetadataResult, WorkspaceMetadataRow,
};
pub use worktree_operation::{
    MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES, MAXIMUM_WORKTREE_FILE_IN_USE_PATH_BYTES,
    MAXIMUM_WORKTREE_FILE_IN_USE_PROGRAM_BYTES, MAXIMUM_WORKTREE_OPERATION_ATTEMPTS,
    MAXIMUM_WORKTREE_SET_MEMBERS, WorkbenchWorktreeAction, WorkbenchWorktreeOutcome,
    WorkbenchWorktreeRequest, WorkbenchWorktreeResult, WorktreeAdmissionFailure,
    WorktreeBranchDeletion, WorktreeBranchOutcome, WorktreeCheckoutFacts, WorktreeCommit,
    WorktreeFileCount, WorktreeGitEffect, WorktreeGitError, WorktreeGitStage, WorktreeIntent,
    WorktreeMemberRemoval, WorktreeOperationFailure, WorktreeOperationPhase,
    WorktreeOperationStatus, WorktreeProgress, WorktreeReference, WorktreeRemoval,
    WorktreeSelector, WorktreeSetRemoval, WorktreeSetRepository, WorktreeShellRestoration,
    WorktreeSource, WorktreeWorkspaceDisposition,
};
mod repositories;
pub use repositories::{
    MAXIMUM_ENCODED_REPOSITORIES_RESULT_BYTES, MAXIMUM_SURVEYED_REPOSITORIES, RepositoriesFailure,
    RepositoriesOutcome, RepositoriesRequest, RepositoriesResult, RepositoriesScope,
    SurveyedBranch, SurveyedCheckout, SurveyedRepository,
};
mod worktree_removal_facts;
pub use worktree_removal_facts::{
    MAXIMUM_ENCODED_WORKTREE_REMOVAL_FACTS_RESULT_BYTES, WorktreeRemovalBranch,
    WorktreeRemovalFactsFailure, WorktreeRemovalFactsOutcome, WorktreeRemovalFactsRequest,
    WorktreeRemovalFactsResult, WorktreeUncommittedFiles,
};

mod publication;
pub use publication::{
    MAXIMUM_RESULT_PUBLICATIONS, PublicationReadIntent, WorkbenchPublicationOutcome,
    WorkbenchPublicationResult,
};
mod launch_profile;
mod tab_close;
mod workspace_close;
mod worktree_list;
pub use launch_profile::{
    LaunchProfileCatalogOutcome, LaunchProfileCatalogRevision, LaunchProfileEntry, LaunchProfileId,
    LaunchProfileName, LaunchProfileSelector, MAXIMUM_ENCODED_LAUNCH_PROFILE_CATALOG_RESULT_BYTES,
    MAXIMUM_LAUNCH_PROFILE_CANDIDATES, MAXIMUM_LAUNCH_PROFILE_CATALOG_BYTES,
    MAXIMUM_LAUNCH_PROFILE_ENTRIES, WorkbenchLaunchProfileCatalogRead,
    WorkbenchLaunchProfileCatalogResult,
};
pub use tab_close::{
    WorkbenchTabCloseAttemptGeneration, WorkbenchTabCloseBlockedReason, WorkbenchTabClosePhase,
    WorkbenchTabClosePublicationReason, WorkbenchTabCloseRead, WorkbenchTabCloseReadOutcome,
    WorkbenchTabCloseReadResult, WorkbenchTabCloseResume, WorkbenchTabCloseResumeOutcome,
    WorkbenchTabCloseResumeRejectionReason, WorkbenchTabCloseResumeResult, WorkbenchTabCloseStatus,
    WorkbenchTabCloseUnavailableReason, WorkbenchTabCloseUnknownPhase,
    WorkbenchTabCloseUnknownReason,
};
pub use workspace_close::{
    MAXIMUM_ENCODED_WORKSPACE_CLOSE_READ_RESULT_BYTES, WorkbenchWorkspaceCloseCounts,
    WorkbenchWorkspaceCloseMember, WorkbenchWorkspaceCloseMemberStatus,
    WorkbenchWorkspaceCloseRead, WorkbenchWorkspaceCloseReadOutcome,
    WorkbenchWorkspaceCloseReadResult, WorkbenchWorkspaceCloseResume,
    WorkbenchWorkspaceCloseResumeOutcome, WorkbenchWorkspaceCloseResumeResult,
};
pub use worktree_list::{
    MAXIMUM_ENCODED_WORKTREE_LIST_RESULT_BYTES, WorkbenchWorktreeListOutcome,
    WorkbenchWorktreeListRead, WorkbenchWorktreeListResult, WorktreeEntry, WorktreeEntryText,
    WorktreeListStage, WorktreeListTooLargeOrigin, WorktreeListUnavailableReason,
};

use serde::{Deserialize, Deserializer, Serialize, Serializer, de, de::Visitor};

use crate::{
    contract_error::ContractError,
    directory::WorkbenchDirectoryPath,
    identity::{
        ProtocolVersion, SessionId, TerminalPresentationId, WorkbenchContentId,
        WorkbenchDirectoryId, WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchPlacement,
        WorkbenchProjectId, WorkbenchRequestId, WorkbenchRevision, WorkbenchSplitId,
        WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkerId,
    },
    model::{
        FileContentEditor, Snapshot, SnapshotReadIntent, WorkbenchProtocolDocument,
        WorkbenchPublicationDocument,
    },
    validation::{
        MAXIMUM_ENCODED_INTENT_BYTES, MAXIMUM_ENCODED_PROJECTION_BYTES, MAXIMUM_LABEL_LENGTH,
        enforce_encoded_limit, validate_delta_structure, validate_snapshot,
    },
};

/// Worst-case escaped cwd, argv, label and environment for native launch commands.
pub const MAXIMUM_ENCODED_LAUNCH_COMMAND_BYTES: usize = 384 * 1024;

pub const MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES: usize = MAXIMUM_ENCODED_PROJECTION_BYTES + 1024;
const MAXIMUM_BINARY64_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
const MAXIMUM_TERMINAL_GEOMETRY_DIMENSION: u16 = 4096;
const MAXIMUM_TERMINAL_GRID_CELLS: u32 = 262_144;
const MAXIMUM_TERMINAL_PIXEL_EXTENT: u32 = 65_535;

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct WorkbenchLabel(String);

/// Group names may be empty, matching an unnamed GUI group; other labels remain nonempty.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct WorkbenchTabGroupLabel(String);

impl WorkbenchTabGroupLabel {
    /// # Errors
    /// Rejects names longer than the shared Unicode scalar bound.
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if value.chars().count() > MAXIMUM_LABEL_LENGTH {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl<'de> Deserialize<'de> for WorkbenchTabGroupLabel {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

impl WorkbenchLabel {
    /// Parses a recognizable Workspace name without changing the supplied text.
    ///
    /// # Errors
    /// Rejects empty, whitespace-only, or overlong names.
    pub fn parse_workspace(value: &str) -> Result<Self, ContractError> {
        if value.trim().is_empty() {
            return Err(ContractError::InvalidDocument);
        }
        Self::parse(value)
    }

    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if value.trim().is_empty() || value.chars().count() > MAXIMUM_LABEL_LENGTH {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }

    /// The label a Client gives a new child terminal of a Panel whose terminals carry `taken`: the
    /// lowest number from 2 that none of them carries, so a child closed earlier never leaves two
    /// terminals with one label.
    #[must_use]
    pub fn next_child<'a>(taken: impl IntoIterator<Item = &'a str>) -> Self {
        let taken: std::collections::BTreeSet<usize> = taken
            .into_iter()
            .filter_map(|label| label.parse().ok())
            .collect();
        let number = (2..).find(|number| !taken.contains(number)).unwrap_or(2);
        Self(number.to_string())
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The owned backing capacity of its buffer, an accounting surface for retained-ledger
    /// budgets.
    #[must_use]
    pub fn owned_capacity(&self) -> usize {
        self.0.capacity()
    }
}

impl<'de> Deserialize<'de> for WorkbenchLabel {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

/// Maximum argument values one explicit terminal launch selection carries.
/// The wire `arguments` list is argv[1..] — the Host synthesizes argv[0]
/// from the executable; argv0 is never transmitted.
pub const MAXIMUM_LAUNCH_SELECTION_ARGUMENTS: usize = 128;
/// Maximum combined UTF-8 bytes of the executable path plus every argument
/// value in one explicit launch selection. The same budget also bounds worst-case
/// JSON string contents: controls cost six bytes, quotes/backslashes two, others one.
pub const MAXIMUM_LAUNCH_SELECTION_BYTES: usize = 30 * 1024;

/// An explicit terminal launch program: one absolute executable path and its
/// verbatim argument list. Construction and decode run the same closed
/// lexical contract — a non-empty absolute NUL-free executable, NUL-free
/// arguments, at most the argument count, and the aggregate byte bound —
/// so a malformed wire selection is `InvalidDocument` before any effect.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LaunchSelection {
    executable: String,
    arguments: Vec<String>,
}

impl LaunchSelection {
    pub fn new(executable: String, arguments: Vec<String>) -> Result<Self, ContractError> {
        if executable.is_empty()
            || !crate::directory::is_absolute_path(executable.as_bytes())
            || executable.as_bytes().contains(&0)
        {
            return Err(ContractError::InvalidDocument);
        }
        if arguments.len() > MAXIMUM_LAUNCH_SELECTION_ARGUMENTS {
            return Err(ContractError::InvalidDocument);
        }
        let mut bytes = executable.len();
        for argument in &arguments {
            if argument.as_bytes().contains(&0) {
                return Err(ContractError::InvalidDocument);
            }
            bytes = bytes
                .checked_add(argument.len())
                .ok_or(ContractError::InvalidDocument)?;
        }
        if bytes > MAXIMUM_LAUNCH_SELECTION_BYTES {
            return Err(ContractError::InvalidDocument);
        }
        let encoded = std::iter::once(executable.as_str())
            .chain(arguments.iter().map(String::as_str))
            .flat_map(str::bytes)
            .map(|b| match b {
                0..=31 => 6,
                b'"' | b'\\' => 2,
                _ => 1,
            })
            .sum::<usize>();
        if encoded > MAXIMUM_LAUNCH_SELECTION_BYTES {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self {
            executable,
            arguments,
        })
    }

    #[must_use]
    pub fn executable(&self) -> &str {
        &self.executable
    }

    #[must_use]
    pub fn arguments(&self) -> &[String] {
        &self.arguments
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LaunchSelectionRef<'a> {
    exec: &'a str,
    args: &'a [String],
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LaunchSelectionOwned {
    exec: String,
    args: Vec<String>,
}

impl Serialize for LaunchSelection {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        LaunchSelectionRef {
            exec: &self.executable,
            args: &self.arguments,
        }
        .serialize(serializer)
    }
}

impl<'de> Deserialize<'de> for LaunchSelection {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let wire = LaunchSelectionOwned::deserialize(deserializer)?;
        Self::new(wire.exec, wire.args).map_err(de::Error::custom)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorkbenchTerminalGeometry {
    columns: u16,
    rows: u16,
    cell_pixel_width: u16,
    cell_pixel_height: u16,
}

impl WorkbenchTerminalGeometry {
    pub fn new(
        columns: u16,
        rows: u16,
        cell_pixel_width: u16,
        cell_pixel_height: u16,
    ) -> Result<Self, ContractError> {
        let value = Self {
            columns,
            rows,
            cell_pixel_width,
            cell_pixel_height,
        };
        validate_terminal_geometry(value).map_err(|_error| ContractError::InvalidDocument)?;
        Ok(value)
    }

    #[must_use]
    pub const fn columns(self) -> u16 {
        self.columns
    }

    #[must_use]
    pub const fn rows(self) -> u16 {
        self.rows
    }

    #[must_use]
    pub const fn cell_pixel_width(self) -> u16 {
        self.cell_pixel_width
    }

    #[must_use]
    pub const fn cell_pixel_height(self) -> u16 {
        self.cell_pixel_height
    }
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WorkbenchTerminalGeometryWire {
    columns: Binary64SafeInteger,
    rows: Binary64SafeInteger,
    cell_pixel_width: Binary64SafeInteger,
    cell_pixel_height: Binary64SafeInteger,
}

impl<'de> Deserialize<'de> for WorkbenchTerminalGeometry {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let wire = WorkbenchTerminalGeometryWire::deserialize(deserializer)?;
        let dimension = |value: Binary64SafeInteger| {
            u16::try_from(value.0)
                .map_err(|_error| de::Error::custom("terminal geometry dimension exceeds u16"))
        };
        Self::new(
            dimension(wire.columns)?,
            dimension(wire.rows)?,
            dimension(wire.cell_pixel_width)?,
            dimension(wire.cell_pixel_height)?,
        )
        .map_err(de::Error::custom)
    }
}

impl Serialize for WorkbenchTerminalGeometry {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        validate_terminal_geometry(*self).map_err(serde::ser::Error::custom)?;
        WorkbenchTerminalGeometryWire {
            columns: Binary64SafeInteger(u64::from(self.columns)),
            rows: Binary64SafeInteger(u64::from(self.rows)),
            cell_pixel_width: Binary64SafeInteger(u64::from(self.cell_pixel_width)),
            cell_pixel_height: Binary64SafeInteger(u64::from(self.cell_pixel_height)),
        }
        .serialize(serializer)
    }
}

fn validate_terminal_geometry(value: WorkbenchTerminalGeometry) -> Result<(), &'static str> {
    if value.columns == 0
        || value.columns > MAXIMUM_TERMINAL_GEOMETRY_DIMENSION
        || value.rows == 0
        || value.rows > MAXIMUM_TERMINAL_GEOMETRY_DIMENSION
        || value.cell_pixel_width > MAXIMUM_TERMINAL_GEOMETRY_DIMENSION
        || value.cell_pixel_height > MAXIMUM_TERMINAL_GEOMETRY_DIMENSION
    {
        return Err("terminal geometry dimension is outside its protocol bounds");
    }
    if (value.cell_pixel_width == 0) != (value.cell_pixel_height == 0) {
        return Err("terminal geometry mixes known and unknown cell pixel dimensions");
    }
    let columns = u32::from(value.columns);
    let rows = u32::from(value.rows);
    if columns * rows > MAXIMUM_TERMINAL_GRID_CELLS {
        return Err("terminal geometry exceeds the maximum grid cell count");
    }
    if columns * u32::from(value.cell_pixel_width) > MAXIMUM_TERMINAL_PIXEL_EXTENT
        || rows * u32::from(value.cell_pixel_height) > MAXIMUM_TERMINAL_PIXEL_EXTENT
    {
        return Err("terminal geometry exceeds the maximum pixel extent");
    }
    Ok(())
}

#[derive(Clone, Copy)]
pub(super) struct Binary64SafeInteger(pub(super) u64);

impl Serialize for Binary64SafeInteger {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_u64(self.0)
    }
}

impl<'de> Deserialize<'de> for Binary64SafeInteger {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_any(Binary64SafeIntegerVisitor)
    }
}

struct Binary64SafeIntegerVisitor;

impl Visitor<'_> for Binary64SafeIntegerVisitor {
    type Value = Binary64SafeInteger;

    fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("a finite nonnegative binary64 safe integer")
    }

    fn visit_u64<E: de::Error>(self, value: u64) -> Result<Self::Value, E> {
        if value > MAXIMUM_BINARY64_SAFE_INTEGER {
            return Err(E::custom("number exceeds the binary64 safe-integer range"));
        }
        Ok(Binary64SafeInteger(value))
    }

    fn visit_i64<E: de::Error>(self, value: i64) -> Result<Self::Value, E> {
        let value = u64::try_from(value)
            .map_err(|_error| E::custom("number must be a nonnegative safe integer"))?;
        self.visit_u64(value)
    }

    fn visit_f64<E: de::Error>(self, value: f64) -> Result<Self::Value, E> {
        if !value.is_finite()
            || value.is_sign_negative()
            || value.trunc() != value
            || value > MAXIMUM_BINARY64_SAFE_INTEGER as f64
        {
            return Err(E::custom(
                "number must normalize to a nonnegative safe integer",
            ));
        }
        self.visit_u64(value as u64)
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum WorkbenchAction {
    /// `project_id`, a random Project identity, names the Project to create, and one the Session
    /// already has is answered unchanged. A Client sends it only to a Server whose `client-server`
    /// handshake answer lists `project-identity`.
    #[serde(rename = "project.create")]
    ProjectCreate {
        label: WorkbenchLabel,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        project_id: Option<WorkbenchProjectId>,
    },
    #[serde(rename = "project.rename")]
    ProjectRename {
        project_id: WorkbenchProjectId,
        label: WorkbenchLabel,
    },
    /// Remove organization only, retaining every Workspace and terminal resource.
    #[serde(rename = "project.dissolve")]
    ProjectDissolve { project_id: WorkbenchProjectId },
    /// Dissolve only when the Server proves the complete captured member scope
    /// never created a Host runtime and has no pending terminal reservation.
    #[serde(rename = "project.dissolve-if-idle")]
    ProjectDissolveIfIdle { project_id: WorkbenchProjectId },
    #[serde(rename = "workspace.create")]
    WorkspaceCreate {
        #[serde(deserialize_with = "Deserialize::deserialize")]
        project_id: Option<WorkbenchProjectId>,
        label: WorkbenchLabel,
    },
    /// Atomically register a directory Workspace and its first terminal. The
    /// required cwd belongs to the selected Worker and is probed before commit.
    #[serde(rename = "workspace.launch")]
    WorkspaceLaunch {
        placement: crate::WorkspacePlacement,
        label: WorkbenchLabel,
        /// The committed Workspace label follows its first terminal's directory; omission is fixed.
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        automatic_label: bool,
        geometry: WorkbenchTerminalGeometry,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        launch: Option<LaunchSelection>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        profile: Option<LaunchProfileSelector>,
        options: Box<crate::LaunchOptions>,
    },
    #[serde(rename = "workspace.rename")]
    WorkspaceRename {
        workspace_id: WorkbenchWorkspaceId,
        label: WorkbenchLabel,
    },
    /// Change only optional Project membership, preserving display order and resources.
    #[serde(rename = "workspace.set-project")]
    WorkspaceSetProject {
        workspace_id: WorkbenchWorkspaceId,
        #[serde(deserialize_with = "Deserialize::deserialize")]
        project_id: Option<WorkbenchProjectId>,
    },
    /// Create a Project and move exactly one existing Workspace in one commit.
    #[serde(rename = "workspace.create-project")]
    WorkspaceCreateProject {
        workspace_id: WorkbenchWorkspaceId,
        label: WorkbenchLabel,
    },
    #[serde(rename = "workspace.move")]
    WorkspaceMove {
        workspace_id: WorkbenchWorkspaceId,
        insert_index: crate::WorkbenchWorkspaceInsertIndex,
    },
    #[serde(rename = "workspace.move-block")]
    WorkspaceMoveBlock {
        workspace_ids: crate::WorkbenchWorkspaceList,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        before_workspace_id: Option<WorkbenchWorkspaceId>,
    },
    /// Close one Workspace semantically: every captured terminal leaf member
    /// runs the retained Close lifecycle, then one authoritative commit
    /// removes the Workspace and its TerminalContext together. The Project,
    /// global Directory registry and Git checkout remain unchanged. With
    /// `leave_confirmed`, a person in a window confirmed leaving those of its
    /// pages known to ask before they are left; sent with it only to a Server
    /// that lists `workbench-web-pages`.
    #[serde(rename = "workspace.close")]
    WorkspaceClose {
        workspace_id: WorkbenchWorkspaceId,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// Retain the ordinary Close fence only after authoritative no-runtime
    /// admission. A refusal never authorizes an unconditional resubmission.
    /// `leave_confirmed` is as for `workspace.close`.
    #[serde(rename = "workspace.close-if-idle")]
    WorkspaceCloseIfIdle {
        workspace_id: WorkbenchWorkspaceId,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// Replace a Workspace's Areas with those of a template. Every captured terminal leaf member
    /// runs the retained Close lifecycle as for `workspace.close`, then one authoritative commit
    /// removes every Area of Tabs of the Workspace with its Terminal Context and adds the
    /// template's, each Tab built as `tab.create-layout` builds one; the Workspace, its File Bar
    /// and everything outside its Areas stay. It is answered and read as a Workspace Close.
    /// `leave_confirmed` is as for `workspace.close`. Sent only to a Server that lists
    /// `workbench-areas`.
    #[serde(rename = "workspace.replace-layout")]
    WorkspaceReplaceLayout {
        workspace_id: WorkbenchWorkspaceId,
        layout: crate::WorkbenchWorkspaceLayoutTemplate,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    #[serde(rename = "workspace.primary-directory.accept")]
    WorkspacePrimaryDirectoryAccept {
        workspace_id: WorkbenchWorkspaceId,
        path: WorkbenchDirectoryPath,
    },
    /// Places the Workspace's later terminals on `machine`, whose folder the Server chooses there,
    /// and keeps each terminal running where it runs. Sent only where the Server lists
    /// `machine-placement`.
    #[serde(rename = "workspace.set-machine")]
    WorkspaceSetMachine {
        workspace_id: WorkbenchWorkspaceId,
        machine: crate::WorkbenchPlacement,
    },
    #[serde(rename = "tab.rename")]
    TabRename {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        label: WorkbenchLabel,
    },
    /// Atomic sidebar membership and display order; terminals and resource identities stay intact.
    #[serde(rename = "navigation.configure")]
    NavigationConfigure {
        operation: crate::NavigationConfiguration,
    },
    /// Atomic metadata/order configuration; terminal and presentation identities are preserved.
    #[serde(rename = "tabs.configure")]
    TabsConfigure {
        terminal_context_id: WorkbenchTerminalContextId,
        operation: crate::TabConfiguration,
    },
    /// Renames the Panel's terminal.
    #[serde(rename = "panel.rename")]
    PanelRename {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(default)]
        label: crate::PanelLabelUpdate,
    },
    #[serde(rename = "layout.set-split-ratio")]
    SplitRatioSet {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        split: ClientSplitIdentity,
        previous_ratio: crate::WorkbenchSplitRatio,
        ratio: crate::WorkbenchSplitRatio,
    },
    #[serde(rename = "tab.move")]
    TabMove {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        direction: WorkbenchTabMoveDirection,
    },
    #[serde(rename = "tab.move-index")]
    TabMoveIndex {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        insert_index: WorkbenchTabInsertIndex,
    },
    /// Close one Tab with every terminal in it. With `leave_confirmed`, a person in a window
    /// confirmed leaving those of its pages known to ask before they are left; sent with it only
    /// to a Server that lists `workbench-web-pages`.
    #[serde(rename = "tab.close")]
    TabClose {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// Close one Tab only after the authority's own evidence shows that none
    /// of its terminals runs anything beyond an idle shell; otherwise retain
    /// `confirmation_required`. A refusal never authorizes an unconditional
    /// resubmission under the same request identity. `leave_confirmed` is as
    /// for `tab.close`.
    #[serde(rename = "tab.close-if-idle")]
    TabCloseIfIdle {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// Create a Tab of an Area of Tabs from a template in one commit: its terminals unstarted, its
    /// files shown as the template names them, and its pages loading in the Default profile. A
    /// template holding a page is refused `url-invalid` for an address no page can load, and
    /// `agent-pages-disabled` as `content.web.open` is.
    #[serde(rename = "tab.create-layout")]
    TabCreateLayout {
        terminal_context_id: WorkbenchTerminalContextId,
        label: WorkbenchLabel,
        automatic_label: bool,
        layout: crate::WorkbenchLayoutTemplate,
    },
    #[serde(rename = "tab.create")]
    TabCreate {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        placement: Option<crate::TabCreationPlacement>,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        automatic_label: bool,
        terminal_context_id: WorkbenchTerminalContextId,
        label: WorkbenchLabel,
        geometry: WorkbenchTerminalGeometry,
        /// An explicit launch program; absent runs the resolved default
        /// shell. Serialized only when present — a default launch emits
        /// no key rather than a null placeholder. Mutually exclusive
        /// with `profile`; the pair is rejected at request decode.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        launch: Option<LaunchSelection>,
        /// A Launch Profile selector resolved Server-side into the same
        /// explicit launch selection; mutually exclusive with `launch`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        profile: Option<LaunchProfileSelector>,
        #[serde(default, skip_serializing_if = "crate::LaunchOptions::is_empty")]
        options: Box<crate::LaunchOptions>,
    },
    #[serde(rename = "panel.split")]
    PanelSplit {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        direction: WorkbenchPanelSplitDirection,
        label: WorkbenchLabel,
        /// The visible Panel name a person chose at creation, stored as
        /// `panel.rename` stores it; absent leaves the Panel automatically
        /// named. Serialized only when present.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        custom_label: Option<crate::PanelCustomLabel>,
        geometry: WorkbenchTerminalGeometry,
        /// An explicit launch program; absent runs the resolved default
        /// shell. Serialized only when present — a default launch emits
        /// no key rather than a null placeholder. Mutually exclusive
        /// with `profile`; the pair is rejected at request decode.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        launch: Option<LaunchSelection>,
        /// A Launch Profile selector resolved Server-side into the same
        /// explicit launch selection; mutually exclusive with `launch`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        profile: Option<LaunchProfileSelector>,
        #[serde(default, skip_serializing_if = "crate::LaunchOptions::is_empty")]
        options: Box<crate::LaunchOptions>,
    },
    #[serde(rename = "panel.create-terminal")]
    PanelCreateTerminal {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        target: WorkbenchPanelTerminalTarget,
        geometry: WorkbenchTerminalGeometry,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        launch: Option<LaunchSelection>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        profile: Option<LaunchProfileSelector>,
        #[serde(default, skip_serializing_if = "crate::LaunchOptions::is_empty")]
        options: Box<crate::LaunchOptions>,
    },
    /// Start the terminal of a Presentation a restore held because its saved directory was
    /// unavailable. Decided against the current hold rather than a revision fence; nothing is
    /// journaled, so a repeat after success finds no hold.
    #[serde(rename = "panel.restore-terminal")]
    PanelRestoreTerminal {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        directory: WorkbenchRestoreDirectory,
    },
    /// Replace a draft's Agent, choices, folder and machine together. Decided against the current
    /// draft rather than a revision fence, so the last update wins.
    #[serde(rename = "panel.update-agent-draft")]
    PanelUpdateAgentDraft {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        draft: crate::AgentDraft,
    },
    /// Make `draft` the draft, then start it in place: the same Presentation binds a new terminal
    /// of `geometry` that starts the Agent, which takes `agent_message` once it is ready. Decided
    /// against the current draft rather than a revision fence.
    #[serde(rename = "panel.start-agent-draft")]
    PanelStartAgentDraft {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        draft: crate::AgentDraft,
        geometry: WorkbenchTerminalGeometry,
        #[serde(deserialize_with = "Deserialize::deserialize")]
        agent_message: Option<crate::AgentMessage>,
    },
    /// Close one Panel with every terminal in it. With `presentation_id`, close only that child
    /// Presentation of the Panel; the Panel, its primary and its other children stay. With
    /// `leave_confirmed`, a person in a window confirmed leaving its page when it is known to ask
    /// before it is left; sent with it only to a Server that lists `workbench-web-pages`.
    #[serde(rename = "panel.close")]
    PanelClose {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        presentation_id: Option<TerminalPresentationId>,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// Close one Panel, and with a Tab's last Panel its Tab, only after the
    /// authority's own evidence shows that none of its terminals runs anything
    /// beyond an idle shell; otherwise retain `confirmation_required`. With
    /// `presentation_id`, the same applies to that one child Presentation.
    /// `leave_confirmed` is as for `panel.close`.
    #[serde(rename = "panel.close-if-idle")]
    PanelCloseIfIdle {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        presentation_id: Option<TerminalPresentationId>,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// Starts the Panel's main terminal again on `machine`, or with `presentation_id` that child
    /// terminal, and stops the one it replaces: a shell in the folder at the same place under that
    /// machine's home as the one the terminal was in, else in that home, shown in a fresh
    /// Presentation in its place. The Panel's other terminals keep running where they run. Sent
    /// only where the Server lists `machine-placement`.
    #[serde(rename = "panel.set-machine")]
    PanelSetMachine {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        presentation_id: Option<TerminalPresentationId>,
        machine: crate::WorkbenchPlacement,
        geometry: WorkbenchTerminalGeometry,
    },
    /// `panel.set-machine` only after the Server's own evidence shows that the terminal runs
    /// nothing beyond an idle shell, or has ended; otherwise `confirmation_required`, and nothing
    /// changes.
    #[serde(rename = "panel.set-machine-if-idle")]
    PanelSetMachineIfIdle {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        presentation_id: Option<TerminalPresentationId>,
        machine: crate::WorkbenchPlacement,
        geometry: WorkbenchTerminalGeometry,
    },
    #[serde(rename = "panel.move")]
    PanelMove {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        target_panel_id: WorkbenchPanelId,
        direction: WorkbenchPanelSplitDirection,
    },
    /// Exchange complete leaf nodes without changing their existing Split/slot structure.
    #[serde(rename = "panel.swap")]
    PanelSwap {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        target_panel_id: WorkbenchPanelId,
    },
    /// Relocate one leaf Panel into an existing or new Tab/Workspace. The leaf
    /// is retained whole — Panel, Presentation, and terminal binding
    /// identities move unchanged.
    #[serde(rename = "panel.relocate")]
    PanelRelocate {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        destination: WorkbenchPanelRelocateDestination,
    },
    /// Move a Panel's content, named by its identity (a terminal content's is its primary
    /// Presentation's), to a new Panel beside another, a new Tab or the floating window. Its source
    /// Panel closes, then its emptied Tab, then its emptied Area. Sent only to a Server that lists
    /// `workbench-areas`.
    #[serde(rename = "content.move")]
    ContentMove {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        content_id: WorkbenchContentId,
        destination: WorkbenchContentMoveDestination,
    },
    /// Close a Panel's content: a terminal content with its child terminals, a file content,
    /// which the Server refuses while a window holds unsaved edits of it, or a web page, which it
    /// refuses as `page-unsaved` while the page asks before it is left, unless the person
    /// confirmed leaving it in the window that sends `leave_confirmed`. Its Panel closes, then its
    /// emptied Tab, then its emptied Area. Sent only to a Server that lists `workbench-areas`, and
    /// with `leave_confirmed` only to one that lists `workbench-web-pages`.
    #[serde(rename = "content.close")]
    ContentClose {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        content_id: WorkbenchContentId,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// `content.close` only after the authority's own evidence shows that the content's terminals
    /// run nothing beyond an idle shell; otherwise `confirmation_required`.
    #[serde(rename = "content.close-if-idle")]
    ContentCloseIfIdle {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        content_id: WorkbenchContentId,
    },
    /// Join the Tabs of an Area of Tabs, docked or floating, to the end of another Area of Tabs of
    /// its Workspace, in their order, keeping their groups, pinned Tabs joining the pinned ones;
    /// the source Area goes. The last docked Area of Tabs never joins the floating window. Sent
    /// only to a Server that lists `workbench-areas`.
    #[serde(rename = "area.merge")]
    AreaMerge {
        terminal_context_id: WorkbenchTerminalContextId,
        target_terminal_context_id: WorkbenchTerminalContextId,
    },
    /// Move one Tab of an Area of Tabs, by `tab_id`, or one of its Tab Groups whole, by
    /// `group_id`, to another Area of Tabs, a new docked Area or the floating window. A single Tab
    /// leaves its group; a group keeps its name and color; pinned Tabs join the target's pinned
    /// ones. An emptied source Area goes, unless it is its Workspace's last docked Area of Tabs.
    /// Sent only to a Server that lists `workbench-areas`.
    #[serde(rename = "tab.relocate")]
    TabRelocate {
        terminal_context_id: WorkbenchTerminalContextId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        tab_id: Option<WorkbenchTabId>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        group_id: Option<crate::WorkbenchTabGroupId>,
        destination: WorkbenchTabRelocateDestination,
    },
    /// Move an Area of a Workspace, an Area of Tabs or its File Bar: dock it beside another Area
    /// or along the layout's edge, float an Area of Tabs, or put the floating window back into the
    /// layout. The last docked Area of Tabs never floats. Sent only to a Server that lists
    /// `workbench-areas`.
    #[serde(rename = "area.relocate")]
    AreaRelocate {
        workspace_id: WorkbenchWorkspaceId,
        area: WorkbenchAreaReference,
        destination: WorkbenchAreaRelocateDestination,
    },
    /// Set the share of the first of the two Areas a split of a Workspace's layout divides, if it
    /// is still `previous_ratio`. Sent only to a Server that lists `workbench-areas`.
    #[serde(rename = "area.set-split-ratio")]
    AreaSplitRatioSet {
        workspace_id: WorkbenchWorkspaceId,
        split_id: crate::WorkbenchAreaSplitId,
        previous_ratio: crate::WorkbenchSplitRatio,
        ratio: crate::WorkbenchSplitRatio,
    },
    /// Open a file content of a Workspace as a new Tab of one of its Areas of Tabs, in a new Panel
    /// beside another, or in its floating window. A content of the Workspace on the same machine
    /// with equal `editor` text is the same view: the Server names its Tab instead of opening
    /// another. Sent only to a Server that lists `workbench-areas`.
    #[serde(rename = "content.file.open")]
    FileContentOpen {
        workspace_id: WorkbenchWorkspaceId,
        machine: WorkbenchPlacement,
        label: WorkbenchLabel,
        editor: FileContentEditor,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        path: Option<WorkbenchDirectoryPath>,
        destination: WorkbenchFileOpenDestination,
    },
    /// Change what a file content shows: its title, its file, or its editor text. Sent only to a
    /// Server that lists `workbench-areas`.
    #[serde(rename = "content.file.update")]
    FileContentUpdate {
        content_id: WorkbenchContentId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        label: Option<WorkbenchLabel>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        path: Option<WorkbenchDirectoryPath>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        editor: Option<FileContentEditor>,
    },
    /// Show the page of ports and processes of a Workspace on `view`: the one it has, wherever it
    /// sits, else a new Tab at the end of its floating window, which opens for it when there is
    /// none. Sent only to a Server that lists `workbench-processes`.
    #[serde(rename = "content.processes.open")]
    ProcessesContentOpen {
        workspace_id: WorkbenchWorkspaceId,
        view: crate::ProcessesView,
        /// Whether a floating window that opens is one a command asked for, which every window may
        /// show large from the start.
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        raised: bool,
    },
    /// Show another category of a page of ports and processes. Sent only to a Server that lists
    /// `workbench-processes`.
    #[serde(rename = "content.processes.update")]
    ProcessesContentUpdate {
        content_id: WorkbenchContentId,
        view: crate::ProcessesView,
    },
    /// Show the usage page of a Workspace: the one it has, wherever it sits, else a new one where
    /// `content.processes.open` opens its page. Sent only to a Server that lists
    /// `workbench-usage`.
    #[serde(rename = "content.usage.open")]
    UsageContentOpen {
        workspace_id: WorkbenchWorkspaceId,
        /// As in `content.processes.open`.
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        raised: bool,
    },
    /// Create one ephemeral per-Session Launch Profile catalog entry. The
    /// selection passes the same closed lexical contract as an explicit
    /// `launch`, so a stored profile is always launchable.
    #[serde(rename = "launch-profile.create")]
    LaunchProfileCreate {
        name: LaunchProfileName,
        launch: LaunchSelection,
    },
    /// Delete one catalog entry by selector: exact profile id first, then
    /// name cardinality (not-found/single/ambiguous).
    #[serde(rename = "launch-profile.delete")]
    LaunchProfileDelete { selector: LaunchProfileSelector },
    /// Open a web page in a Workspace: a new page at `url` or at the file `file_url` of `machine`,
    /// never both, or a blank one without either, or, with `adopt`, the page a Desktop window shows
    /// as its Peek, which enters the layout under its identity, on the machine it runs on and with
    /// the profile it uses, its Temporary instance included, whatever `machine` and `profile` name.
    /// A page of the Workspace already showing the address on the same machine and profile in the
    /// Area the new one would join is shown again instead, without loading. Sent only to a Server
    /// that lists `workbench-web-pages`, and with `file_url` to one that lists
    /// `workbench-local-pages`.
    #[serde(rename = "content.web.open")]
    WebContentOpen {
        workspace_id: WorkbenchWorkspaceId,
        machine: WorkbenchPlacement,
        profile: WebContentProfileChoice,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        url: Option<crate::WebContentUrl>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        file_url: Option<crate::WebContentFileUrl>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        opener: Option<crate::WebContentOpener>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        adopt: Option<WorkbenchContentId>,
        destination: WorkbenchWebOpenDestination,
    },
    /// Record the address or title a page shows now, its address as `url` or, for a file, as
    /// `file_url`, never both. Only the Session's page host sends it, which the Server may
    /// coalesce. Sent only to a Server that lists `workbench-web-pages`, and with `file_url` to one
    /// that lists `workbench-local-pages`.
    #[serde(rename = "content.web.update")]
    WebContentUpdate {
        content_id: WorkbenchContentId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        url: Option<crate::WebContentUrl>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        file_url: Option<crate::WebContentFileUrl>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        title: Option<crate::WebContentTitle>,
    },
    /// Move a page to another machine, where it loads its address again as a new instance; the
    /// Server refuses it as `page-unsaved` while the page asks before it is left, unless
    /// `leave_confirmed`. Sent only to a Server that lists `workbench-web-pages`.
    #[serde(rename = "content.web.set-machine")]
    WebContentSetMachine {
        content_id: WorkbenchContentId,
        machine: WorkbenchPlacement,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// Give a page another profile, with which it loads its address again as a new instance; the
    /// Server refuses it as `page-unsaved` while the page asks before it is left, unless
    /// `leave_confirmed`. Sent only to a Server that lists `workbench-web-pages`.
    #[serde(rename = "content.web.set-profile")]
    WebContentSetProfile {
        content_id: WorkbenchContentId,
        profile: WebContentProfileChoice,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
    /// Add a named profile to the Session's catalog. Sent only to a Server that lists
    /// `workbench-web-pages`.
    #[serde(rename = "browser-profile.create")]
    BrowserProfileCreate { name: crate::BrowserProfileName },
    /// Start deleting a named profile that no page uses, in any Workspace or Peek: it stays in the
    /// catalog as `deleting`, which no new page takes, until the page host has cleared its logins
    /// on every machine. Asking again while it is deleting asks the page host to clear them again.
    /// Sent only to a Server that lists `workbench-web-pages`.
    #[serde(rename = "browser-profile.delete")]
    BrowserProfileDelete {
        profile_id: crate::WorkbenchBrowserProfileId,
    },
    /// The page host cleared a deleting profile's logins on every machine, so it leaves the
    /// catalog. Only the Session's page host sends it. Sent only to a Server that lists
    /// `workbench-web-pages`.
    #[serde(rename = "browser-profile.delete-complete")]
    BrowserProfileDeleteComplete {
        profile_id: crate::WorkbenchBrowserProfileId,
    },
}

impl WorkbenchAction {
    /// Whether it puts a Panel or an Area beside another, so a `resource-limit` refusal means that
    /// place is split too many times. Opening a web page does not count, since the number of open
    /// pages refuses it with the same reason.
    pub const fn adds_split(&self) -> bool {
        match self {
            Self::PanelSplit { .. } | Self::PanelMove { .. } => true,
            Self::PanelRelocate { destination, .. } => {
                matches!(destination, WorkbenchPanelRelocateDestination::Tab { .. })
            }
            Self::ContentMove { destination, .. } => {
                matches!(destination, WorkbenchContentMoveDestination::Split { .. })
            }
            Self::FileContentOpen { destination, .. } => {
                matches!(destination, WorkbenchFileOpenDestination::Split { .. })
            }
            Self::TabRelocate { destination, .. } => {
                matches!(destination, WorkbenchTabRelocateDestination::NewArea { .. })
            }
            Self::AreaRelocate { destination, .. } => matches!(
                destination,
                WorkbenchAreaRelocateDestination::Edge { .. }
                    | WorkbenchAreaRelocateDestination::Layout {}
            ),
            _ => false,
        }
    }
}

/// Structural destination for a retained Panel. An omitted context uses the
/// source context; an omitted target Panel grafts at the destination Tab root.
/// New Workspaces have optional Project membership and global Directory references.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchPanelRelocateDestination {
    #[serde(rename = "tab")]
    Tab {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        terminal_context_id: Option<WorkbenchTerminalContextId>,
        tab_id: WorkbenchTabId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        target_panel_id: Option<WorkbenchPanelId>,
        direction: WorkbenchPanelSplitDirection,
    },
    /// A new Tab of the Terminal Context, at `index` or at its end.
    #[serde(rename = "new-tab")]
    NewTab {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        terminal_context_id: Option<WorkbenchTerminalContextId>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        label: Option<WorkbenchLabel>,
        /// The new Tab's place, a boundary among the Area's Tabs before the move that counts a
        /// source Tab the move closes; absent appends. Sent only to a Server that lists
        /// `workbench-areas`.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        index: Option<WorkbenchTabInsertIndex>,
    },
    NewWorkspace {
        #[serde(deserialize_with = "Deserialize::deserialize")]
        project_id: Option<WorkbenchProjectId>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        primary_directory_id: Option<WorkbenchDirectoryId>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        primary_directory_path: Option<WorkbenchDirectoryPath>,
        label: WorkbenchLabel,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        tab_label: Option<WorkbenchLabel>,
    },
    /// A new Tab at the end of the source Workspace's floating window, which opens for it when there
    /// is none. Sent only to a Server that lists `workbench-areas`.
    Float {},
}

/// Additional effects when relocation crosses a context or removes its source
/// Tab. The original terminal and Presentation identities are retained.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchPanelTransfer {
    pub target_terminal_context_id: WorkbenchTerminalContextId,
    pub closed_source_tab: bool,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub closed_source_workspace_id: Option<WorkbenchWorkspaceId>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub created_workspace_id: Option<WorkbenchWorkspaceId>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub created_directory_id: Option<WorkbenchDirectoryId>,
}

fn deserialize_present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

/// A zero-based insertion boundary in the original Tab order. The syntactic
/// bound admits the end of a maximum-size context; the authority checks its
/// current Tab count after exact context and target admission.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorkbenchTabInsertIndex(usize);

impl WorkbenchTabInsertIndex {
    pub fn new(value: usize) -> Result<Self, ContractError> {
        if value > crate::MAXIMUM_TABS_PER_CONTEXT {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value))
    }

    #[must_use]
    pub const fn value(self) -> usize {
        self.0
    }
}

impl Serialize for WorkbenchTabInsertIndex {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_u64(self.0 as u64)
    }
}

impl<'de> Deserialize<'de> for WorkbenchTabInsertIndex {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Binary64SafeInteger::deserialize(deserializer)?;
        let value = usize::try_from(value.0).map_err(de::Error::custom)?;
        Self::new(value).map_err(de::Error::custom)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WorkbenchTabMoveDirection {
    Previous,
    Next,
    First,
    Last,
}

/// A new child or an exact existing unbound member; never a new layout Panel.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchPanelTerminalTarget {
    Child {
        label: WorkbenchLabel,
        /// The name a person chose for the new child terminal, stored as `panel.rename` stores a
        /// Panel's; absent leaves it automatically named. Sent only to a Server that lists
        /// `child-terminal-label`.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        custom_label: Option<crate::PanelCustomLabel>,
        /// The first command in this new shell, when both peers support child-terminal actions.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        agent_start: Option<crate::AgentStartSelector>,
    },
    Unbound {
        presentation_id: TerminalPresentationId,
    },
}

/// Where a held restore starts its terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WorkbenchRestoreDirectory {
    /// The saved directory, rechecked first; the retained Agent conversation stays deliverable.
    Saved,
    /// The Worker home, replacing the saved directory and dropping the Agent conversation.
    Home,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WorkbenchPanelSplitDirection {
    Above,
    Below,
    Left,
    Right,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchCommand {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub expected_revision: WorkbenchRevision,
    pub action: WorkbenchAction,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum WorkbenchRequest {
    #[serde(rename = "workbench.close-operation.read")]
    CloseOperationRead(CloseOperationRead),
    #[serde(rename = "workbench.panel-graphics")]
    PaneGraphics(PaneGraphicsRequest),
    #[serde(rename = "workbench.events")]
    Events(SemanticEventsRequest),
    #[serde(rename = "workbench.configured-command")]
    ConfiguredCommand(ConfiguredCommandRequest),
    #[serde(rename = "agent.view")]
    AgentView(crate::AgentViewRequest),
    #[serde(rename = "workbench.agent-integration")]
    AgentIntegration(AgentIntegrationRequest),
    #[serde(rename = "workbench.plugin")]
    Plugin(PluginRequest),
    #[serde(rename = "workbench.configuration")]
    Configuration(ConfigurationRequest),
    #[serde(rename = "workbench.settings")]
    Settings(SettingsRequest),
    #[serde(rename = "workbench.notification")]
    Notification(NotificationRequest),
    #[serde(rename = "workbench.window-title")]
    WindowTitle(WindowTitleRequest),
    #[serde(rename = "workbench.agent-manifests")]
    AgentManifests(AgentManifestsRequest),
    #[serde(rename = "workbench.panel-agent")]
    PanelAgent(PanelAgentRequest),
    #[serde(rename = "workbench.panel-metadata")]
    PanelMetadata(PanelMetadataRequest),
    #[serde(rename = "workbench.workspace-metadata")]
    WorkspaceMetadata(WorkspaceMetadataRequest),
    #[serde(rename = "workbench.workspace-git")]
    WorkspaceGit(WorkspaceGitRequest),
    #[serde(rename = "workbench.worktree-removal-facts")]
    WorktreeRemovalFacts(WorktreeRemovalFactsRequest),
    #[serde(rename = "workbench.repositories")]
    Repositories(RepositoriesRequest),
    #[serde(rename = "workbench.current-directory")]
    CurrentDirectory(CurrentDirectoryRequest),
    #[serde(rename = "workbench.agent-catalog")]
    AgentCatalog(AgentCatalogRequest),
    #[serde(rename = "workbench.agent-lookup")]
    AgentLookup(AgentLookupRequest),
    #[serde(rename = "workbench.terminal-runtime")]
    TerminalRuntime(TerminalRuntimeRequest),
    #[serde(rename = "workbench.processes")]
    Processes(ProcessesRequest),
    #[serde(rename = "workbench.navigation-icons")]
    NavigationIcons(NavigationIconsRequest),
    #[serde(rename = "workbench.usage")]
    Usage(UsageRequest),
    #[serde(rename = "workbench.workspace-idle")]
    WorkspaceIdle(WorkspaceIdleRequest),
    #[serde(rename = "workbench.pages")]
    Pages(PagesRequest),
    #[serde(rename = "workbench.page-operation")]
    PageOperation(PageOperationRequest),
    #[serde(rename = "workbench.page-host")]
    PageHost(PageHostRequest),
    #[serde(rename = "workbench.client-view")]
    ClientView(WorkbenchClientViewRequest),
    #[serde(rename = "workbench.workspace-group-close")]
    WorkspaceGroupClose(WorkbenchWorkspaceGroupCloseRequest),
    #[serde(rename = "workbench.tab-set-close")]
    TabSetClose(WorkbenchTabSetCloseRequest),
    #[serde(rename = "workbench.tab-duplicate")]
    TabDuplicate(WorkbenchTabDuplicateRequest),
    #[serde(rename = "workbench.session-stop")]
    SessionStop(WorkbenchSessionStopRequest),
    #[serde(rename = "workbench.update-check")]
    UpdateCheck(WorkbenchUpdateCheckRequest),
    #[serde(rename = "workbench.machine-release")]
    MachineRelease(WorkbenchMachineReleaseRequest),
    #[serde(rename = "workbench.worktree.query")]
    WorktreeQuery(WorkbenchWorktreeQuery),
    #[serde(rename = "workbench.worktree.operation")]
    WorktreeOperation(WorkbenchWorktreeRequest),
    #[serde(rename = "workbench.snapshot.read")]
    SnapshotRead(SnapshotReadIntent),
    #[serde(rename = "workbench.command")]
    Command(WorkbenchCommand),
    #[serde(rename = "workbench.tab-close.read")]
    TabCloseRead(WorkbenchTabCloseRead),
    #[serde(rename = "workbench.tab-close.resume")]
    TabCloseResume(WorkbenchTabCloseResume),
    #[serde(rename = "workbench.publication.read")]
    PublicationRead(PublicationReadIntent),
    #[serde(rename = "workbench.worktree-list.read")]
    WorktreeListRead(WorkbenchWorktreeListRead),
    #[serde(rename = "workbench.launch-profile-catalog.read")]
    LaunchProfileCatalogRead(WorkbenchLaunchProfileCatalogRead),
    #[serde(rename = "workbench.workspace-close.read")]
    WorkspaceCloseRead(WorkbenchWorkspaceCloseRead),
    #[serde(rename = "workbench.workspace-close.resume")]
    WorkspaceCloseResume(WorkbenchWorkspaceCloseResume),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorkbenchRejectionReason {
    #[serde(rename = "session-mismatch")]
    SessionMismatch,
    RevisionMismatch,
    ProjectUnavailable,
    WorkspaceUnavailable,
    WorkspaceMoveIndexOutOfBounds,
    WorkspaceMoveTargetInBlock,
    InvalidNavigationConfiguration,
    WorkspaceGroupCloseRequired,
    WorkspaceDirectoryUnavailable,
    WorkspaceDirectoryConflict,
    TerminalContextUnavailable,
    TabUnavailable,
    TabGroupUnavailable,
    TabMoveIndexOutOfBounds,
    /// Exact placement would break the pinned prefix or a contiguous Tab group.
    TabMoveOrderConflict,
    PanelUnavailable,
    SplitUnavailable,
    ResourceLimit,
    IdentityExhausted,
    RevisionExhausted,
    RequestIdentityConflict,
    /// A conditional action had no effect; explicit reviewed confirmation is required.
    ConfirmationRequired,
    /// The complete encoded launch cannot fit the transport; retrying unchanged cannot help.
    LaunchRequestTooLarge,
    /// The relocation destination resolved to the source Tab itself.
    SameTab,
    /// The named Panel holds no content with that identity.
    ContentUnavailable,
    /// The named Area is none the command can use there: `area.merge` takes two different Areas
    /// of Tabs of one Workspace, and a move needs an Area that exists where the command looks,
    /// docked or floating as the destination requires, and a destination that changes something.
    AreaUnavailable,
    /// A Client holds unsaved changes to a file content the command would remove.
    ContentUnsaved,
    /// The command would take a Workspace's last docked Area of Tabs out of its layout: float it,
    /// or join it to the floating window.
    LastDockedArea,
    /// The page asks before it is left, as when a form holds unsent input: a person decides in a
    /// Desktop window, and no command decides for them.
    PageUnsaved,
    /// The named profile is not one a page can take: no named profile of the catalog, one being
    /// deleted, or no live Temporary instance.
    ProfileUnavailable,
    /// A page uses the profile, in a Workspace or a Peek.
    ProfileInUse,
    /// The catalog names a profile that way already, in any case.
    ProfileNameTaken,
    /// The address is no page address the Server opens.
    UrlInvalid,
    /// The setting that lets Agents use web pages is off, so the Server refuses page commands
    /// that come through the Session API rather than from a window.
    AgentPagesDisabled,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorkbenchCommandUnavailableReason {
    RequestLedgerFull,
    NoCompatibleWorker,
    TerminalBusy,
    TerminalRuntimeUnavailable,
    ServerBusy,
    /// The Session already retains its bound of terminals; closing some lets a new one start.
    /// Sent only to a Client whose handshake answer lists `terminal-limit-reached`.
    TerminalLimitReached,
    /// The machine whose remote node would run the terminal is disconnected: a person
    /// disconnected it, and nothing connects it until someone does. Sent only to a Client whose
    /// handshake answer lists `machine-disconnected`.
    MachineDisconnected,
    ServiceUnavailable,
    DirectoryUnavailable,
    /// The Worker found nothing at a requested directory path.
    DirectoryMissing,
    /// The Worker found something other than a directory at a requested directory path.
    NotADirectory,
    /// The Worker could not read a requested directory path, as when access is denied.
    DirectoryInaccessible,
}

impl WorkbenchCommandUnavailableReason {
    /// Every reason that refuses a requested directory, generic or named by the Worker.
    pub const fn refuses_directory(self) -> bool {
        matches!(
            self,
            Self::DirectoryUnavailable
                | Self::DirectoryMissing
                | Self::NotADirectory
                | Self::DirectoryInaccessible
        )
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorkbenchSnapshotUnavailableReason {
    ServiceUnavailable,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorkbenchTerminalUnavailableReason {
    TerminalRuntimeUnavailable,
    ServerBusy,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorkbenchTerminalFailureReason {
    TerminalCreateFailed,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum WorkbenchTerminalOutcome {
    Started {
        geometry: WorkbenchTerminalGeometry,
    },
    Unavailable {
        reason: WorkbenchTerminalUnavailableReason,
    },
    Failed {
        reason: WorkbenchTerminalFailureReason,
    },
    OutcomeUnknown {},
    /// A new Tab or split holds a draft of an Agent's start: no terminal was started.
    Held {},
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchCommandOutcome {
    NavigationConfigured {
        revision: WorkbenchRevision,
    },
    /// A committed configuration, with a new identity only for group creation.
    TabsConfigured {
        revision: WorkbenchRevision,
        #[serde(deserialize_with = "Deserialize::deserialize")]
        group_id: Option<crate::WorkbenchTabGroupId>,
    },
    ProjectCreated {
        revision: WorkbenchRevision,
        project_id: WorkbenchProjectId,
    },
    ProjectDissolved {
        revision: WorkbenchRevision,
        project_id: WorkbenchProjectId,
    },
    WorkspaceProjectChanged {
        revision: WorkbenchRevision,
        workspace_id: WorkbenchWorkspaceId,
        #[serde(deserialize_with = "Deserialize::deserialize")]
        project_id: Option<WorkbenchProjectId>,
    },
    WorkspaceCreated {
        revision: WorkbenchRevision,
        workspace_id: WorkbenchWorkspaceId,
        terminal_context_id: WorkbenchTerminalContextId,
    },
    WorkspacesReordered {
        revision: WorkbenchRevision,
        workspace_order: crate::WorkbenchWorkspaceList,
    },
    WorkspacePrimaryDirectoryAccepted {
        revision: WorkbenchRevision,
        directory_id: WorkbenchDirectoryId,
        worker_id: WorkerId,
    },
    Renamed {
        revision: WorkbenchRevision,
    },
    SplitRatioConfigured {
        revision: WorkbenchRevision,
    },
    Unchanged {
        revision: WorkbenchRevision,
    },
    TabMoved {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
    },
    TabCloseAccepted {
        close_request_id: WorkbenchRequestId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        accepted_revision: WorkbenchRevision,
    },
    /// The Workspace Close was retained: `close_request_id` names the
    /// operation for `workspace-close.read`/`resume`, and the echoed scope
    /// triple is the join identity later requests replay or join against.
    WorkspaceCloseAccepted {
        close_request_id: WorkbenchRequestId,
        workspace_id: WorkbenchWorkspaceId,
        terminal_context_id: WorkbenchTerminalContextId,
        accepted_revision: WorkbenchRevision,
    },
    WorkspaceLaunchPending {
        revision: WorkbenchRevision,
        #[serde(deserialize_with = "Deserialize::deserialize")]
        project_id: Option<WorkbenchProjectId>,
        workspace_id: WorkbenchWorkspaceId,
        directory_id: WorkbenchDirectoryId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
    },
    WorkspaceLaunched {
        revision: WorkbenchRevision,
        #[serde(deserialize_with = "Deserialize::deserialize")]
        project_id: Option<WorkbenchProjectId>,
        workspace_id: WorkbenchWorkspaceId,
        directory_id: WorkbenchDirectoryId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        terminal_outcome: WorkbenchTerminalOutcome,
    },
    TabLayoutCreated {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
    },
    TabCreatePending {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
    },
    TabCreated {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        terminal_outcome: WorkbenchTerminalOutcome,
    },
    PanelSplitPending {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        new_panel_id: WorkbenchPanelId,
        split_id: WorkbenchSplitId,
        first_slot_id: WorkbenchPanelSlotId,
        second_slot_id: WorkbenchPanelSlotId,
        presentation_id: TerminalPresentationId,
    },
    PanelSplitCreated {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        new_panel_id: WorkbenchPanelId,
        split_id: WorkbenchSplitId,
        first_slot_id: WorkbenchPanelSlotId,
        second_slot_id: WorkbenchPanelSlotId,
        presentation_id: TerminalPresentationId,
        terminal_outcome: WorkbenchTerminalOutcome,
    },
    PanelTerminalPending {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
    },
    PanelTerminalCreated {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        terminal_outcome: WorkbenchTerminalOutcome,
    },
    PanelCloseAccepted {
        close_request_id: WorkbenchRequestId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        accepted_revision: WorkbenchRevision,
    },
    PanelMoved {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        target_panel_id: WorkbenchPanelId,
    },
    PanelSwapped {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        target_panel_id: WorkbenchPanelId,
    },
    /// The leaf relocated into an existing Tab: `tab_id` names the source,
    /// `target_tab_id` names the destination, and fresh graft identities are
    /// echoed. Transfer facts describe context changes or source removal.
    PanelRelocated {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        target_tab_id: WorkbenchTabId,
        split_id: WorkbenchSplitId,
        first_slot_id: WorkbenchPanelSlotId,
        second_slot_id: WorkbenchPanelSlotId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        transfer: Option<WorkbenchPanelTransfer>,
    },
    /// The leaf relocated into a freshly appended Tab: `new_tab_id` is the
    /// minted Tab identity; the moved leaf is that Tab's root.
    PanelRelocatedToNewTab {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        new_tab_id: WorkbenchTabId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        transfer: Option<WorkbenchPanelTransfer>,
    },
    /// The content now sits in `panel_id` of `tab_id` in `terminal_context_id`: the Panel, Tab or
    /// floating window the move made.
    ContentMoved {
        revision: WorkbenchRevision,
        content_id: WorkbenchContentId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    },
    /// A terminal content's close was accepted: its terminals end as a closed Panel's do, under
    /// `close_request_id`.
    ContentCloseAccepted {
        close_request_id: WorkbenchRequestId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        content_id: WorkbenchContentId,
        accepted_revision: WorkbenchRevision,
    },
    /// A file content closed at once.
    ContentClosed {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        content_id: WorkbenchContentId,
    },
    /// The source Area's Tabs joined `target_terminal_context_id`.
    AreaMerged {
        revision: WorkbenchRevision,
        target_terminal_context_id: WorkbenchTerminalContextId,
    },
    /// The Tab, or the moved group's first Tab, now sits in `terminal_context_id`: the Area it
    /// joined or the Area the move made.
    TabRelocated {
        revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
    },
    /// The Area stands where the destination put it; an Area of Tabs keeps its Terminal Context.
    AreaRelocated {
        revision: WorkbenchRevision,
    },
    /// The file content sits in `panel_id` of `tab_id`: opened there, or, with `existing`, the same
    /// view that was already open, left where it was.
    FileContentOpened {
        revision: WorkbenchRevision,
        content_id: WorkbenchContentId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        existing: bool,
    },
    FileContentUpdated {
        revision: WorkbenchRevision,
    },
    /// The page of ports and processes sits in `panel_id` of `tab_id` on the view asked for: opened
    /// there, or, with `existing`, the one the Workspace had, left where it was.
    ProcessesContentOpened {
        revision: WorkbenchRevision,
        content_id: WorkbenchContentId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        existing: bool,
    },
    ProcessesContentUpdated {
        revision: WorkbenchRevision,
    },
    /// The usage page sits in `panel_id` of `tab_id`: opened there, or, with `existing`, the one the
    /// Workspace had, left where it was.
    UsageContentOpened {
        revision: WorkbenchRevision,
        content_id: WorkbenchContentId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        existing: bool,
    },
    /// The page sits in `panel_id` of `tab_id`: placed there as `placed` says, with `fallback`
    /// when a `beside` page became a new Tab after the caller's instead; or, with `existing`, the
    /// page that already showed the address there, shown again without loading and without
    /// `placed`.
    WebContentOpened {
        revision: WorkbenchRevision,
        content_id: WorkbenchContentId,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        placed: Option<WebContentPlacement>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        fallback: Option<WebContentPlacementFallback>,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        existing: bool,
    },
    /// The page shows what the command asked; a Peek page's change leaves the revision as it was.
    WebContentUpdated {
        revision: WorkbenchRevision,
    },
    /// The revision that holds the draft the command named: the current one when nothing changed.
    AgentDraftUpdated {
        revision: WorkbenchRevision,
    },
    BrowserProfileCreated {
        revision: WorkbenchRevision,
        profile_id: crate::WorkbenchBrowserProfileId,
    },
    /// The profile is `deleting` until the page host has cleared its logins on every machine.
    BrowserProfileDeleting {
        revision: WorkbenchRevision,
    },
    /// The profile left the catalog.
    BrowserProfileDeleted {
        revision: WorkbenchRevision,
    },
    /// One catalog entry committed; `revision` is the new Workbench revision
    /// (every committed command advances it) and `catalog_revision` is the
    /// new catalog-private counter.
    LaunchProfileCreated {
        revision: WorkbenchRevision,
        catalog_revision: LaunchProfileCatalogRevision,
        profile_id: LaunchProfileId,
    },
    LaunchProfileDeleted {
        revision: WorkbenchRevision,
        catalog_revision: LaunchProfileCatalogRevision,
        profile_id: LaunchProfileId,
    },
    /// The selector resolved to nothing at this Server resolution — a
    /// legitimate settled outcome journaled like every other result.
    LaunchProfileUnavailable {},
    /// The selector's name cardinality exceeded one; the bounded candidate
    /// id list (at most the catalog cap) is captured at this same resolution.
    LaunchProfileAmbiguous {
        candidate_ids: Vec<LaunchProfileId>,
    },
    Rejected {
        revision: WorkbenchRevision,
        reason: WorkbenchRejectionReason,
    },
    Denied {},
    Unavailable {
        reason: WorkbenchCommandUnavailableReason,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchCommandResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub outcome: WorkbenchCommandOutcome,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum WorkbenchSnapshotOutcome {
    Available {
        #[serde(with = "snapshot_document")]
        snapshot: Snapshot,
    },
    Denied {},
    Unavailable {
        reason: WorkbenchSnapshotUnavailableReason,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchSnapshotResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub outcome: WorkbenchSnapshotOutcome,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind")]
pub enum WorkbenchResponse {
    #[serde(rename = "workbench.close-operation.result")]
    CloseOperation(CloseOperationResult),
    #[serde(rename = "workbench.panel-graphics.result")]
    PaneGraphics(PaneGraphicsResult),
    #[serde(rename = "workbench.events.result")]
    Events(SemanticEventsResult),
    #[serde(rename = "workbench.configured-command.result")]
    ConfiguredCommand(ConfiguredCommandResult),
    #[serde(rename = "agent.view.result")]
    AgentView(crate::AgentViewResult),
    #[serde(rename = "workbench.agent-integration.result")]
    AgentIntegration(AgentIntegrationResult),
    #[serde(rename = "workbench.plugin.result")]
    Plugin(PluginResult),
    #[serde(rename = "workbench.configuration.result")]
    Configuration(ConfigurationResult),
    #[serde(rename = "workbench.settings.result")]
    Settings(SettingsResult),
    #[serde(rename = "workbench.notification.result")]
    Notification(NotificationResult),
    #[serde(rename = "workbench.window-title.result")]
    WindowTitle(WindowTitleResult),
    #[serde(rename = "workbench.agent-manifests.result")]
    AgentManifests(AgentManifestsResult),
    #[serde(rename = "workbench.panel-agent.result")]
    PanelAgent(PanelAgentResult),
    #[serde(rename = "workbench.panel-metadata.result")]
    PanelMetadata(PanelMetadataResult),
    #[serde(rename = "workbench.workspace-metadata.result")]
    WorkspaceMetadata(WorkspaceMetadataResult),
    #[serde(rename = "workbench.workspace-git.result")]
    WorkspaceGit(WorkspaceGitResult),
    #[serde(rename = "workbench.worktree-removal-facts.result")]
    WorktreeRemovalFacts(WorktreeRemovalFactsResult),
    #[serde(rename = "workbench.repositories.result")]
    Repositories(RepositoriesResult),
    #[serde(rename = "workbench.current-directory.result")]
    CurrentDirectory(CurrentDirectoryResult),
    #[serde(rename = "workbench.agent-catalog.result")]
    AgentCatalog(AgentCatalogResult),
    #[serde(rename = "workbench.agent-lookup.result")]
    AgentLookup(AgentLookupResult),
    #[serde(rename = "workbench.terminal-runtime.result")]
    TerminalRuntime(TerminalRuntimeResult),
    #[serde(rename = "workbench.processes.result")]
    Processes(ProcessesResult),
    #[serde(rename = "workbench.navigation-icons.result")]
    NavigationIcons(NavigationIconsResult),
    #[serde(rename = "workbench.usage.result")]
    Usage(UsageResult),
    #[serde(rename = "workbench.workspace-idle.result")]
    WorkspaceIdle(WorkspaceIdleResult),
    #[serde(rename = "workbench.pages.result")]
    Pages(PagesResult),
    #[serde(rename = "workbench.page-operation.result")]
    PageOperation(PageOperationResult),
    #[serde(rename = "workbench.page-host.result")]
    PageHost(PageHostResult),
    #[serde(rename = "workbench.client-view.result")]
    ClientView(WorkbenchClientViewResult),
    #[serde(rename = "workbench.workspace-group-close.result")]
    WorkspaceGroupClose(WorkbenchWorkspaceGroupCloseResult),
    #[serde(rename = "workbench.tab-set-close.result")]
    TabSetClose(WorkbenchTabSetCloseResult),
    #[serde(rename = "workbench.tab-duplicate.result")]
    TabDuplicate(WorkbenchTabDuplicateResult),
    #[serde(rename = "workbench.session-stop.result")]
    SessionStop(WorkbenchSessionStopResult),
    #[serde(rename = "workbench.update-check.result")]
    UpdateCheck(WorkbenchUpdateCheckResult),
    #[serde(rename = "workbench.machine-release.result")]
    MachineRelease(WorkbenchMachineReleaseResult),
    #[serde(rename = "workbench.worktree.query.result")]
    WorktreeQuery(WorkbenchWorktreeQueryResult),
    #[serde(rename = "workbench.worktree.operation.result")]
    WorktreeOperation(WorkbenchWorktreeResult),
    #[serde(rename = "workbench.snapshot.result")]
    Snapshot(WorkbenchSnapshotResult),
    #[serde(rename = "workbench.command.result")]
    Command(WorkbenchCommandResult),
    #[serde(rename = "workbench.tab-close.result")]
    TabCloseRead(WorkbenchTabCloseReadResult),
    #[serde(rename = "workbench.tab-close.resume.result")]
    TabCloseResume(WorkbenchTabCloseResumeResult),
    #[serde(rename = "workbench.publication.result")]
    Publication(WorkbenchPublicationResult),
    #[serde(rename = "workbench.worktree-list.result")]
    WorktreeList(WorkbenchWorktreeListResult),
    #[serde(rename = "workbench.launch-profile-catalog.result")]
    LaunchProfileCatalog(WorkbenchLaunchProfileCatalogResult),
    #[serde(rename = "workbench.workspace-close.result")]
    WorkspaceCloseRead(WorkbenchWorkspaceCloseReadResult),
    #[serde(rename = "workbench.workspace-close.resume.result")]
    WorkspaceCloseResume(WorkbenchWorkspaceCloseResumeResult),
}

pub fn parse_workbench_request(encoded: &[u8]) -> Result<WorkbenchRequest, ContractError> {
    enforce_encoded_limit(
        encoded,
        MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES
            .max(crate::MAXIMUM_ENCODED_LAYOUT_COMMAND_BYTES)
            .max(MAXIMUM_GRAPHICS_REQUEST_BYTES)
            .max(MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES),
    )?;
    let request: WorkbenchRequest =
        serde_json::from_slice(encoded).map_err(|_error| ContractError::InvalidDocument)?;
    enforce_encoded_limit(encoded, request_byte_limit(&request))?;
    validate_request(&request)?;
    Ok(request)
}

/// Wire-level invariants serde cannot express inside the action enum: an
/// explicit `launch` and a `profile` selector are mutually exclusive on the
/// terminal-launch actions.
fn validate_request(request: &WorkbenchRequest) -> Result<(), ContractError> {
    if let WorkbenchRequest::Settings(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::PageOperation(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::Processes(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::Usage(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::PageHost(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::PaneGraphics(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::Events(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::ConfiguredCommand(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::AgentView(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::Plugin(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::AgentIntegration(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::WindowTitle(request) = request {
        request.validate()?;
    }
    if let WorkbenchRequest::Notification(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::PanelAgent(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::PanelMetadata(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::WorkspaceMetadata(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::ClientView(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::WorkspaceGroupClose(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::TabSetClose(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::TabDuplicate(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::WorktreeRemovalFacts(request) = request {
        return request.validate();
    }
    if let WorkbenchRequest::WorktreeOperation(request) = request {
        return request.validate();
    }
    let WorkbenchRequest::Command(command) = request else {
        return Ok(());
    };
    if let WorkbenchAction::ProjectCreate {
        project_id: Some(project_id),
        ..
    } = &command.action
        && !project_id.is_random()
    {
        return Err(ContractError::InvalidDocument);
    }
    if let WorkbenchAction::WorkspaceCreate { label, .. }
    | WorkbenchAction::WorkspaceLaunch { label, .. }
    | WorkbenchAction::WorkspaceRename { label, .. } = &command.action
    {
        WorkbenchLabel::parse_workspace(label.as_str())?;
    }
    if let WorkbenchAction::SplitRatioSet { split, .. } = &command.action {
        split.validate()?;
    }
    if matches!(
        &command.action,
        WorkbenchAction::PanelRelocate {
            destination: WorkbenchPanelRelocateDestination::NewWorkspace {
                primary_directory_id: Some(_),
                primary_directory_path: Some(_),
                ..
            },
            ..
        }
    ) {
        return Err(ContractError::InvalidDocument);
    }
    if let WorkbenchAction::WorkspaceLaunch { options, .. } = &command.action
        && options.cwd.is_none()
    {
        return Err(ContractError::InvalidDocument);
    }
    let conflicting = match &command.action {
        WorkbenchAction::TabCreate {
            launch,
            profile,
            options,
            ..
        }
        | WorkbenchAction::PanelSplit {
            launch,
            profile,
            options,
            ..
        } => {
            if let Some(selector) = &options.plugin_panel {
                crate::PluginPaneSelector::new(
                    selector.plugin_id.clone(),
                    selector.entrypoint_id.clone(),
                )
                .map_err(|_| ContractError::InvalidDocument)?;
            }
            if let Some(context) = &options.plugin_context {
                context.validate()?;
            }
            (launch.is_some() && profile.is_some())
                || (options.plugin_context.is_some() && options.plugin_panel.is_none())
                || (options.plugin_panel.is_some() && (launch.is_some() || profile.is_some()))
                || (options.plugin_panel.is_some() && options.agent_start.is_some())
                || !options.agent_start_consistent()
                || !options.agent_draft_consistent()
                // A draft starts its Agent in the default shell.
                || (options.agent_draft && (launch.is_some() || profile.is_some()))
        }
        WorkbenchAction::WorkspaceLaunch {
            launch,
            profile,
            options,
            ..
        } => {
            options.plugin_panel.is_some()
                || options.plugin_context.is_some()
                || (launch.is_some() && profile.is_some())
                || !options.agent_start_consistent()
                || options.agent_draft
        }
        // A new terminal's selector belongs to its target, and an unbound Presentation starts on
        // its own machine.
        WorkbenchAction::PanelCreateTerminal {
            launch,
            profile,
            options,
            target,
            ..
        } => {
            options.plugin_panel.is_some()
                || options.plugin_context.is_some()
                || options.agent_start.is_some()
                || options.agent_choices.is_some()
                || options.agent_message.is_some()
                || options.agent_draft
                || (options.machine.is_some()
                    && matches!(target, WorkbenchPanelTerminalTarget::Unbound { .. }))
                || (launch.is_some() && profile.is_some())
        }
        // A draft names only choices its Agent takes, and a start's first message is one it takes.
        WorkbenchAction::PanelUpdateAgentDraft { draft, .. } => !draft.valid(),
        WorkbenchAction::PanelStartAgentDraft {
            draft,
            agent_message,
            ..
        } => !crate::agent_start_consistent(
            Some(draft.provider_id),
            draft.choices.as_ref(),
            agent_message.as_ref(),
        ),
        // An update changes at least one thing.
        WorkbenchAction::FileContentUpdate {
            label: None,
            path: None,
            editor: None,
            ..
        }
        | WorkbenchAction::WebContentUpdate {
            url: None,
            file_url: None,
            title: None,
            ..
        } => true,
        // A page has one address.
        WorkbenchAction::WebContentOpen { url, file_url, .. }
        | WorkbenchAction::WebContentUpdate { url, file_url, .. } => {
            url.is_some() && file_url.is_some()
        }
        // A relocation moves one Tab or one Tab Group.
        WorkbenchAction::TabRelocate {
            tab_id, group_id, ..
        } => tab_id.is_some() == group_id.is_some(),
        // Only launch-bearing actions expose mutually exclusive program/profile/plugin selectors.
        _ => false,
    };
    if conflicting {
        return Err(ContractError::InvalidDocument);
    }
    Ok(())
}

fn request_byte_limit(request: &WorkbenchRequest) -> usize {
    if matches!(request, WorkbenchRequest::Settings(_)) {
        return MAXIMUM_SETTINGS_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::NavigationIcons(_)) {
        return MAXIMUM_ENCODED_NAVIGATION_ICONS_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::PageHost(_)) {
        return MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::Usage(_)) {
        return MAXIMUM_ENCODED_USAGE_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::PageOperation(_))
        || matches!(
            request,
            WorkbenchRequest::Command(WorkbenchCommand {
                action: WorkbenchAction::WebContentOpen { .. }
                    | WorkbenchAction::WebContentUpdate { .. },
                ..
            })
        )
        || matches!(
            request,
            WorkbenchRequest::ClientView(WorkbenchClientViewRequest {
                action: ClientViewAction::Submit { command },
                ..
            }) if matches!(command.intent, ClientViewIntent::Peek { .. })
        )
    {
        return MAXIMUM_ENCODED_WEB_PAGE_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::PaneGraphics(_)) {
        return MAXIMUM_GRAPHICS_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::Events(_)) {
        return MAXIMUM_EVENTS_BYTES;
    }
    if matches!(request, WorkbenchRequest::ConfiguredCommand(_)) {
        return MAXIMUM_CONFIGURED_COMMAND_BYTES;
    }
    if matches!(request, WorkbenchRequest::AgentView(_)) {
        return crate::MAXIMUM_AGENT_VIEW_BYTES;
    }
    // Of the Panel Agent requests, only an intent carries a message.
    if matches!(
        request,
        WorkbenchRequest::PanelAgent(PanelAgentRequest {
            action: PanelAgentAction::InterfaceAct { .. },
            ..
        })
    ) {
        return MAXIMUM_ENCODED_PANEL_AGENT_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::Plugin(_)) {
        return MAXIMUM_ENCODED_PLUGIN_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::AgentIntegration(_)) {
        return MAXIMUM_ENCODED_AGENT_INTEGRATION_REQUEST_BYTES;
    }
    if matches!(request, WorkbenchRequest::Configuration(_)) {
        return MAXIMUM_CONFIGURATION_BYTES;
    }
    if matches!(
        request,
        WorkbenchRequest::Command(WorkbenchCommand {
            action: WorkbenchAction::TabCreateLayout { .. }
                | WorkbenchAction::WorkspaceReplaceLayout { .. },
            ..
        })
    ) {
        return crate::MAXIMUM_ENCODED_LAYOUT_COMMAND_BYTES;
    }
    if matches!(
        request,
        WorkbenchRequest::Command(WorkbenchCommand {
            action: WorkbenchAction::WorkspaceMoveBlock { .. },
            ..
        })
    ) {
        return crate::MAXIMUM_ENCODED_WORKSPACE_ORDER_BYTES;
    }
    if matches!(request, WorkbenchRequest::ClientView(request) if request.carries_attention()) {
        return MAXIMUM_ENCODED_CLIENT_ATTENTION_BYTES;
    }
    if matches!(
        request,
        WorkbenchRequest::ClientView(WorkbenchClientViewRequest {
            action: ClientViewAction::Synchronize {
                completion: Some(ClientViewCompletion {
                    outcome: ClientViewCompletionOutcome::LayoutRead { .. }
                        | ClientViewCompletionOutcome::WorkspaceViewRead { .. },
                    ..
                }),
                ..
            },
            ..
        })
    ) {
        return MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES;
    }

    if matches!(request, WorkbenchRequest::WorktreeOperation(_)) {
        return MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES;
    }
    if matches!(
        request,
        WorkbenchRequest::Command(WorkbenchCommand {
            action: WorkbenchAction::TabCreate { .. }
                | WorkbenchAction::PanelSplit { .. }
                | WorkbenchAction::PanelCreateTerminal { .. }
                | WorkbenchAction::PanelStartAgentDraft { .. }
                | WorkbenchAction::WorkspaceLaunch { .. },
            ..
        })
    ) {
        MAXIMUM_ENCODED_LAUNCH_COMMAND_BYTES
    } else {
        MAXIMUM_ENCODED_INTENT_BYTES
    }
}

pub fn serialize_workbench_request(request: &WorkbenchRequest) -> Result<Vec<u8>, ContractError> {
    validate_request(request)?;
    let encoded = serde_json::to_vec(request).map_err(|_error| ContractError::InvalidDocument)?;
    enforce_encoded_limit(&encoded, request_byte_limit(request))?;
    Ok(encoded)
}

pub fn parse_workbench_response(encoded: &[u8]) -> Result<WorkbenchResponse, ContractError> {
    enforce_encoded_limit(
        encoded,
        MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES
            .max(MAXIMUM_ENCODED_PLUGIN_RESULT_BYTES)
            .max(MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES)
            .max(MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES)
            .max(MAXIMUM_ENCODED_USAGE_RESULT_BYTES),
    )?;
    let response =
        serde_json::from_slice(encoded).map_err(|_error| ContractError::InvalidDocument)?;
    validate_response(&response, encoded)?;
    Ok(response)
}

pub fn serialize_workbench_response(
    response: &WorkbenchResponse,
) -> Result<Vec<u8>, ContractError> {
    let encoded = serde_json::to_vec(response).map_err(|_error| ContractError::InvalidDocument)?;
    validate_response(response, &encoded)?;
    Ok(encoded)
}

fn validate_response(response: &WorkbenchResponse, encoded: &[u8]) -> Result<(), ContractError> {
    if let WorkbenchResponse::Command(WorkbenchCommandResult {
        outcome: WorkbenchCommandOutcome::LaunchProfileAmbiguous { candidate_ids },
        ..
    }) = response
        && candidate_ids.len() > MAXIMUM_LAUNCH_PROFILE_CANDIDATES
    {
        return Err(ContractError::InvalidDocument);
    }
    // A page placed anew says where; one already open says nothing of placing; only a new Tab
    // may stand in for `beside`.
    if let WorkbenchResponse::Command(WorkbenchCommandResult {
        outcome:
            WorkbenchCommandOutcome::WebContentOpened {
                placed,
                fallback,
                existing,
                ..
            },
        ..
    }) = response
        && !(match (existing, placed) {
            (true, None) => fallback.is_none(),
            (false, Some(placed)) => fallback.is_none() || *placed == WebContentPlacement::NewTab,
            _ => false,
        })
    {
        return Err(ContractError::InvalidDocument);
    }
    match response {
        WorkbenchResponse::PaneGraphics(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_GRAPHICS_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Events(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_EVENTS_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::ConfiguredCommand(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_CONFIGURED_COMMAND_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::AgentView(result) => {
            enforce_encoded_limit(encoded, crate::MAXIMUM_AGENT_VIEW_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Plugin(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_PLUGIN_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::AgentIntegration(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_AGENT_INTEGRATION_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::WindowTitle(result) => result.validate(),
        WorkbenchResponse::Notification(result) => result.validate(),
        WorkbenchResponse::Configuration(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_CONFIGURATION_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Settings(result) => {
            enforce_encoded_limit(encoded, settings::MAXIMUM_SETTINGS_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::AgentManifests(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_AGENT_MANIFESTS_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::PanelAgent(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_PANEL_AGENT_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::PanelMetadata(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_PANEL_METADATA_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::WorkspaceGit(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_WORKSPACE_GIT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::WorktreeRemovalFacts(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_WORKTREE_REMOVAL_FACTS_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Repositories(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_REPOSITORIES_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::CurrentDirectory(_) => {
            enforce_encoded_limit(encoded, MAXIMUM_CURRENT_DIRECTORY_BYTES)
        }
        WorkbenchResponse::AgentCatalog(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_AGENT_CATALOG_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::AgentLookup(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_AGENT_LOOKUP_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::TerminalRuntime(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Processes(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::NavigationIcons(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Usage(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_USAGE_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::WorkspaceIdle(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_WORKSPACE_IDLE_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Pages(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_PAGES_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::PageOperation(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::PageHost(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::WorkspaceMetadata(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_WORKSPACE_METADATA_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::ClientView(result) => {
            let maximum = if matches!(&result.outcome, ClientViewOutcome::Operation { operation }
                if matches!(operation.status, ClientViewControlStatus::LayoutRead { .. }
                    | ClientViewControlStatus::WorkspaceViewRead { .. }))
            {
                MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES
            } else {
                MAXIMUM_ENCODED_CLIENT_VIEW_RESULT_BYTES
            };
            enforce_encoded_limit(encoded, maximum)?;
            result.validate()
        }
        WorkbenchResponse::WorkspaceGroupClose(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_WORKSPACE_GROUP_CLOSE_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::TabSetClose(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_TAB_SET_CLOSE_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::TabDuplicate(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_TAB_DUPLICATE_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::SessionStop(_) | WorkbenchResponse::MachineRelease(_) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_INTENT_BYTES)
        }
        WorkbenchResponse::UpdateCheck(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_INTENT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::WorktreeQuery(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_WORKTREE_QUERY_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::WorktreeOperation(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Command(WorkbenchCommandResult {
            outcome: WorkbenchCommandOutcome::WorkspacesReordered { .. },
            ..
        }) => enforce_encoded_limit(encoded, crate::MAXIMUM_ENCODED_WORKSPACE_ORDER_BYTES),
        WorkbenchResponse::Command(_)
        | WorkbenchResponse::CloseOperation(_)
        | WorkbenchResponse::TabCloseRead(_)
        | WorkbenchResponse::TabCloseResume(_)
        | WorkbenchResponse::WorkspaceCloseResume(_) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_INTENT_BYTES)
        }
        WorkbenchResponse::WorkspaceCloseRead(result) => {
            // Dedicated variant cap; member structure is part of the contract.
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_WORKSPACE_CLOSE_READ_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::Snapshot(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES)?;
            if let WorkbenchSnapshotOutcome::Available { snapshot } = &result.outcome {
                validate_snapshot(snapshot)?;
                let document = WorkbenchProtocolDocument::Snapshot(snapshot.clone());
                crate::validation::serialize_document(&document)?;
            }
            Ok(())
        }
        WorkbenchResponse::Publication(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES)?;
            if let WorkbenchPublicationOutcome::Published { publications } = &result.outcome {
                if publications.is_empty() || publications.len() > MAXIMUM_RESULT_PUBLICATIONS {
                    return Err(ContractError::InvalidDocument);
                }
                for publication in publications {
                    let document = match publication {
                        WorkbenchPublicationDocument::Snapshot(snapshot) => {
                            validate_snapshot(snapshot)?;
                            WorkbenchProtocolDocument::Snapshot(snapshot.clone())
                        }
                        WorkbenchPublicationDocument::Delta(delta) => {
                            validate_delta_structure(delta)?;
                            WorkbenchProtocolDocument::Delta(delta.clone())
                        }
                    };
                    crate::validation::serialize_document(&document)?;
                }
            }
            Ok(())
        }
        WorkbenchResponse::WorktreeList(result) => {
            // The dedicated 32 KiB variant cap is enforced on parse and
            // serialize alike; entry structure is part of the contract.
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_WORKTREE_LIST_RESULT_BYTES)?;
            result.validate()
        }
        WorkbenchResponse::LaunchProfileCatalog(result) => {
            enforce_encoded_limit(encoded, MAXIMUM_ENCODED_LAUNCH_PROFILE_CATALOG_RESULT_BYTES)?;
            result.validate()
        }
    }
}

mod snapshot_document {
    use super::{
        Deserialize, Deserializer, Serialize, Serializer, Snapshot, WorkbenchProtocolDocument, de,
    };

    pub(super) fn serialize<S: Serializer>(
        snapshot: &Snapshot,
        serializer: S,
    ) -> Result<S::Ok, S::Error> {
        WorkbenchProtocolDocument::Snapshot(snapshot.clone()).serialize(serializer)
    }

    pub(super) fn deserialize<'de, D: Deserializer<'de>>(
        deserializer: D,
    ) -> Result<Snapshot, D::Error> {
        match WorkbenchProtocolDocument::deserialize(deserializer)? {
            WorkbenchProtocolDocument::Snapshot(snapshot) => Ok(snapshot),
            WorkbenchProtocolDocument::SnapshotRead(..) | WorkbenchProtocolDocument::Delta(..) => {
                Err(de::Error::custom("expected a complete Workbench snapshot"))
            }
        }
    }
}

#[cfg(test)]
mod tests;
