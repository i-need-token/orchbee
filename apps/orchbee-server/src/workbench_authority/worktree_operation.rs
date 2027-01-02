//! Retained Worktree intent, publication and canonical Workspace membership.
use super::{
    WorkbenchAuthority, WorkbenchGrant,
    retained_operations::{RetainedOperation, RetainedOperations},
};
use orchbee_capability_node_protocol::{
    MAXIMUM_RUNNING_WORKTREE_MUTATIONS, MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchDirectoryPath, WorkbenchProjectId, WorkbenchRequestId,
    WorkbenchWorkspaceId, WorkbenchWorktreeAction, WorkbenchWorktreeOutcome,
    WorkbenchWorktreeRequest, WorkbenchWorktreeResult, WorkerId, WorktreeAdmissionFailure,
    WorktreeCheckoutFacts, WorktreeCommit, WorktreeGitEffect, WorktreeGitError, WorktreeGitStage,
    WorktreeIntent, WorktreeMemberRemoval, WorktreeOperationFailure, WorktreeOperationPhase,
    WorktreeOperationStatus, WorktreeProgress, WorktreeSource, WorktreeWorkspaceDisposition,
    directory_spelling_within,
};
use std::num::NonZeroU64;

mod restoration;
pub use restoration::{PreparedWorktreeRebind, WorktreeRebindError};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeSourceTarget {
    pub directory_id: Option<orchbee_workbench_protocol::WorkbenchDirectoryId>,
    pub path: orchbee_workbench_protocol::WorkbenchDirectoryPath,
    pub worker_id: WorkerId,
}
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeOperationPlan {
    pub operation_id: WorkbenchRequestId,
    pub project_id: Option<WorkbenchProjectId>,
    pub intent: WorktreeIntent,
    pub source: WorktreeSourceTarget,
    pub source_workspace_id: Option<WorkbenchWorkspaceId>,
    pub worker_generation: NonZeroU64,
    pub attempt: u32,
    pub phase: WorktreeOperationPhase,
    pub progress: WorktreeProgress,
    /// Known Git deletion survives a later canonical publication failure.
    pub removal_complete: bool,
    /// What became of the branch the completed removal was asked to delete, which a resume
    /// reports again.
    pub removed_branch: Option<orchbee_workbench_protocol::WorktreeBranchOutcome>,
    pub together: WorktreeTogether,
}
/// How far an operation over the worktrees of several repositories has come, which another attempt
/// goes on from.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct WorktreeTogether {
    /// The worktrees a create began to make, in its order, and takes back where one fails.
    pub begun: Vec<WorktreeBegun>,
    /// The worktrees a removal found.
    pub found: Vec<WorktreeCheckoutFacts>,
    /// Those of them it has deleted.
    pub removed: Vec<WorktreeMemberRemoval>,
    /// Something else is in the folder that held them, so it was kept.
    pub folder_kept: bool,
}
/// A worktree that a create began to make.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeBegun {
    pub repository_root: WorkbenchDirectoryPath,
    pub common_directory: WorkbenchDirectoryPath,
    pub path: WorkbenchDirectoryPath,
    /// The commit its branch started at, where the create made the branch too.
    pub new_branch: Option<WorktreeCommit>,
}
struct Record {
    plan: WorktreeOperationPlan,
    status: WorktreeOperationStatus,
    claimed: bool,
    close_hold: Option<WorkbenchRequestId>,
}
impl RetainedOperation for Record {
    fn may_give_way(&self) -> bool {
        !matches!(self.status, WorktreeOperationStatus::Pending { .. }) && self.close_hold.is_none()
    }
}
#[derive(Default)]
pub(super) struct WorktreeOperations {
    records: RetainedOperations<Record>,
    pub(super) associations: Vec<super::worktree_membership::Association>,
}

impl WorktreeOperations {
    /// Whether the Server already took the operation `operation_id`, which no Start runs again.
    pub(super) fn holds(&self, operation_id: &WorkbenchRequestId) -> bool {
        self.records.admitted(operation_id)
    }
}

impl WorkbenchAuthority {
    fn pending_worktrees(&self) -> impl Iterator<Item = &WorktreeOperationPlan> {
        self.worktrees
            .records
            .iter()
            .filter(|record| matches!(record.status, WorktreeOperationStatus::Pending { .. }))
            .map(|record| &record.plan)
    }

    pub(super) fn worktrees_pending(&self) -> bool {
        self.pending_worktrees().next().is_some()
    }

