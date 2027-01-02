//! Typed Workbench requests, projections, validation and pure transitions with bounded OBWP
//! framing. Server retains authoritative state and effect admission; callers own transport,
//! deadlines and presentation of the admitted values.

mod agent_start;
pub mod agent_view;
pub mod exchange;
mod user_settings;
pub use agent_start::{
    AgentChoice, AgentChoices, AgentDraft, AgentMessage, AgentMessageKind, AgentModelId,
    AgentStartMode, AgentStartSelector, MAXIMUM_AGENT_ARGUMENT_INPUT_BYTES,
    MAXIMUM_AGENT_MESSAGE_BYTES, MAXIMUM_AGENT_MODEL_ID_BYTES, UserAgentLaunch,
    UserAgentLaunchSettings, agent_message_text, agent_start_consistent, parse_agent_arguments,
};
pub use agent_view::{
    AgentViewAction, AgentViewBuiltinField, AgentViewBuiltinSortField, AgentViewContextOperand,
    AgentViewContextValue, AgentViewFailure, AgentViewField, AgentViewFilter, AgentViewOutcome,
    AgentViewRequest, AgentViewResult, AgentViewSnapshot, AgentViewSort, AgentViewSortField,
    AgentViewSortOrder, AgentViewSpec, AgentViewToken, AgentViewValue, MAXIMUM_AGENT_VIEW_BYTES,
    MAXIMUM_AGENT_VIEW_SPEC_BYTES, parse_agent_view_spec,
};
pub use user_settings::{
    AgentReminderMode, ApplicationAppearance, CompletionReminderMode, DEFAULT_QUOTA_RESUME_PROMPT,
    MAXIMUM_QUOTA_RESUME_PROMPT_BYTES, NativeCopyLocale, SettingsLocale, TerminalDisplayAppearance,
    UserLaunchCommand, UserLaunchField, UserLaunchProfile, UserLaunchProfiles, UserSettingsValues,
    valid_quota_resume_prompt,
};
mod carrier;
mod multiplex;
pub use multiplex::{
    MAXIMUM_MULTIPLEX_BYTES, MAXIMUM_MULTIPLEX_LANES, MAXIMUM_MULTIPLEX_STREAMS,
    MAXIMUM_STREAM_RECORD_BYTES, MULTIPLEX_OPEN_KIND, MultiplexCapabilities, MultiplexDecoder,
    MultiplexDisconnectReason, MultiplexLaneId, MultiplexMessage, MultiplexStreamId,
    MultiplexViewerId, StreamCloseReason, StreamFrameKind, StreamMode, encode_multiplex_message,
    read_multiplex_message, read_multiplex_message_admitting, write_multiplex_message,
};
mod command;
pub use command::{
    AgentCatalogAction, AgentCatalogEntry, AgentCatalogEntryState, AgentCatalogFailure,
    AgentCatalogLookup, AgentCatalogLookupStatus, AgentCatalogOutcome, AgentCatalogRequest,
    AgentCatalogResult, MAXIMUM_AGENT_CATALOG_ROWS, MAXIMUM_ENCODED_AGENT_CATALOG_BYTES,
    MAXIMUM_RECENT_AGENTS, NEGOTIATED_AGENT_PROVIDER_IDS, WorkbenchAgentCatalog,
};
pub use command::{
    AgentCommandKind, AgentCommandList, AgentConversationList, AgentEffort, AgentLookup,
    AgentLookupCommand, AgentLookupConversation, AgentLookupExchange, AgentLookupFailure,
    AgentLookupKind, AgentLookupModel, AgentLookupOutcome, AgentLookupRequest, AgentLookupResult,
    AgentStartOptions, MAXIMUM_AGENT_COMMAND_DESCRIPTION_BYTES, MAXIMUM_AGENT_COMMAND_HINT_BYTES,
    MAXIMUM_AGENT_LAST_ANSWER_BYTES, MAXIMUM_AGENT_LAST_MESSAGE_BYTES,
    MAXIMUM_AGENT_LOOKUP_COMMANDS, MAXIMUM_AGENT_LOOKUP_CONVERSATIONS, MAXIMUM_AGENT_LOOKUP_MODELS,
    MAXIMUM_AGENT_MODEL_LABEL_BYTES, MAXIMUM_ENCODED_AGENT_LOOKUP_RESULT_BYTES,
};
pub use command::{
    AgentIntegrationAction, AgentIntegrationFailure, AgentIntegrationJob, AgentIntegrationOutcome,
    AgentIntegrationRequest, AgentIntegrationResult,
    MAXIMUM_ENCODED_AGENT_INTEGRATION_REQUEST_BYTES,
    MAXIMUM_ENCODED_AGENT_INTEGRATION_RESULT_BYTES,
};
pub use command::{
    CloseOperationOutcome, CloseOperationRead, CloseOperationResult, CloseOperationTarget,
};
pub use command::{
    ConfiguredCommandAction, ConfiguredCommandDescriptor, ConfiguredCommandFailure,
    ConfiguredCommandInvocation, ConfiguredCommandKind, ConfiguredCommandOutcome,
    ConfiguredCommandPopupSpec, ConfiguredCommandRequest, ConfiguredCommandResult,
    ConfiguredCommandSelection, ConfiguredCommandSource, ConfiguredCommandTextPoint,
    MAXIMUM_CONFIGURED_COMMAND_BYTES, MAXIMUM_CONFIGURED_COMMAND_DISPLAY_BYTES,
};
pub use command::{
    CurrentDirectoryFailure, CurrentDirectoryOutcome, CurrentDirectoryPanel,
    CurrentDirectoryRequest, CurrentDirectoryResult, MAXIMUM_CURRENT_DIRECTORY_BYTES,
};
pub use command::{
    DesktopPresence, MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES,
    MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES, MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES,
    MAXIMUM_ENCODED_PAGES_RESULT_BYTES, MAXIMUM_ENCODED_WEB_PAGE_REQUEST_BYTES,
    MAXIMUM_PAGE_CONSOLE_ENTRIES, MAXIMUM_PAGE_CONSOLE_TEXT_BYTES,
    MAXIMUM_PAGE_DIALOG_MESSAGE_BYTES, MAXIMUM_PAGE_HOST_OPERATIONS, MAXIMUM_PAGE_HOST_RELOADS,
    MAXIMUM_PAGE_HOST_UNLOADS, MAXIMUM_PAGE_INPUT_TEXT_BYTES, MAXIMUM_PAGE_OPERATOR_NAME_BYTES,
    MAXIMUM_PAGE_RAISED, MAXIMUM_PAGE_READ_BYTES, MAXIMUM_PAGE_SCREENSHOT_BYTES,
    MAXIMUM_PAGE_SELECT_VALUES, MAXIMUM_PAGE_TIMEOUT_MS, MAXIMUM_PEEK_PAGES,
    MAXIMUM_REGISTERED_PAGES, PageCaller, PageConsoleEntry, PageConsoleLevel, PageDebugEndpoint,
    PageDebugToken, PageDialogAnswer, PageDialogKind, PageElement, PageElementCause, PageFailure,
    PageHostAction, PageHostDeparture, PageHostFailure, PageHostInbox, PageHostOperation,
    PageHostOutcome, PageHostReload, PageHostRequest, PageHostResult, PageHostUnload,
    PageImageType, PageInput, PageInputText, PageKey, PageLoadId, PageNavigation, PageOperation,
    PageOperationFailure, PageOperationOutcome, PageOperationRequest, PageOperationResult,
    PageOperator, PageOperatorName, PageRaised, PageReadSource, PageReadText, PageRegistry,
    PageScrollDirection, PageState, PageWaitCondition, PagesFailure, PagesOutcome, PagesRequest,
    PagesResult, PeekPage, RegisteredPage, WebContentPlacement, WebContentPlacementFallback,
    WebContentProfileChoice, WorkbenchWebOpenDestination,
};
pub use command::{
    GitChanges, GitDivergence, MAXIMUM_WORKSPACE_GIT_BYTES, MAXIMUM_WORKSPACE_REPOSITORIES,
    WorkspaceGitFailure, WorkspaceGitOutcome, WorkspaceGitRequest, WorkspaceGitResult,
    WorkspaceRepository,
};
pub use command::{
    ListedPortHolder, ListedProcess, ListedService, MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES,
    MAXIMUM_LISTED_PORT_HOLDERS, MAXIMUM_LISTED_PROCESSES, MAXIMUM_LISTED_SERVICES,
    MAXIMUM_LISTENING_ADDRESSES, MAXIMUM_PORT_FORWARDS, MAXIMUM_PROCESS_COMMAND_BYTES,
    MAXIMUM_PROCESS_PORTS, MAXIMUM_PROCESS_PROGRAM_BYTES, MAXIMUM_PROCESSES_MACHINES, PortForward,
    PortHolderKind, ProcessReference, ProcessesAction, ProcessesFailure, ProcessesMachine,
    ProcessesMachineState, ProcessesOutcome, ProcessesReport, ProcessesRequest, ProcessesResult,
    ServiceStarter, TerminalProcesses,
};
pub use command::{
    MAXIMUM_ENCODED_NAVIGATION_ICONS_REQUEST_BYTES, MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES,
    MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES, MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES,
    MAXIMUM_NAVIGATION_ICON_LETTERS_BYTES, MAXIMUM_NAVIGATION_ICON_SHAPE_BYTES,
    MAXIMUM_NAVIGATION_ICON_SYMBOL_BYTES, NavigationIconChoice, NavigationIconPicture,
    NavigationIconTarget, NavigationIconsAction, NavigationIconsFailure, NavigationIconsOutcome,
    NavigationIconsRequest, NavigationIconsResult, ProjectNavigationIcon, WorkbenchNavigationIcons,
    WorkspaceNavigationIcon,
};
pub use command::{
    MAXIMUM_ENCODED_REPOSITORIES_RESULT_BYTES, MAXIMUM_SURVEYED_REPOSITORIES, RepositoriesFailure,
    RepositoriesOutcome, RepositoriesRequest, RepositoriesResult, RepositoriesScope,
    SurveyedBranch, SurveyedCheckout, SurveyedRepository,
};
pub use command::{
    MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES, TERMINAL_RUNTIME_MACHINES_MAX,
    TERMINAL_RUNTIME_STOPS_MAX, TerminalRuntimeFailure, TerminalRuntimeHolder,
    TerminalRuntimeMachine, TerminalRuntimeMachineState, TerminalRuntimeOutcome,
    TerminalRuntimeRequest, TerminalRuntimeResult, TerminalRuntimeState, TerminalRuntimeStop,
    TerminalRuntimeStopReason, WorkbenchTerminalRuntime,
};
pub use command::{
    MAXIMUM_ENCODED_USAGE_REQUEST_BYTES, MAXIMUM_ENCODED_USAGE_RESULT_BYTES, UsageAction,
    UsageFailure, UsageOutcome, UsageRequest, UsageResult,
};
pub use command::{
    MAXIMUM_ENCODED_WORKSPACE_IDLE_RESULT_BYTES, WorkspaceIdleFailure, WorkspaceIdleMember,
    WorkspaceIdleOutcome, WorkspaceIdleReason, WorkspaceIdleRequest, WorkspaceIdleResult,
};
pub use command::{
    MAXIMUM_ENCODED_WORKTREE_REMOVAL_FACTS_RESULT_BYTES, WorktreeRemovalBranch,
    WorktreeRemovalFactsFailure, WorktreeRemovalFactsOutcome, WorktreeRemovalFactsRequest,
    WorktreeRemovalFactsResult, WorktreeUncommittedFiles,
};
pub use command::{
    MAXIMUM_EVENT_FILTERS, MAXIMUM_EVENT_PAGE, MAXIMUM_EVENTS_BYTES, SemanticEvent,
    SemanticEventCursor, SemanticEventData, SemanticEventFilter, SemanticEventGap,
    SemanticEventKind, SemanticEventMatch, SemanticEventPosition, SemanticEventScope,
    SemanticEventSource, SemanticEventsAction, SemanticEventsFailure, SemanticEventsOutcome,
    SemanticEventsRequest, SemanticEventsResult, SemanticOutputMatch, SemanticOutputSource,
    SemanticPane, matches_semantic_filter,
};
pub use command::{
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
pub use command::{
    MAXIMUM_WORKTREE_SET_MEMBERS, WorktreeMemberRemoval, WorktreeRemoval, WorktreeSetRemoval,
    WorktreeSetRepository,
};
mod contract_error;
pub use contract_error::ContractError;
mod directory;
mod identity;
mod layout_template;
mod model;
mod navigation;
pub use navigation::WorkspacePlacement;
mod split_ratio;
pub use layout_template::{
    MAXIMUM_ENCODED_LAYOUT_COMMAND_BYTES, MAXIMUM_LAYOUT_CHILDREN, MAXIMUM_LAYOUT_DEPTH,
    MAXIMUM_LAYOUT_PANELS, WorkbenchAreaTemplate, WorkbenchFloatingAreaTemplate,
    WorkbenchLayoutNode, WorkbenchLayoutPresentation, WorkbenchLayoutTemplate,
    WorkbenchTemplateTab, WorkbenchWorkspaceLayoutTemplate,
};
pub use split_ratio::WorkbenchSplitRatio;
mod conversation_title;
mod launch_program;
mod panel_label;
mod tab_configuration;
pub use tab_configuration::{
    TabConfiguration, TabGroupMoveDirection, WorkbenchTabIdSet, configure_tabs,
};
mod tab_creation;
pub use tab_creation::{
    NewTerminalTab, TabCreationPlacement, create_terminal_tab, validate_tab_creation,
};
mod navigation_configuration;
mod project_order;
mod validation;
mod workspace_order;
pub use navigation_configuration::{NavigationConfiguration, configure_navigation};
pub use workspace_order::{
    MAXIMUM_ENCODED_WORKSPACE_ORDER_BYTES, MAXIMUM_WORKSPACE_ORDER_LENGTH,
    WorkbenchWorkspaceInsertIndex, WorkbenchWorkspaceList,
};

pub use conversation_title::{
    InvalidConversationTitle, MAXIMUM_AGENT_CONVERSATION_TITLE_BYTES,
    MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS, PresentationConversationTitle,
};
pub use launch_program::{
    InvalidLaunchProgram, MAXIMUM_LAUNCH_PROGRAM_BYTES, PresentationLaunchProgram,
};
pub use panel_label::{PanelCustomLabel, PanelLabelUpdate};

pub use carrier::{
    WORKBENCH_MAGIC, WorkbenchWireError, read_workbench_request, read_workbench_response,
    write_workbench_request, write_workbench_response,
};
pub use command::{
    ClientAgentAttentionEntry, ClientAgentAttentionSnapshot, ClientAgentAttentionVersion,
    ClientAreaBeyond, ClientAreasBeyond, ClientCellRect, ClientContextSelection, ClientKind,
    ClientLayoutAdjustment, ClientLayoutChange, ClientNavigationSnapshot, ClientOverlayMember,
    ClientPanelArea, ClientPanelDirection, ClientPanelLayout, ClientPanelNeighbors,
    ClientPanelViewport, ClientPresentationSelection, ClientPresentationSnapshot,
    ClientResizeAmount, ClientScrollMetrics, ClientSplitArea, ClientSplitChange,
    ClientSplitIdentity, ClientSplitPath, ClientSplitRatio, ClientTerminalAgentAttentionEntry,
    ClientTerminalAgentAttentionSnapshot, ClientTerminalAgentAttentionVersion, ClientViewAction,
    ClientViewAvailability, ClientViewCompletion, ClientViewCompletionOutcome, ClientViewControl,
    ClientViewControlReason, ClientViewControlStatus, ClientViewIntent, ClientViewObservation,
    ClientViewOperation, ClientViewOutcome, ClientViewPhase, ClientViewRecord, ClientViewSelection,
    ClientViewSequence, ClientViewUnavailable, ClientViewportMode, ClientViewportObservation,
    ClientViewportPending, ClientViewportSnapshot, ClientViewportSource, ClientViewportUnavailable,
    LaunchProfileCatalogOutcome, LaunchProfileCatalogRevision, LaunchProfileEntry, LaunchProfileId,
    LaunchProfileName, LaunchProfileSelector, LaunchSelection, MAXIMUM_CLIENT_ATTENTION_SESSIONS,
    MAXIMUM_CLIENT_SELECTION_CONTEXTS, MAXIMUM_CLIENT_VIEWPORT_PANELS, MAXIMUM_CLIENT_VIEWS,
    MAXIMUM_ENCODED_CLIENT_ATTENTION_BYTES, MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES,
    MAXIMUM_ENCODED_CLIENT_NAVIGATION_BYTES, MAXIMUM_ENCODED_CLIENT_PRESENTATION_BYTES,
    MAXIMUM_ENCODED_CLIENT_VIEW_RESULT_BYTES, MAXIMUM_ENCODED_CLIENT_VIEWPORT_BYTES,
    MAXIMUM_ENCODED_LAUNCH_COMMAND_BYTES, MAXIMUM_ENCODED_LAUNCH_PROFILE_CATALOG_RESULT_BYTES,
    MAXIMUM_ENCODED_SNAPSHOT_RESULT_BYTES, MAXIMUM_ENCODED_WORKSPACE_CLOSE_READ_RESULT_BYTES,
    MAXIMUM_ENCODED_WORKSPACE_GROUP_CLOSE_RESULT_BYTES,
    MAXIMUM_ENCODED_WORKSPACE_METADATA_RESULT_BYTES, MAXIMUM_ENCODED_WORKTREE_LIST_RESULT_BYTES,
    MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES, MAXIMUM_ENCODED_WORKTREE_QUERY_RESULT_BYTES,
    MAXIMUM_LAUNCH_PROFILE_CANDIDATES, MAXIMUM_LAUNCH_PROFILE_CATALOG_BYTES,
    MAXIMUM_LAUNCH_PROFILE_ENTRIES, MAXIMUM_LAUNCH_SELECTION_ARGUMENTS,
    MAXIMUM_LAUNCH_SELECTION_BYTES, MAXIMUM_METADATA_PATCH_KEYS, MAXIMUM_METADATA_TOKEN_KEYS,
    MAXIMUM_METADATA_TTL_MILLISECONDS, MAXIMUM_RESULT_PUBLICATIONS, MAXIMUM_SHOWN_TABS,
    MAXIMUM_UNSAVED_CONTENTS, MAXIMUM_WORKSPACE_GROUP_CLOSE_ATTEMPTS,
    MAXIMUM_WORKSPACE_GROUP_CLOSE_MEMBERS, MAXIMUM_WORKSPACE_METADATA_READ_ROWS,
    MAXIMUM_WORKTREE_FILE_IN_USE_PATH_BYTES, MAXIMUM_WORKTREE_FILE_IN_USE_PROGRAM_BYTES,
    MAXIMUM_WORKTREE_OPERATION_ATTEMPTS, MetadataReportDisposition, MetadataSource,
    MetadataTokenKey, MetadataTokenPatch, MetadataTokenValue, MetadataTokens,
    PublicationReadIntent, ShownTabs, UnsavedContents, WorkbenchAction, WorkbenchAreaReference,
    WorkbenchAreaRelocateDestination, WorkbenchClientViewRequest, WorkbenchClientViewResult,
    WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchCommandResult,
    WorkbenchCommandUnavailableReason, WorkbenchContentMoveDestination,
    WorkbenchFileOpenDestination, WorkbenchLabel, WorkbenchLaunchProfileCatalogRead,
    WorkbenchLaunchProfileCatalogResult, WorkbenchPanelRelocateDestination,
    WorkbenchPanelSplitDirection, WorkbenchPanelTerminalTarget, WorkbenchPanelTransfer,
    WorkbenchPublicationOutcome, WorkbenchPublicationResult, WorkbenchRejectionReason,
    WorkbenchRequest, WorkbenchResponse, WorkbenchRestoreDirectory, WorkbenchSnapshotOutcome,
    WorkbenchSnapshotResult, WorkbenchSnapshotUnavailableReason,
    WorkbenchTabCloseAttemptGeneration, WorkbenchTabCloseBlockedReason, WorkbenchTabClosePhase,
    WorkbenchTabClosePublicationReason, WorkbenchTabCloseRead, WorkbenchTabCloseReadOutcome,
    WorkbenchTabCloseReadResult, WorkbenchTabCloseResume, WorkbenchTabCloseResumeOutcome,
    WorkbenchTabCloseResumeRejectionReason, WorkbenchTabCloseResumeResult, WorkbenchTabCloseStatus,
    WorkbenchTabCloseUnavailableReason, WorkbenchTabCloseUnknownPhase,
    WorkbenchTabCloseUnknownReason, WorkbenchTabGroupLabel, WorkbenchTabInsertIndex,
    WorkbenchTabMoveDirection, WorkbenchTabRelocateDestination, WorkbenchTerminalFailureReason,
    WorkbenchTerminalGeometry, WorkbenchTerminalOutcome, WorkbenchTerminalUnavailableReason,
    WorkbenchWorkspaceCloseCounts, WorkbenchWorkspaceCloseMember,
    WorkbenchWorkspaceCloseMemberStatus, WorkbenchWorkspaceCloseRead,
    WorkbenchWorkspaceCloseReadOutcome, WorkbenchWorkspaceCloseReadResult,
    WorkbenchWorkspaceCloseResume, WorkbenchWorkspaceCloseResumeOutcome,
    WorkbenchWorkspaceCloseResumeResult, WorkbenchWorkspaceGroupCloseRequest,
    WorkbenchWorkspaceGroupCloseResult, WorkbenchWorktreeAction, WorkbenchWorktreeListOutcome,
    WorkbenchWorktreeListRead, WorkbenchWorktreeListResult, WorkbenchWorktreeOutcome,
    WorkbenchWorktreeQuery, WorkbenchWorktreeQueryOutcome, WorkbenchWorktreeQueryResult,
    WorkbenchWorktreeRequest, WorkbenchWorktreeResult, WorkspaceGroupCloseAction,
    WorkspaceGroupCloseChild, WorkspaceGroupCloseFailure, WorkspaceGroupCloseMember,
    WorkspaceGroupCloseObservation, WorkspaceGroupCloseOutcome, WorkspaceGroupCloseStatus,
    WorkspaceGroupCloseUnavailable, WorkspaceMetadataAction, WorkspaceMetadataFailure,
    WorkspaceMetadataOutcome, WorkspaceMetadataRequest, WorkspaceMetadataResult,
    WorkspaceMetadataRow, WorktreeAdmissionFailure, WorktreeBranchDeletion, WorktreeBranchOutcome,
    WorktreeCheckoutFacts, WorktreeCommit, WorktreeEntry, WorktreeEntryText, WorktreeFileCount,
    WorktreeGitEffect, WorktreeGitError, WorktreeGitStage, WorktreeIntent, WorktreeListStage,
    WorktreeListTooLargeOrigin, WorktreeListUnavailableReason, WorktreeOperationFailure,
    WorktreeOperationPhase, WorktreeOperationStatus, WorktreeProgress, WorktreeQueryEntry,
    WorktreeQueryFailure, WorktreeQuerySource, WorktreeReference, WorktreeSelector,
    WorktreeShellRestoration, WorktreeSource, WorktreeWorkspaceAssociation,
    WorktreeWorkspaceDisposition, parse_workbench_request, parse_workbench_response,
    serialize_workbench_request, serialize_workbench_response,
};
pub use command::{
    ClientAreaView, ClientAreaVisibility, ClientFileBarPane, ClientFileBarView, ClientFloatingMode,
    ClientFloatingView, ClientPeekView, ClientShownTerminal, ClientWindowBounds, ClientWindowSize,
    ClientWindowUnit, ClientWorkspaceFocus, ClientWorkspaceView, MAXIMUM_CLIENT_SHOWN_TERMINALS,
};

pub use directory::{
    MAXIMUM_DIRECTORY_PATH_BYTES, WorkbenchDirectoryPath, WorkbenchDirectoryPathError,
    directory_spelling_within, same_directory_spelling,
};
mod worktree_choices;
pub use worktree_choices::{
    BranchChoice, BranchOpening, WorkspaceWorktrees, branch_choices, stands_in_repository,
    workspace_worktrees, worktrees_share_folder,
};
mod worktree_path;
pub use worktree_path::{
    DEFAULT_WORKTREE_PATH, MAXIMUM_REPOSITORY_NAME_BYTES, MAXIMUM_WORKTREE_PATH_PATTERN_BYTES,
    WorktreePathPattern, WorktreePathPatternError, repository_name, worktree_folder_name,
};

pub use identity::{
    IdentityError, ProtocolVersion, RevisionError, SessionId, TerminalId, TerminalPresentationId,
    WorkbenchAreaId, WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkbenchBrowserProfileId,
    WorkbenchClientId, WorkbenchContentId, WorkbenchDirectoryId, WorkbenchMachineId,
    WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchPlacement, WorkbenchProjectId,
    WorkbenchRequestId, WorkbenchRevision, WorkbenchSplitId, WorkbenchStopId, WorkbenchTabGroupId,
    WorkbenchTabId, WorkbenchTemporaryProfileId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
    WorkerId,
};
pub use model::{
    AgentNotResumedReason, AgentStartFailureReason, AreaNode, AreaSlot, BrowserProfile,
    BrowserProfileName, BrowserProfileNameError, Delta, DeltaChange, DeltaRejectionReason,
    Directory, FileBarSide, FileContent, FileContentEditor, FileContentEditorError, FloatingArea,
    MAXIMUM_BROWSER_PROFILE_NAME_BYTES, MAXIMUM_BROWSER_PROFILES, MAXIMUM_FILE_EDITOR_BYTES,
    MAXIMUM_WEB_CONTENT_TITLE_LENGTH, MAXIMUM_WEB_CONTENT_URL_BYTES, Navigation, Panel,
    PanelContent, PanelNode, PanelOrientation, PanelSlot, Presentation,
    PresentationAgentNotResumed, PresentationAgentStartFailure, PresentationBinding,
    PresentationHold, PresentationLaunchFailure, PresentationLaunchFailureCause,
    PresentationLaunchFailureReason, PresentationNewConversation, PresentationTerminalEnd,
    ProcessesContent, ProcessesView, Project, RESERVED_BROWSER_PROFILE_NAMES, Snapshot,
    SnapshotReadIntent, Tab, TabGroup, TabGroupColor, TerminalContent, TerminalContext,
    UsageContent, WebContent, WebContentAddress, WebContentFileUrl, WebContentFileUrlError,
    WebContentOpener, WebContentProfile, WebContentTitle, WebContentTitleError, WebContentUrl,
    WebContentUrlError, WorkbenchProtocolDocument, WorkbenchPublicationDocument, Workspace,
    WorkspaceLayout, tab_display_label,
};
pub use validation::{
    MAXIMUM_AREA_NODE_DEPTH, MAXIMUM_AREAS_PER_WORKSPACE, MAXIMUM_DELTA_CHANGES,
    MAXIMUM_DIRECTORIES, MAXIMUM_DIRECTORIES_PER_PROJECT, MAXIMUM_ENCODED_INTENT_BYTES,
    MAXIMUM_ENCODED_PROJECTION_BYTES, MAXIMUM_LABEL_LENGTH, MAXIMUM_PANEL_NODE_DEPTH,
    MAXIMUM_PANEL_NODES_PER_CONTEXT, MAXIMUM_PROJECTS, MAXIMUM_TAB_GROUPS_PER_CONTEXT,
    MAXIMUM_TABS_PER_CONTEXT, MAXIMUM_TERMINAL_CONTEXTS, MAXIMUM_WORKSPACES,
    MAXIMUM_WORKSPACES_PER_PROJECT, apply_workbench_delta, apply_workbench_publication,
    parse_delta, parse_document, parse_snapshot, parse_snapshot_read_intent, serialize_document,
};

pub use command::{
    SessionStopOutcome, SessionStopRejection, WorkbenchSessionStopRequest,
    WorkbenchSessionStopResult,
};

pub use command::{
    UpdateCheckAction, UpdateCheckFinish, UpdateCheckOutcome, UpdateCheckRejection,
    WorkbenchUpdateCheckRequest, WorkbenchUpdateCheckResult,
};

pub use command::{
    MachineReleaseOutcome, WorkbenchMachineReleaseRequest, WorkbenchMachineReleaseResult,
};

pub use command::{
    MAXIMUM_ENCODED_TAB_DUPLICATE_RESULT_BYTES, MAXIMUM_TAB_DUPLICATE_MEMBERS, TabDuplicateAction,
    TabDuplicateCopy, TabDuplicateFailure, TabDuplicateMember, TabDuplicateOutcome,
    TabDuplicateRejection, TabDuplicateStatus, TabDuplicateUnavailable,
    WorkbenchTabDuplicateRequest, WorkbenchTabDuplicateResult,
};

pub use command::{
    MAXIMUM_ENCODED_TAB_SET_CLOSE_RESULT_BYTES, MAXIMUM_TAB_SET_CLOSE_MEMBERS, TabSetCloseAction,
    TabSetCloseChild, TabSetCloseCondition, TabSetCloseFailure, TabSetCloseMember,
    TabSetCloseObservation, TabSetCloseOutcome, TabSetCloseRejection, TabSetCloseStatus,
    TabSetCloseUnavailable, WorkbenchTabSetCloseRequest, WorkbenchTabSetCloseResult,
};

mod launch_options;
pub use launch_options::{LaunchOptions, PluginPaneSelector};
mod launch_environment;
pub use launch_environment::{
    LaunchEnvironment, MAXIMUM_LAUNCH_ENVIRONMENT_BYTES, MAXIMUM_LAUNCH_ENVIRONMENT_ENTRIES,
};

pub use command::{
    MAXIMUM_ENCODED_PANEL_METADATA_RESULT_BYTES, MAXIMUM_PANEL_METADATA_READ_ROWS,
    MAXIMUM_PANEL_METADATA_SOURCES, MetadataState, PanelMetadataAction, PanelMetadataEffective,
    PanelMetadataFailure, PanelMetadataField, PanelMetadataOutcome, PanelMetadataPatch,
    PanelMetadataPresentation, PanelMetadataRequest, PanelMetadataResult, PanelMetadataRow,
    PresentationMetadataRow,
};

pub use command::{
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

pub use command::agent_manifests::{
    AgentManifestActivation, AgentManifestSummary, AgentManifestsAction, AgentManifestsFailure,
    AgentManifestsOperation, AgentManifestsOutcome, AgentManifestsRequest, AgentManifestsResult,
    AgentManifestsSnapshot, MAXIMUM_ENCODED_AGENT_MANIFESTS_BYTES,
};

pub use command::agent_manifest_update::{
    AgentManifestAutomatic, AgentManifestMaintenance, AgentManifestProviderUpdate,
    AgentManifestUpdateDisposition, AgentManifestUpdateFailure, AgentManifestUpdateReport,
    valid_agent_manifest_catalog_url,
};

pub use command::configuration::{
    ConfigurationAction, ConfigurationDiagnostic, ConfigurationDiagnosticDisposition,
    ConfigurationDiagnostics, ConfigurationFailure, ConfigurationOutcome, ConfigurationRequest,
    ConfigurationResult, ConfigurationSnapshot, MAXIMUM_CONFIGURATION_BYTES,
    MAXIMUM_CONFIGURATION_DIAGNOSTIC_FIELD_BYTES, MAXIMUM_CONFIGURATION_DIAGNOSTIC_REASON_BYTES,
    MAXIMUM_CONFIGURATION_DIAGNOSTICS, MAXIMUM_CONFIGURATION_DIAGNOSTICS_OMITTED, WorktreeLocation,
};
pub use command::settings::{
    MAXIMUM_SETTING_ENTRIES, MAXIMUM_SETTING_ENTRIES_BYTES, MAXIMUM_SETTING_KEY_BYTES,
    MAXIMUM_SETTING_TEXT_BYTES, MAXIMUM_SETTINGS_BYTES, MAXIMUM_SETTINGS_CHANGES,
    MAXIMUM_SETTINGS_FILE_PATH_BYTES, MAXIMUM_SETTINGS_REQUEST_BYTES, MAXIMUM_SETTINGS_TOKEN_BYTES,
    MAXIMUM_SNAPSHOT_SETTING_KEYS, SettingChange, SettingEntry, SettingEntryValue, SettingPath,
    SettingScalar, SettingValue, SettingsFile, SettingsOperation, SettingsOutcome,
    SettingsPlatform, SettingsRefusal, SettingsRequest, SettingsResult, SettingsSnapshot,
    SettingsSyntaxReason, WorktreeRepositorySettings,
};

pub use command::notification::{
    Notification, NotificationAction, NotificationFailure, NotificationOutcome,
    NotificationPosition, NotificationReason, NotificationRequest, NotificationResult,
    NotificationSound,
};

pub use command::{
    WindowTitle, WindowTitleAction, WindowTitleContext, WindowTitleFailure, WindowTitleOutcome,
    WindowTitleReason, WindowTitleRequest, WindowTitleResult, WindowTitleSnapshot,
};

pub use command::{
    ClientPopupSource, MAXIMUM_ENCODED_PLUGIN_REQUEST_BYTES, MAXIMUM_ENCODED_PLUGIN_RESULT_BYTES,
    PluginAction, PluginCommandFailure, PluginCommandLog, PluginFailure, PluginInvocationContext,
    PluginLinkCatalogGuard, PluginLogCursor, PluginOutcome, PluginPaneInfo, PluginPopupSize,
    PluginPopupSpec, PluginRequest, PluginResult, PluginWorker, PluginWorktreeContext,
    plugin_identifier, plugin_job_identifier,
};
