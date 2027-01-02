//! Bounded, carrier-neutral requests and receipts between Server and Capability Nodes. These
//! types describe authorized terminal and job operations; runtime owners retain peer admission,
//! authorization state, process lifetime and recovery policy.

mod adopt_host;
pub use adopt_host::{
    AdoptBinding, AdoptBindingState, AdoptCloseInFlight, AdoptHostFailure, AdoptHostKind,
    AdoptHostOutcome, AdoptHostPage, AdoptHostPageKey, AdoptHostProcess, AdoptHostRequest,
    AdoptHostResult, AdoptHostSlot, AdoptHostTarget, AdoptMovedBinding,
    MAXIMUM_ADOPT_HOST_BINDINGS, MAXIMUM_ADOPT_HOST_MOVED, MAXIMUM_ADOPT_HOST_PAGE_BINDINGS,
    MAXIMUM_ADOPT_HOST_SLOTS,
};
mod agent_drain;
mod agent_integration_job;
pub use agent_integration_job::{
    AgentIntegrationJobAction, AgentIntegrationJobCancelOutcome, AgentIntegrationJobOutcome,
    AgentIntegrationJobPollOutcome, AgentIntegrationJobRequest, AgentIntegrationJobResult,
    AgentIntegrationJobStartOutcome, MAXIMUM_AGENT_INTEGRATION_REPORT_BYTES,
    MAXIMUM_AGENT_INTEGRATION_REQUEST_BYTES,
};
mod agent_probe_job;
pub use agent_probe_job::{
    AgentProbeJobAction, AgentProbeJobCancelOutcome, AgentProbeJobOutcome,
    AgentProbeJobPollOutcome, AgentProbeJobRequest, AgentProbeJobResult, AgentProbeJobStartOutcome,
    AgentProbeResult, MAXIMUM_AGENT_MODEL_LINE_BYTES, MAXIMUM_AGENT_MODEL_LINES,
    MAXIMUM_AGENT_MODELS_SETTING_BYTES, MAXIMUM_AGENT_MODELS_SETTINGS,
    MAXIMUM_AGENT_PROBE_COMMAND_BYTES, MAXIMUM_AGENT_PROBE_COMMANDS,
};
mod codec;
mod error;
mod files_process;
pub use files_process::{
    FILES_TOKEN_BYTES, FilesEndOutcome, FilesEndpoint, FilesProcessAction, FilesProcessIdentity,
    FilesProcessOutcome, FilesProcessRequest, FilesProcessResult, FilesStartOutcome, FilesToken,
    MAXIMUM_FILES_ENDPOINT_BYTES,
};
mod host_processes;
pub use host_processes::{
    HostProcessesOperation, HostProcessesOutcome, HostProcessesRequest, HostProcessesResult,
    MAXIMUM_HOST_PROCESSES_BYTES, MAXIMUM_PROCESS_HOSTS, ProcessHost,
};
mod host_query;
pub use host_query::{HostQueryRequest, HostQueryResult, MAXIMUM_QUERY_HOSTS, QueriedHost};
mod identity;
mod launch_preferences;
pub use launch_preferences::{
    DefaultCustomProgram, DefaultLaunchProgram, LaunchPreferences, MAXIMUM_LAUNCH_SCROLLBACK_BYTES,
    MAXIMUM_LAUNCH_THEME_ID_BYTES, TerminalLaunchColors, TerminalLaunchPreferences,
    TerminalLaunchThemes,
};
mod plugin_job;
pub use plugin_job::{
    ConfiguredCommandIntent, MAXIMUM_PLUGIN_INTENT_BYTES, MAXIMUM_PLUGIN_LOG_PAGE,
    MAXIMUM_PLUGIN_OUTPUT_BYTES, PluginCommandFailure, PluginCommandIntent, PluginCommandLog,
    PluginJobAction, PluginJobOutcome, PluginJobRefusal, PluginJobRequest, PluginJobResult,
};
mod worker_handoff;
mod worker_request_declined;
mod worker_shutdown;
pub use worker_handoff::{
    WorkerHandoffAction, WorkerHandoffOutcome, WorkerHandoffPeer, WorkerHandoffRefusal,
    WorkerHandoffRequest, WorkerHandoffResult, WorkerHandoffTarget,
};
pub use worker_request_declined::{DeclinedRequestKind, WorkerRequestDeclined};
pub use worker_shutdown::{
    ShutdownBudget, ShutdownFailure, ShutdownRefusal, ShutdownStage, ShutdownTerminals,
    WorkerShutdownOutcome, WorkerShutdownRequest, WorkerShutdownResult,
};
mod terminal_cwd_validation;
mod terminal_file_stage;
pub use terminal_file_stage::{
    FilePathStyle, FileStageChunk, MAXIMUM_FILE_STAGE_BYTES, MAXIMUM_FILE_STAGE_CHUNK_BYTES,
    MAXIMUM_FILE_STAGE_MEDIA_TYPE_BYTES, MAXIMUM_FILE_STAGE_NAME_BYTES,
    MAXIMUM_FILE_STAGE_PATH_BYTES, StoredFilePath, TerminalFileStageOutcome,
    TerminalFileStageRequest, TerminalFileStageResult,
};
mod terminal_graphics_decode;
mod terminal_launch;
mod terminal_lifecycle;
mod terminal_move;
pub use terminal_move::{
    TerminalMoveToken, TerminalMoveTurnOutcome, TerminalMoveTurnRequest, TerminalMoveTurnResult,
};
mod terminal_send;
mod terminal_titles;
mod terminal_viewer;
pub use terminal_graphics_decode::{MAXIMUM_GRAPHICS_PNG_BYTES, TerminalGraphicsDecodeRequest};
pub use terminal_titles::{
    MAXIMUM_TERMINAL_TITLE_BYTES, MAXIMUM_TERMINAL_TITLE_CHANGE_BYTES,
    MAXIMUM_TERMINAL_TITLE_CHANGES, MAXIMUM_TERMINAL_TITLE_ROWS, TerminalTitleChangePage,
    TerminalTitleChangesOutcome, TerminalTitleChangesRequest, TerminalTitleChangesResult,
    TerminalTitleObservation, TerminalTitleRow, TerminalTitlesChanged, TerminalTitlesRequest,
    TerminalTitlesResult,
};