    /// Whether a pending operation works from a Workspace of `project` or puts one there.
    pub(super) fn worktree_pending_in(&self, project: &WorkbenchProjectId) -> bool {
        let navigation = &self.snapshot().navigation;
        self.pending_worktrees().any(|plan| {
            plan.project_id.as_ref() == Some(project)
                || plan
                    .source_workspace_id
                    .as_ref()
                    .and_then(|workspace_id| navigation.workspace(workspace_id))
                    .is_some_and(|workspace| workspace.project_id.as_ref() == Some(project))
        })
    }

    /// Whether an operation has to wait: the Worker runs no more of them at once, or the removal
    /// of a Workspace meets another operation that works from the same one.
    fn worktree_must_wait(&self, intent: &WorktreeIntent) -> bool {
        let removes = |intent: &WorktreeIntent| matches!(intent, WorktreeIntent::Remove { .. });
        let workspace = intent_workspace(intent);
        self.pending_worktrees().count() >= MAXIMUM_RUNNING_WORKTREE_MUTATIONS
            || self.pending_worktrees().any(|plan| {
                workspace.is_some()
                    && intent_workspace(&plan.intent) == workspace
                    && (removes(intent) || removes(&plan.intent))
            })
    }

    /// Every request is pure under this gate; the retained owner claims accepted work separately.
    pub fn execute_worktree_request(
        &mut self,
        grant: Option<&WorkbenchGrant>,
        request: WorkbenchWorktreeRequest,
        worker: Option<(WorkerId, NonZeroU64)>,
        owner_available: bool,
    ) -> WorkbenchWorktreeResult {
        let id = request.action.operation_id().clone();
        let permitted = grant.is_some_and(|grant| {
            grant.session_id == *self.session_id()
                && request.session_id == *self.session_id()
                && (matches!(request.action, WorkbenchWorktreeAction::Read { .. })
                    || (grant.mutate_navigation
                        && grant.associate_directory
                        && grant.create_terminal
                        && grant.close_terminal))
        });
        let outcome = if !permitted {
            WorkbenchWorktreeOutcome::Denied {}
        } else {
            self.worktree_action(request.action, worker, owner_available)
        };
        WorkbenchWorktreeResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            operation_id: id,
            outcome,
        }
    }

    fn worktree_action(
        &mut self,
        action: WorkbenchWorktreeAction,
        worker: Option<(WorkerId, NonZeroU64)>,
        owner_available: bool,
    ) -> WorkbenchWorktreeOutcome {
        let unavailable = |reason| WorkbenchWorktreeOutcome::Unavailable { reason };
        let id = action.operation_id().clone();
        if let Some(record) = self.worktrees.records.get(&id) {
            match &action {
                WorkbenchWorktreeAction::Start {
                    project_id, intent, ..
                } if *project_id != record.plan.project_id || *intent != record.plan.intent => {
                    return WorkbenchWorktreeOutcome::Conflict {};
                }
                WorkbenchWorktreeAction::Read { .. } | WorkbenchWorktreeAction::Start { .. } => {
                    return record.outcome();
                }
                WorkbenchWorktreeAction::Resume {
                    expected_attempt, ..
                } => {
                    if *expected_attempt != record.plan.attempt {
                        return WorkbenchWorktreeOutcome::Conflict {};
                    }
                    if !matches!(
                        record.status,
                        WorktreeOperationStatus::Failed {
                            resumable: true,
                            ..
                        }
                    ) {
                        return record.outcome();
                    }
                }
            }
        } else if !matches!(action, WorkbenchWorktreeAction::Start { .. }) {
            return WorkbenchWorktreeOutcome::NotFound {};
        } else if self.worktrees.records.gave_way(&id) {
            return WorkbenchWorktreeOutcome::Conflict {};
        }
        if self.retired || !owner_available {
            return unavailable(WorktreeAdmissionFailure::ServiceUnavailable);
        }
        let must_wait = match &action {
            WorkbenchWorktreeAction::Start { intent, .. } => self.worktree_must_wait(intent),
            WorkbenchWorktreeAction::Resume { .. } => self
                .worktrees
                .records
                .get(&id)
                .is_some_and(|record| self.worktree_must_wait(&record.plan.intent)),
            WorkbenchWorktreeAction::Read { .. } => false,
        };
        if must_wait || self.workspace_group_close_active() {
            return unavailable(WorktreeAdmissionFailure::Busy);
        }
        let Some((worker_id, generation)) = worker else {
            return unavailable(WorktreeAdmissionFailure::WorkerUnavailable);
        };
        match action {
            WorkbenchWorktreeAction::Start {
                project_id, intent, ..
            } => {
                if !self.worktrees.records.has_room() {
                    return unavailable(WorktreeAdmissionFailure::Capacity);
                }
                let Some((source, source_workspace_id)) =
                    self.worktree_source(&project_id, &intent, &worker_id)
                else {
                    return unavailable(WorktreeAdmissionFailure::SourceUnavailable);
                };
                if self.removal_holds_unsaved(&intent) {
                    return unavailable(WorktreeAdmissionFailure::Busy);
                }
                let close_hold = self.take_over_worktree_close(&intent);
                let phase = initial_phase(&intent);
                let progress = WorktreeProgress {
                    path: match &intent {
                        WorktreeIntent::Create { path, .. } => path.clone(),
                        WorktreeIntent::Remove { .. } | WorktreeIntent::Delete { .. } => {
                            Some(source.path.clone())
                        }
                        WorktreeIntent::Open { .. } => None,
                    },
                    checkout: None,
                    workspace: match &intent {
                        WorktreeIntent::Remove { workspace_id, .. } => match &close_hold {
                            Some(close_request_id) => WorktreeWorkspaceDisposition::Closing {
                                workspace_id: workspace_id.clone(),
                                close_request_id: close_request_id.clone(),
                            },
                            None => WorktreeWorkspaceDisposition::Open {
                                workspace_id: workspace_id.clone(),
                            },
                        },
                        WorktreeIntent::Create { .. }
                        | WorktreeIntent::Open { .. }
                        | WorktreeIntent::Delete { .. } => {
                            WorktreeWorkspaceDisposition::Unassociated {}
                        }
                    },
                    git_effect: WorktreeGitEffect::None,
                    files: None,
                    repository: None,
                    restoration: None,
                };
                let plan = WorktreeOperationPlan {
                    operation_id: id.clone(),
                    project_id,
                    intent,
                    source,
                    source_workspace_id,
                    worker_generation: generation,
                    attempt: 1,
                    phase,
                    progress: progress.clone(),
                    removal_complete: false,
                    removed_branch: None,
                    together: WorktreeTogether::default(),
                };
                let record = Record {
                    plan,
                    status: WorktreeOperationStatus::Pending { phase, progress },
                    claimed: false,
                    close_hold,
                };
                let outcome = record.outcome();
                self.worktrees.records.insert(id, record);
                outcome
            }
            WorkbenchWorktreeAction::Resume { .. } => {
                if self
                    .worktrees
                    .records
                    .get(&id)
                    .is_some_and(|record| self.removal_holds_unsaved(&record.plan.intent))
                {
                    return unavailable(WorktreeAdmissionFailure::Busy);
                }
                let Some(record) = self.worktrees.records.get_mut(&id) else {
                    return WorkbenchWorktreeOutcome::NotFound {};
                };
                // The same Worker, started again, carries on: each step can be taken once more.
                if record.plan.source.worker_id != worker_id {
                    return unavailable(WorktreeAdmissionFailure::WorkerUnavailable);
                }
                if record.plan.attempt
                    >= orchbee_workbench_protocol::MAXIMUM_WORKTREE_OPERATION_ATTEMPTS
                {
                    return unavailable(WorktreeAdmissionFailure::Capacity);
                }
                let WorktreeOperationStatus::Failed { progress, .. } = &record.status else {
                    return record.outcome();
                };
                record.plan.progress = progress.clone();
                record.plan.phase = if record.plan.removal_complete {
                    WorktreeOperationPhase::Removing
                } else {
                    initial_phase(&record.plan.intent)
                };
                record.plan.worker_generation = generation;
                record.plan.progress.restoration = None;
                record.plan.attempt += 1;
                record.claimed = false;
                record.status = WorktreeOperationStatus::Pending {
                    phase: record.plan.phase,
                    progress: record.plan.progress.clone(),
                };
                record.outcome()
            }
            WorkbenchWorktreeAction::Read { .. } => WorkbenchWorktreeOutcome::NotFound {},
        }
    }

    fn worktree_source(
        &self,
        project_id: &Option<WorkbenchProjectId>,
        intent: &WorktreeIntent,
        worker_id: &WorkerId,
    ) -> Option<(WorktreeSourceTarget, Option<WorkbenchWorkspaceId>)> {
        if project_id
            .as_ref()
            .is_some_and(|id| self.snapshot().navigation.project(id).is_none())
        {
            return None;
        }
        let folder = |path: &WorkbenchDirectoryPath| {
            Some((
                WorktreeSourceTarget {
                    directory_id: None,
                    worker_id: worker_id.clone(),
                    path: path.clone(),
                },
                None,
            ))
        };
        let (workspace_id, stands_in) = match intent {
            WorktreeIntent::Create { source, .. } | WorktreeIntent::Open { source, .. } => {
                match source {
                    WorktreeSource::Workspace { workspace_id } => (workspace_id, None),
                    WorktreeSource::WorkspaceDirectory { workspace_id, path } => {
                        (workspace_id, Some(path))
                    }
                    WorktreeSource::Directory { path } => return folder(path),
                }
            }
            WorktreeIntent::Remove { workspace_id, .. } => (workspace_id, None),
            WorktreeIntent::Delete { path, .. } => return folder(path),
        };
        let workspace = self.snapshot().navigation.workspace(workspace_id)?;
        if self.open_close_fences_context(&workspace.terminal_context_id)
            && !(matches!(intent, WorktreeIntent::Remove { .. })
                && self.failed_removal_close(workspace_id).is_some())
        {
            return None;
        }
        if let Some(path) = stands_in {
            let target = self.workspace_directory_source(workspace_id, path, worker_id)?;
            return Some((target, Some(workspace_id.clone())));
        }
        let directory = self
            .snapshot()
            .navigation
            .workspace_directory(workspace_id)?;
        (directory.worker_id == *worker_id).then(|| {
            (
                WorktreeSourceTarget {
                    directory_id: Some(directory.directory_id.clone()),
                    path: directory.path.clone(),
                    worker_id: directory.worker_id.clone(),
                },
                Some(workspace_id.clone()),
            )
        })
    }

    /// The directory a Workspace's first terminal stands in, on the Worker of its own directory.
    /// It carries no Directory identity, so a later `cd` never turns it into another source.
    pub(super) fn workspace_directory_source(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
        path: &orchbee_workbench_protocol::WorkbenchDirectoryPath,
        worker_id: &WorkerId,
    ) -> Option<WorktreeSourceTarget> {
        self.snapshot()
            .navigation
            .workspace_directory(workspace_id)
            .is_none_or(|directory| directory.worker_id == *worker_id)
            .then(|| WorktreeSourceTarget {
                directory_id: None,
                path: path.clone(),
                worker_id: worker_id.clone(),
            })
    }

    /// The Close that a failed removal of `workspace_id` left open. The Workspace waits in it until
    /// the person closes it without its worktree or removes both once more.
    pub(super) fn failed_removal_close(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> Option<&WorkbenchRequestId> {
        self.worktrees
            .records
            .iter()
            .filter(|record| {
                record.plan.source_workspace_id.as_ref() == Some(workspace_id)
                    && matches!(record.status, WorktreeOperationStatus::Failed { .. })
            })
            .find_map(|record| record.close_hold.as_ref())
    }

    /// Moves the Close that an earlier removal of the same Workspace left open to a new one, which
    /// carries on from there. The earlier operation cannot be resumed any more.
    fn take_over_worktree_close(&mut self, intent: &WorktreeIntent) -> Option<WorkbenchRequestId> {
        let WorktreeIntent::Remove { workspace_id, .. } = intent else {
            return None;
        };
        let close = self.failed_removal_close(workspace_id)?.clone();
        for record in self.worktrees.records.iter_mut() {
            if record.close_hold.as_ref() == Some(&close)
                && let WorktreeOperationStatus::Failed { resumable, .. } = &mut record.status
            {
                *resumable = false;
                record.close_hold = None;
            }
        }
        Some(close)
    }

    pub fn claim_worktree_operation(&mut self) -> Option<WorktreeOperationPlan> {
        let record = self.worktrees.records.iter_mut().find(|record| {
            !record.claimed && matches!(record.status, WorktreeOperationStatus::Pending { .. })
        })?;
        record.claimed = true;
        Some(record.plan.clone())
    }

    /// Lets the operation go on with the Worker's next generation after the one it ran on ended.
    pub fn continue_worktree_operation(
        &mut self,
        plan: &mut WorktreeOperationPlan,
        generation: NonZeroU64,
    ) -> bool {
        let Some(record) = self.worktrees.records.get_mut(&plan.operation_id) else {
            return false;
        };
        if !record.matches_attempt(plan) {
            return false;
        }
        record.plan.worker_generation = generation;
        plan.worker_generation = generation;
        true
    }

    /// An attempt token cannot settle a newer retry or alter a terminal receipt.
    pub fn publish_worktree_operation(
        &mut self,
        plan: &WorktreeOperationPlan,
        status: WorktreeOperationStatus,
    ) -> bool {
        let Some(record) = self.worktrees.records.get_mut(&plan.operation_id) else {
            return false;
        };
        if record.plan.project_id != plan.project_id
            || record.plan.intent != plan.intent
            || record.plan.source != plan.source
            || record.plan.source_workspace_id != plan.source_workspace_id
            || record.plan.worker_generation != plan.worker_generation
        {
            return false;
        }
        if record.plan.attempt != plan.attempt
            || !record.claimed
            || !matches!(record.status, WorktreeOperationStatus::Pending { .. })
        {
            return false;
        }
        let WorktreeOperationStatus::Pending { phase, .. } = &record.status else {
            return false;
        };
        let valid_transition = match &status {
            WorktreeOperationStatus::Pending { phase: next, .. } => {
                phase == next
                    || matches!(
                        (phase, next),
                        (
                            WorktreeOperationPhase::ObservingSource,
                            WorktreeOperationPhase::Creating | WorktreeOperationPhase::Opening
                        ) | (
                            WorktreeOperationPhase::Creating | WorktreeOperationPhase::Opening,
                            WorktreeOperationPhase::Attaching
                        ) | (
                            WorktreeOperationPhase::InspectingRemove,
                            WorktreeOperationPhase::Closing | WorktreeOperationPhase::Removing
                        ) | (
                            WorktreeOperationPhase::Closing,
                            WorktreeOperationPhase::Removing
                        )
                    )
            }
            WorktreeOperationStatus::Opened { .. } => *phase == WorktreeOperationPhase::Attaching,
            WorktreeOperationStatus::Removed { .. } | WorktreeOperationStatus::Deleted { .. } => {
                *phase == WorktreeOperationPhase::Removing
            }
            WorktreeOperationStatus::Failed { .. } => true,
        };
        if !valid_transition {
            return false;
        }
        let result = WorkbenchWorktreeResult {
            protocol_version: ProtocolVersion,
            request_id: plan.operation_id.clone(),
            operation_id: plan.operation_id.clone(),
            outcome: WorkbenchWorktreeOutcome::Available {
                project_id: plan.project_id.clone(),
                attempt: plan.attempt,
                status: Box::new(status.clone()),
            },
        };
        if result.validate().is_err() {
            return false;
        }
        record.status = status;
        record.plan.together.clone_from(&plan.together);
        let event = match (&plan.intent, &record.status) {
            (
                WorktreeIntent::Create { .. },
                WorktreeOperationStatus::Opened { workspace_id, .. },
            ) => Some((
                orchbee_workbench_protocol::SemanticEventKind::WorktreeCreated,
                Some(workspace_id.clone()),
            )),
            (WorktreeIntent::Open { .. }, WorktreeOperationStatus::Opened { workspace_id, .. }) => {
                Some((
                    orchbee_workbench_protocol::SemanticEventKind::WorktreeOpened,
                    Some(workspace_id.clone()),
                ))
            }
            (_, WorktreeOperationStatus::Removed { workspace_id, .. }) => Some((
                orchbee_workbench_protocol::SemanticEventKind::WorktreeRemoved,
                Some(workspace_id.clone()),
            )),
            // This observer is scoped to one Worktree intent and its corresponding progress or retained receipt.
            _ => None,
        };
        if let Some((kind, workspace)) = event {
            // An event never names the branch outcome, which a Client without
            // `worktree-branch-removal` would refuse, nor the worktrees of several repositories,
            // which one without `worktree-sets` would; the operation's own result carries them.
            let mut result = result;
            if let WorkbenchWorktreeOutcome::Available { status, .. } = &mut result.outcome {
                without_worktree_sets(status);
                if let WorktreeOperationStatus::Removed { branch, .. } = status.as_mut() {
                    *branch = None;
                }
            }
            self.event_journal().publish(
                self.snapshot().revision,
                workspace,
                kind,
                orchbee_workbench_protocol::SemanticEventData::Worktree {
                    result: Box::new(result),
                },
            );
        }
        true
    }

    /// Called before releasing the same Session guard that admitted this exact Close.
    pub fn hold_worktree_close(
        &mut self,
        plan: &WorktreeOperationPlan,
        close: &WorkbenchRequestId,
    ) -> bool {
        let WorktreeIntent::Remove { workspace_id, .. } = &plan.intent else {
            return false;
        };
        if !self.terminal_close_matches_workspace(close, workspace_id) {
            return false;
        }
        let Some(record) = self.worktrees.records.get_mut(&plan.operation_id) else {
            return false;
        };
        if !record.matches_attempt(plan)
            || record.plan.removal_complete
            || record.close_hold.as_ref().is_some_and(|held| held != close)
        {
            return false;
        }
        record.close_hold = Some(close.clone());
        true
    }

    pub(super) fn worktree_holds_close(&self, close: &WorkbenchRequestId) -> bool {
        self.worktrees
            .records
            .iter()
            .any(|record| record.close_hold.as_ref() == Some(close))
    }

    pub(super) fn worktree_close_join_allowed(&self, close: &WorkbenchRequestId) -> bool {
        self.worktrees.records.iter().all(|record| {
            record.close_hold.as_ref() != Some(close)
                || matches!(record.status, WorktreeOperationStatus::Failed { .. })
        })
    }

    /// A committed explicit Workspace Close can release a failed operation's hold without Git.
    pub(super) fn release_failed_worktree_close(&mut self, close: &WorkbenchRequestId) {
        for record in self.worktrees.records.iter_mut() {
            if record.close_hold.as_ref() == Some(close)
                && matches!(record.status, WorktreeOperationStatus::Failed { .. })
            {
                record.close_hold = None;
            }
        }
    }

    pub fn worktree_close_quiesced(
        &self,
        plan: &WorktreeOperationPlan,
        close: &WorkbenchRequestId,
    ) -> bool {
        let Some(record) = self.worktrees.records.get(&plan.operation_id) else {
            return false;
        };
        record.matches_attempt(plan)
            && record.close_hold.as_ref() == Some(close)
            && self.terminal_close_publication_ready(close)
    }

    /// The retained driver supplies known successful Git completion; never inferred from a failed job.
    pub fn complete_worktree_removal(
        &mut self,
        plan: &mut WorktreeOperationPlan,
        branch: Option<orchbee_workbench_protocol::WorktreeBranchOutcome>,
    ) -> bool {
        let Some(record) = self.worktrees.records.get_mut(&plan.operation_id) else {
            return false;
        };
        if !record.matches_attempt(plan)
            || plan.intent.removal().is_none()
            || !matches!(
                record.status,
                WorktreeOperationStatus::Pending {
                    phase: WorktreeOperationPhase::Removing,
                    ..
                }
            )
        {
            return false;
        }
        record.plan.removal_complete = true;
        record.plan.removed_branch.clone_from(&branch);
        record.plan.together.clone_from(&plan.together);
        record.close_hold = None;
        plan.removal_complete = true;
        plan.removed_branch = branch;
        true
    }

    pub fn worktree_source_matches(&self, plan: &WorktreeOperationPlan) -> bool {
        if self.retired {
            return false;
        }
        if matches!(
            plan.progress.workspace,
            WorktreeWorkspaceDisposition::Closed { .. }
        ) {
            return true;
        }
        self.worktree_source(&plan.project_id, &plan.intent, &plan.source.worker_id)
            .is_some_and(|(directory, workspace)| {
                directory == plan.source && workspace == plan.source_workspace_id
            })
    }

    pub fn worktree_workspace_available(&self, workspace_id: &WorkbenchWorkspaceId) -> bool {
        self.snapshot()
            .navigation
            .workspace(workspace_id)
            .is_some_and(|workspace| {
                !self.open_close_fences_context(&workspace.terminal_context_id)
            })
    }

    /// Whether `intent` removes a Workspace holding a file content some Client has unsaved changes
    /// for.
    fn removal_holds_unsaved(&self, intent: &WorktreeIntent) -> bool {
        matches!(intent, WorktreeIntent::Remove { workspace_id, .. }
            if self.workspace_holds_unsaved(workspace_id))
    }

    /// Whether a pending removal closes `workspace_id`.
    pub(super) fn worktree_removal_closes(&self, workspace_id: &WorkbenchWorkspaceId) -> bool {
        self.pending_worktrees().any(|plan| {
            matches!(&plan.intent, WorktreeIntent::Remove { workspace_id: removed, .. }
                if removed == workspace_id)
        })
    }

    /// Whether a pending removal deletes the folder at `path` with its checkout.
    pub fn worktree_removal_deletes(&self, path: &WorkbenchDirectoryPath) -> bool {
        self.worktrees.records.iter().any(|record| {
            record.plan.intent.removal().is_some()
                && matches!(&record.status, WorktreeOperationStatus::Pending { progress, .. }
                if progress.path.as_ref().is_some_and(|checkout| {
                    directory_spelling_within(path.as_str(), checkout.as_str())
                }))
        })
    }
}
/// Leaves `status` what a Client without `worktree-sets` decodes: one worktree, and for a refusal
/// that such a Client has no name for, Git's own.
pub fn without_worktree_sets(status: &mut WorktreeOperationStatus) {
    let earlier = |failure: &mut WorktreeOperationFailure| {
        let words = match failure {
            WorktreeOperationFailure::BranchCheckedOut { path } => format!(
                "fatal: the branch is already used by worktree at '{}'\n",
                path.as_str()
            ),
            WorktreeOperationFailure::FolderTaken { path } => {
                format!("fatal: '{}' already exists\n", path.as_str())
            }
            _ => return,
        };
        let mut diagnostics = words.into_bytes();
        diagnostics.truncate(MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES);
        *failure = WorktreeOperationFailure::Git {
            stage: WorktreeGitStage::Mutate,
            error: WorktreeGitError::GitFailed,
            status: Some(128),
            diagnostics,
        };
    };
    let progress = match status {
        WorktreeOperationStatus::Opened { members, .. } => return members.clear(),
        WorktreeOperationStatus::Removed {
            members,
            folder_kept,
            ..
        } => {
            members.clear();
            *folder_kept = false;
            return;
        }
        // Only a Client with `worktree-sets` starts a `Delete`, and no other knows its operation.
        WorktreeOperationStatus::Deleted { .. } => return,
        WorktreeOperationStatus::Failed {
            reason, progress, ..
        } => {
            earlier(reason);
            progress
        }
        WorktreeOperationStatus::Pending { progress, .. } => progress,
    };
    progress.repository = None;
    if let Some(failure) = progress
        .restoration
        .as_mut()
        .and_then(|restoration| restoration.failure.as_mut())
    {
        earlier(failure);
    }
}

