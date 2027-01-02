//! Private Server authority and projection operations shared with its binary and conformance
//! harnesses. This target owns deterministic state transitions, not endpoint admission, worker
//! process supervision or a stable application-library API.

mod pane_graphics;
mod publication_reader;
mod semantic_events;
pub use pane_graphics::{
    DecodedGraphicsImage, PaneGraphicsAuthority, PaneGraphicsFrameCommit, PaneGraphicsOpen,
    PaneGraphicsOpenPreparation,
};
mod served_session;
mod unsaved_edits;
mod workbench_authority;
mod workbench_projection;
pub use publication_reader::{ContentKinds, PublicationReader};
pub use semantic_events::{
    SessionChangeSignal, SessionChangeSource, SessionEventJournal, SessionEventPage,
    matches_filter, semantic_pane, semantic_panes_for_binding,
};
pub use served_session::{plugin_registry, serve_session};
pub use unsaved_edits::UnsavedEdits;

pub use workbench_authority::{
    AgentResumeProvider, CloseContinuationNext, CloseStepObservation, CloseStepPrequeueFailure,
    CloseStepToken, CloseStepTokenMismatch, CommittedWorkbenchPanelCreateMetadata,
    CommittedWorkbenchTabCreate, CommittedWorkbenchTabCreateMetadata, CreationMachine,
    LaunchProfileUse, MAXIMUM_WORKBENCH_CHECKPOINT_BYTES, OtherMachineLaunch, PanelMachineChange,
    PanelMachinePreflight, PeekRefusal, PendingWorkbenchPanelCreate, PendingWorkbenchTabCreate,
    PluginPaneLaunch, PreparedPanelMachine, PreparedWorkbenchPanelCreate,
    PreparedWorkbenchPanelCreateSettlement, PreparedWorkbenchPanelPlacement,
    PreparedWorkbenchPanelRelocate, PreparedWorkbenchRestoreBinding, PreparedWorkbenchTabClose,
    PreparedWorkbenchTabClosePublication, PreparedWorkbenchTabCloseResume,
    PreparedWorkbenchTabCreate, PreparedWorkbenchTabMove, PreparedWorkbenchTabSettlement,
    PreparedWorktreeRebind, RepositoryFolders, RestartProgram, RetainedAgentSession, SessionAgent,
    StagedWorkbenchPanelCreateMetadata, StagedWorkbenchTabCreateMetadata, TabDuplicatePlan,
    TabSetCloseAdmission, TabSetCloseBegin, TabSetCloseMemberPlan, TabSetCloseMemberState,
    TabSetClosePlan, TerminalAgentBinding, TerminalAgentClock, TerminalAgentExplainContext,
    TerminalAgentNameOwner, TerminalAgentProcessObservation, TerminalAgentProcessOutcome,
    TerminalAgentScreenObservation, TerminalFacts, WorkbenchAuthority, WorkbenchBindingExposure,
    WorkbenchCheckpoint, WorkbenchCheckpointError, WorkbenchGrant, WorkbenchPanelCreateAdmission,
    WorkbenchPanelCreateBegin, WorkbenchPanelCreatePreparation,
    WorkbenchPanelCreateSettlementTokenMismatch, WorkbenchPanelPlacementAdmission,
    WorkbenchPanelPlacementBegin, WorkbenchPanelPlacementPreparation,
    WorkbenchPanelRelocateAdmission, WorkbenchPanelRelocateBegin,
    WorkbenchPanelRelocatePreparation, WorkbenchProjectDissolveAdmission,
    WorkbenchProjectDissolveBegin, WorkbenchReadOrNavigationRequest, WorkbenchRestoreError,
    WorkbenchRestoreTarget, WorkbenchSettlementTokenMismatch, WorkbenchTabCloseAdmission,
    WorkbenchTabCloseBegin, WorkbenchTabCloseInFlight, WorkbenchTabCloseMemberRuntime,
    WorkbenchTabClosePreparation, WorkbenchTabClosePrimaryAdmission,
    WorkbenchTabClosePublicationError, WorkbenchTabCloseResolution,
    WorkbenchTabCloseResumeAdmission, WorkbenchTabCloseResumeBegin,
    WorkbenchTabCloseResumePreparation, WorkbenchTabCloseRuntimeTarget,
    WorkbenchTabCloseRuntimeUnavailableReason, WorkbenchTabCloseStepTarget,
    WorkbenchTabCloseTarget, WorkbenchTabCreateAdmission, WorkbenchTabCreateBegin,
    WorkbenchTabCreatePreparation, WorkbenchTabCreateRuntimeUnavailableReason,
    WorkbenchTabMoveAdmission, WorkbenchTabMoveBegin, WorkbenchTabMovePreparation,
    WorkbenchTerminalInvariantError, WorkbenchTerminalMembership, WorkbenchTerminalTab,
    WorkbenchWorkspaceCloseAdmission, WorkbenchWorkspaceCloseBegin,
    WorkbenchWorkspaceCloseResumeAdmission, WorkbenchWorkspaceCloseResumeBegin,
    WorkbenchWorkspaceCloseResumePreparation, WorkspaceGroupCloseMemberPlan,
    WorkspaceGroupClosePlan, WorkspaceMachineChange, WorkspaceMachineDirectory,
    WorkspaceMachinePreflight, WorktreeBegun, WorktreeListResolution, WorktreeListTarget,
    WorktreeOperationPlan, WorktreeRebindError, WorktreeSourceTarget, WorktreeTogether,
    same_directory, without_trailing_separator, without_worktree_sets,
};

#[cfg(test)]
mod test_support;

#[cfg(test)]
extern crate self as orchbee_server;