pub use terminal_viewer::{
    MAXIMUM_READ_ROWS, MAXIMUM_READ_ROWS_BYTES, MAXIMUM_VIEWER_RECORD_BYTES,
    MAXIMUM_VIEWER_SAMPLE_BYTES, MAXIMUM_VIEWER_SAMPLE_STEPS, MINIMUM_READ_ROWS_BYTES,
    PUSHED_BYTES_AHEAD, PUSHED_FRAMES_AHEAD, TerminalViewerAction, TerminalViewerOutcome,
    TerminalViewerRecordPushed, TerminalViewerRecordReady, TerminalViewerRequest,
    TerminalViewerResult, VIEWER_FRAME_POLL_WAITS_MILLISECONDS, ViewerDelivery, ViewerFrameVersion,
    ViewerHistoryDemand, ViewerLocalTime, ViewerProjectionDemand, ViewerRejection, ViewerRowDetail,
    ViewerRowsRejectedReason, ViewerSampleRows, ViewerSampleStep, ViewerSelectionCommand,
    ViewerSelectionExportCancelReason, ViewerSelectionExportFormat, ViewerSelectionGestureAction,
    ViewerSelectionGestureGeometry, ViewerSelectionGesturePosition, ViewerSelectionPoint,
    ViewerSelectionViewportPoint, ViewerSnapshotReason, ViewportRowOrigin,
};

pub use agent_drain::{
    AGENT_DRAIN_REPLY_KIND, AGENT_DRAIN_REQUEST_KIND, AgentDrainEntry, AgentDrainReply,
    AgentDrainRequest, EVENT_ENTRY_OVERHEAD_BYTES, GAP_ENTRY_BYTES, MAXIMUM_REPLY_ENTRIES,
    MAXIMUM_SIGNAL_PAYLOAD_BYTES, REPLY_ENTRY_BYTES, REPLY_HEADER_BYTES, REQUEST_PAYLOAD_BYTES,
};
pub use codec::{
    CapabilityNodeMessage, FRAME_MAGIC, MAXIMUM_FRAME_PAYLOAD_BYTES, PROTOCOL_VERSION,
    decode_message, encode_message, read_framed_message, read_message, write_message,
};
pub use error::{ProtocolError, ReadMessageError, WriteMessageError};
pub use identity::{
    FileTransferId, HostCreationId, HostEpoch, HostTerminalId, LeaseId, OperationId, TerminalId,
    WorkerHandoffId, WorkerId,
};
pub use terminal_cwd_validation::{
    TerminalCwdValidationOutcome, TerminalCwdValidationRequest, TerminalCwdValidationResult,
};
pub use terminal_launch::{
    AbsoluteCwd, AgentStartCommand, AuthorizedTerminalLaunch, AuthorizedTerminalStart,
    HostLaunchAccepted, HostLaunchState, HostStartAccepted, HostTerminalIdentity, LaunchSelection,
    LeaseExpiresAtUnixMilliseconds, MAXIMUM_AGENT_START_ARGUMENTS, MAXIMUM_AUTHORIZED_CWD_BYTES,
    MAXIMUM_LAUNCH_SELECTION_ARGUMENTS, MAXIMUM_LAUNCH_SELECTION_BYTES, MAXIMUM_OUTPUT_SEED_BYTES,
    StartTransition, TERMINAL_LAUNCH_CAPABILITY_VERSION, TerminalFence,
    TerminalLaunchCapabilityVersion, TerminalLaunchFailure, TerminalLaunchFailureCause,
    TerminalLaunchMode, TerminalLaunchOutcome, TerminalLaunchRejection, TerminalLaunchResult,
    TerminalOperationAuthorization, TerminalOperationLease, TerminalPixelGeometry,
    TerminalStartFailure, TerminalStartOutcome, TerminalStartRejection, TerminalStartResult,
    WorkerGeneration,
};
pub use terminal_lifecycle::{
    LIFECYCLE_INVENTORY_PAGE_TERMINALS, LifecycleHostFailure, LifecycleInventoryCursor,
    LifecycleInventoryFailure, LifecycleInventoryPage, LifecycleRejection, LifecycleStepOrdinal,
    LifecycleTargetObservation, LifecycleTerminalPhase, LifecycleUnknownReason,
    TERMINAL_LIFECYCLE_CAPABILITY_VERSION, TerminalLifecycleAction, TerminalLifecycleAuthorization,
    TerminalLifecycleCapabilityVersion, TerminalLifecycleOutcome, TerminalLifecycleRequest,
    TerminalLifecycleResult,
};