impl Record {
    fn matches_attempt(&self, plan: &WorktreeOperationPlan) -> bool {
        self.claimed
            && matches!(self.status, WorktreeOperationStatus::Pending { .. })
            && self.plan.operation_id == plan.operation_id
            && self.plan.attempt == plan.attempt
            && self.plan.project_id == plan.project_id
            && self.plan.intent == plan.intent
            && self.plan.source == plan.source
            && self.plan.source_workspace_id == plan.source_workspace_id
            && self.plan.worker_generation == plan.worker_generation
    }
    fn outcome(&self) -> WorkbenchWorktreeOutcome {
        WorkbenchWorktreeOutcome::Available {
            project_id: self.plan.project_id.clone(),
            attempt: self.plan.attempt,
            status: Box::new(self.status.clone()),
        }
    }
}
/// The Workspace an operation works from, which a removal takes away.
fn intent_workspace(intent: &WorktreeIntent) -> Option<&WorkbenchWorkspaceId> {
    match intent {
        WorktreeIntent::Create { source, .. } | WorktreeIntent::Open { source, .. } => match source
        {
            WorktreeSource::Workspace { workspace_id }
            | WorktreeSource::WorkspaceDirectory { workspace_id, .. } => Some(workspace_id),
            WorktreeSource::Directory { .. } => None,
        },
        WorktreeIntent::Remove { workspace_id, .. } => Some(workspace_id),
        WorktreeIntent::Delete { .. } => None,
    }
}
fn initial_phase(intent: &WorktreeIntent) -> WorktreeOperationPhase {
    match intent {
        WorktreeIntent::Create { .. } => WorktreeOperationPhase::ObservingSource,
        WorktreeIntent::Open { .. } => WorktreeOperationPhase::ObservingSource,
        WorktreeIntent::Remove { .. } | WorktreeIntent::Delete { .. } => {
            WorktreeOperationPhase::InspectingRemove
        }
    }
}
