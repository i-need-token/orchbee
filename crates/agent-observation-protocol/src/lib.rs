//! Independent Rust binding for the version-1 Agent observation read contract:
//! bounded typed wire DTOs, strict semantic validation, and the OBAP frame
//! codec governed by `schemas/agent-observation/v1`. This crate owns no
//! canonical Agent state, I/O or socket policy, permissions, cursor secrets,
//! deadlines, or rendering — those stay with the Server and the CLI.

mod changes;
mod contract;
mod cursor;
mod frame;
mod identity;
mod launch;
mod model;
mod names;
mod read;
mod report_values;
mod start_command;

pub use changes::{
    AgentChange, AgentChangeSession, AgentChangeTransition, AgentChangesCursor,
    AgentChangesOutcome, AgentChangesOutcomeEnvelope, AgentChangesRejectionReason,
    AgentChangesRequest, AgentChangesResult, MAXIMUM_CHANGE_ITEMS,
};
pub use contract::{
    AgentContractError, parse_agent_request, parse_agent_result, serialize_agent_request,
    serialize_agent_result,
};
pub use cursor::{
    AGENT_CURSOR_PAYLOAD_BYTES, AGENT_CURSOR_TAG_BYTES, AGENT_LIST_CURSOR_CHARACTERS,
    AGENT_LIST_CURSOR_MAXIMUM_CHARACTERS, AgentCursorError, AgentCursorPayload, AgentListCursor,
};
pub use frame::{
    AGENT_MAGIC, AgentWireError, MAXIMUM_AGENT_CHANGES_RESULT_BYTES,
    MAXIMUM_AGENT_LIST_RESULT_BYTES, MAXIMUM_AGENT_NAMES_RESULT_BYTES, MAXIMUM_AGENT_REQUEST_BYTES,
    MAXIMUM_AGENT_SESSION_RESULT_BYTES, MAXIMUM_AGENT_SMALL_OUTCOME_BYTES, read_agent_request,
    read_agent_result, write_agent_request, write_agent_result,
};
pub use identity::{
    AgentAttachmentGeneration, AgentAttentionRequestId, AgentEventId, AgentExecutionLocationId,
    AgentHostEpoch, AgentHostTerminalId, AgentIdentityError, AgentName, AgentPresentationId,
    AgentProviderId, AgentRunToken, AgentSafeInteger, AgentSessionId, AgentTurnId,
    MAXIMUM_SAFE_INTEGER, ObapRequestId,
};
pub use launch::{
    AgentLaunchBinding, AgentLaunchOutcome, AgentLaunchOutcomeEnvelope, AgentLaunchReceipt,
    AgentLaunchRejectionReason, AgentLaunchRequest, AgentLaunchReservation, AgentLaunchResult,
    AgentManagement, LAUNCH_SETTLE_MS, MAXIMUM_LAUNCH_TTL_MS,
};
pub use model::{
    AgentActivity, AgentAttentionKind, AgentAttentionRequest, AgentCapability,
    AgentExecutionLocation, AgentFreshnessMeaning, AgentLifecycle, AgentObservation,
    AgentObservationFidelity, AgentObservationFreshness, AgentObservationSource,
    AgentPositiveInteger, AgentPresentationAttachment, AgentPresentationVisibility,
    AgentSemanticStatus, AgentSessionDetail, AgentSessionExplanation, AgentSessionSnapshot,
    AgentSessionSummary, AgentStatusBasis, AgentTurnOutcome, AgentTurnOutcomeKind, AgentTurnPhase,
    AgentTurnState, ContentUnavailable, NavigateOnly,
};
pub use names::{
    AgentNameAssignOutcome, AgentNameAssignOutcomeEnvelope, AgentNameAssignRejectionReason,
    AgentNameBinding, AgentNameReleaseOutcome, AgentNameReleaseOutcomeEnvelope,
    AgentNameReleaseRejectionReason, AgentNameTarget, AgentNamedTarget, AgentNamesListOutcome,
    AgentNamesListOutcomeEnvelope, AgentNamesListRejectionReason, AgentNamesRequest,
    AgentNamesResult, AgentResolveOutcome, AgentResolveOutcomeEnvelope,
    AgentResolveRejectionReason, AgentResolvedBy, AgentSessionSelector, MAXIMUM_NAME_BINDINGS,
};
pub use read::{
    AgentExplainOutcome, AgentExplainOutcomeEnvelope, AgentGetOutcome, AgentGetOutcomeEnvelope,
    AgentListOutcome, AgentListOutcomeEnvelope, AgentListRejectionReason, AgentReadRequest,
    AgentReadResult, AgentRequest, AgentResult, AgentSessionRejectionReason,
    AgentUnavailableReason, DEFAULT_LIST_LIMIT, MAXIMUM_CAPABILITIES, MAXIMUM_LIST_ITEMS,
    MAXIMUM_LIST_LIMIT, MAXIMUM_PENDING_REQUESTS, MAXIMUM_PRESENTATION_ATTACHMENTS,
};

#[cfg(test)]
mod tests;

pub use report_values::{AgentReportProvider, AgentReportSequence, normalize_agent_report_label};
pub use start_command::{STARTABLE_AGENT_PROVIDER_IDS, StartableAgent};

mod process_identity;
pub use process_identity::{
    AGENT_PROVIDER_REGISTRY, AGENT_PROVIDER_REGISTRY_VERSION, AgentAlias, AgentAliasClass,
    AgentAnchor, AgentAnchorEvidence, AgentBundledRuntime, AgentIdentityGrade,
    AgentIdentityUnknownReason, AgentIdentityUnsupportedReason, AgentInstallRoot,
    AgentInstallShape, AgentInvocationMode, AgentModeGrammar, AgentProcessAnchor,
    AgentProcessIdentity, AgentProcessRecognition, AgentProcessRow, AgentProviderEntry,
    AgentRenamedImage, AgentSampleVerdict, AgentUnresolvedProcess, InteractiveShells, ShellRoot,
    agent_arguments, classify_agent_process, classify_shell_root, descends_from,
    evaluate_agent_sample, evaluate_agent_sample_for_run, idle_shell_only, is_console_host,
    native_agent_basename, stays_beside_shell, unverified_native_image, unverified_script_operand,
};