#[cfg(test)]
mod tests;

mod worktree_job;
mod worktree_mutation;
mod worktree_survey;
pub use worktree_job::{
    MAXIMUM_WORKTREE_JOB_DIRECTORY_BYTES, MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES,
    WorktreeJobAction, WorktreeJobCancelOutcome, WorktreeJobOutcome, WorktreeJobPollOutcome,
    WorktreeJobRequest, WorktreeJobResult, WorktreeJobStage, WorktreeJobStartOutcome,
    WorktreeLineChanges, WorktreeMemberStatus, WorktreeRemovalBranch, WorktreeRemovalFacts,
    WorktreeUncommittedFiles,
};
pub use worktree_mutation::{
    GitObjectId, GitReference, MAXIMUM_GIT_REFERENCE_BYTES, MAXIMUM_RUNNING_WORKTREE_MUTATIONS,
    MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES, MAXIMUM_WORKTREE_IN_USE_PATH_BYTES,
    MAXIMUM_WORKTREE_IN_USE_PROGRAM_BYTES, MAXIMUM_WORKTREE_MUTATION_FIELDS_BYTES,
    WorktreeBranchDeletion, WorktreeBranchDeletionOutcome, WorktreeBranchOrigin, WorktreeCheckout,
    WorktreeCheckoutSelector, WorktreeCreateFacts, WorktreeEntryInUse, WorktreeMutation,
    WorktreeMutationCancelOutcome, WorktreeMutationCompletion, WorktreeMutationEffect,
    WorktreeMutationError, WorktreeMutationFailure, WorktreeMutationFiles, WorktreeMutationIntent,
    WorktreeMutationJobAction, WorktreeMutationOutcome, WorktreeMutationPollOutcome,
    WorktreeMutationRequest, WorktreeMutationResult, WorktreeMutationStage,
    WorktreeMutationStartOutcome,
};
pub use worktree_survey::{
    MAXIMUM_SURVEYED_BRANCHES, MAXIMUM_SURVEYED_REPOSITORIES, MAXIMUM_WORKTREE_SURVEY_BYTES,
    WorktreeSurvey, WorktreeSurveyBranch, WorktreeSurveyCheckout, WorktreeSurveyRepository,
    WorktreeSurveyScope,
};

mod send_stroke;
mod terminal_control;
pub use send_stroke::{SendKeyStroke, SendStrokeKey};
pub use terminal_control::{
    ControlInput, ControlRejection, HostDefaultColors, MAXIMUM_CONTROL_INPUT_BYTES,
    MAXIMUM_CONTROLLER_GRANTS, MAXIMUM_PASTE_CONTENT_BYTES, MAXIMUM_PASTE_EVENT_BYTES,
    MAXIMUM_SEMANTIC_INPUT_BYTES, PasteAcceptedBytes, PasteContent, PasteFileMediaType,
    SemanticInput, SemanticInputKind, TerminalControlAction, TerminalControlOutcome,
    TerminalControlRequest, TerminalControlResult,
};
pub use terminal_send::{
    MAXIMUM_SEND_ACCEPTED_BYTES, MAXIMUM_SEND_ACCEPTED_ENCODED_BYTES, MAXIMUM_SEND_AGGREGATE_BYTES,
    MAXIMUM_SEND_BYTES_BYTES, MAXIMUM_SEND_PASTE_BYTES, MAXIMUM_SEND_RECORDS,
    MAXIMUM_SEND_TEXT_BYTES, SEND_REGION_DIGEST_BYTES, SendAcceptedBytes, SendBytes,
    SendCleanupStatus, SendKey, SendPasteContent, SendPrecondition, SendProgress, SendPromptLine,
    SendPromptState, SendRecord, SendRecords, SendRegionGate, SendRegionInput, SendRegionKey,
    SendRejection, SendScreenGate, SendScreenState, SendText, SendTextInput, SendUnavailable,
    TerminalSendOutcome, TerminalSendRequest, TerminalSendResult,
};

mod launch_environment;
pub use launch_environment::{
    LaunchEnvironment, MAXIMUM_LAUNCH_ENVIRONMENT_BYTES, MAXIMUM_LAUNCH_ENVIRONMENT_ENTRIES,
};

mod plugin_terminal_environment;
pub use plugin_terminal_environment::{
    MAXIMUM_PLUGIN_TERMINAL_ENVIRONMENT_BYTES, PLUGIN_TERMINAL_ENVIRONMENT_NAMES,
    PluginTerminalEnvironment,
};
