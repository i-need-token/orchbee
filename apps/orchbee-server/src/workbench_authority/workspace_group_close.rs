//! Retained group admission and ordered child observations; no runtime or Git effects occur here.
use super::{
    WorkbenchAuthority, WorkbenchGrant, WorktreeSourceTarget,
    retained_operations::{RetainedOperation, RetainedOperations},
};
use orchbee_workbench_protocol::{
    MAXIMUM_WORKSPACE_GROUP_CLOSE_ATTEMPTS, MAXIMUM_WORKSPACE_GROUP_CLOSE_MEMBERS, ProtocolVersion,
    WorkbenchProjectId, WorkbenchRequestId, WorkbenchTerminalContextId,
    WorkbenchWorkspaceGroupCloseRequest, WorkbenchWorkspaceGroupCloseResult, WorkbenchWorkspaceId,
    WorkerId, Workspace, WorkspaceGroupCloseAction as Action, WorkspaceGroupCloseMember,
    WorkspaceGroupCloseOutcome as Outcome, WorkspaceGroupCloseStatus as Status,
    WorkspaceGroupCloseUnavailable as Unavailable,
};
use std::num::NonZeroU64;

/// Frozen canonical scope and compact child truth for the owned submitter.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkspaceGroupCloseMemberPlan {
    pub member: WorkspaceGroupCloseMember,
    pub context_id: WorkbenchTerminalContextId,
    pub directory: Option<WorktreeSourceTarget>,
}
/// One attempt token; publication re-proves immutable membership and generation.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkspaceGroupClosePlan {
    pub operation_id: WorkbenchRequestId,
    pub project_id: WorkbenchProjectId,
    pub worker: Option<(WorkerId, NonZeroU64)>,
    pub attempt: u32,
    pub members: Vec<WorkspaceGroupCloseMemberPlan>,
}
struct Record {
    plan: WorkspaceGroupClosePlan,
    status: Status,
    claimed: bool,
}
impl RetainedOperation for Record {
    fn may_give_way(&self) -> bool {
        !matches!(self.status, Status::Pending {})
    }
}
#[derive(Default)]
pub(super) struct WorkspaceGroupCloses {
    records: RetainedOperations<Record>,
}

impl WorkspaceGroupCloses {
    /// Whether the Server already took the operation `operation_id`, which no Start runs again.
    pub(super) fn holds(&self, operation_id: &WorkbenchRequestId) -> bool {
        self.records.admitted(operation_id)
    }
}

impl WorkbenchAuthority {
    pub(super) fn workspace_group_close_contains(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> bool {
        self.workspace_groups.records.iter().any(|record| {
            matches!(record.status, Status::Pending {})
                && record
                    .plan
                    .members
                    .iter()
                    .any(|member| &member.member.workspace_id == workspace_id)
        })
    }
    /// Admits only exact authorized scope; reads and equal starts remain pure under exhausted capacity.
    pub fn execute_workspace_group_close(
        &mut self,
        grant: Option<&WorkbenchGrant>,
        request: WorkbenchWorkspaceGroupCloseRequest,
        worker: Option<(WorkerId, NonZeroU64)>,
        owner_available: bool,
    ) -> WorkbenchWorkspaceGroupCloseResult {
        let operation_id = request.action.operation_id().clone();
        let outcome = if !grant.is_some_and(|grant| {
            grant.session_id == *self.session_id()
                && request.session_id == *self.session_id()
                && (matches!(request.action, Action::Read { .. }) || grant.close_terminal)
        }) {
            Outcome::Denied {}
        } else {
            self.workspace_group_action(request.action, worker, owner_available)
        };
        WorkbenchWorkspaceGroupCloseResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            operation_id,
            outcome,
        }
    }
    fn workspace_group_action(
        &mut self,
        action: Action,
        worker: Option<(WorkerId, NonZeroU64)>,
        owner_available: bool,
    ) -> Outcome {
        let id = action.operation_id().clone();
        if matches!(action, Action::Read { .. }) {
            return self
                .workspace_groups
                .records
                .get(&id)
                .map_or(Outcome::NotFound {}, Record::outcome);
        }
        if let Action::Start { project_id, .. } = &action {
            match self.workspace_groups.records.get(&id) {
                Some(record) if record.plan.project_id == *project_id => return record.outcome(),
                Some(_) => return Outcome::Conflict {},
                None if self.workspace_groups.records.gave_way(&id) => {
                    return Outcome::Conflict {};
                }
                None => {}
            }
        }
        let unavailable = |reason| Outcome::Unavailable { reason };
        if self.retired || !owner_available {
            return unavailable(Unavailable::ServiceUnavailable);
        }
        let project = match &action {
            Action::Start { project_id, .. } => Some(project_id),
            Action::Read { .. } | Action::Resume { .. } => self
                .workspace_groups
                .records
                .get(&id)
                .map(|record| &record.plan.project_id),
        };
        if self.workspace_group_close_active()
            || project.is_some_and(|project| self.worktree_pending_in(project))
        {
            return unavailable(Unavailable::Busy);
        }
        match action {
            Action::Start {
                operation_id,
                project_id,
                ..
            } => {
                if !self.workspace_groups.records.has_room() {
                    return unavailable(Unavailable::Capacity);
                }
                let navigation = &self.snapshot().navigation;
                if navigation.project(&project_id).is_none() {
                    return unavailable(Unavailable::SourceUnavailable);
                }
                let selection = match navigation.ordered_workspaces() {
                    Ok(ordered) => ordered
                        .into_iter()
                        .filter_map(|(_, workspace)| {
                            (workspace.project_id.as_ref() == Some(&project_id))
                                .then_some(workspace)
                        })
                        .collect::<Vec<_>>(),
                    Err(_) => return unavailable(Unavailable::ServiceUnavailable),
                };
                if selection.len() > MAXIMUM_WORKSPACE_GROUP_CLOSE_MEMBERS {
                    return unavailable(Unavailable::Capacity);
                }
                let mut members = vec![];
                for workspace in selection {
                    let workspace_id = workspace.workspace_id.clone();
                    // A member holding a file content some Client has unsaved changes for waits too.
                    if self.open_close_fences_context(&workspace.terminal_context_id)
                        || self.workspace_holds_unsaved(&workspace_id)
                    {
                        return unavailable(Unavailable::Busy);
                    }
                    let directory = self.workspace_directory_target(&workspace_id);
                    if directory.as_ref().is_some_and(|directory| {
                        !worker
                            .as_ref()
                            .is_some_and(|(id, _)| *id == directory.worker_id)
                    }) {
                        return unavailable(Unavailable::WorkerUnavailable);
                    }
                    members.push(WorkspaceGroupCloseMemberPlan {
                        member: WorkspaceGroupCloseMember {
                            workspace_id,
                            label: match orchbee_workbench_protocol::WorkbenchLabel::parse(
                                &workspace.label,
                            ) {
                                Ok(label) => label,
                                Err(_) => return unavailable(Unavailable::ServiceUnavailable),
                            },
                            close: None,
                        },
                        context_id: workspace.terminal_context_id.clone(),
                        directory,
                    });
                }
                let plan = WorkspaceGroupClosePlan {
                    operation_id: operation_id.clone(),
                    project_id,
                    worker,
                    attempt: 1,
                    members,
                };
                let record = Record {
                    plan,
                    status: Status::Pending {},
                    claimed: false,
                };
                let outcome = record.outcome();
                self.workspace_groups.records.insert(operation_id, record);
                outcome
            }
            Action::Resume {
                expected_attempt, ..
            } => {
                let Some(record) = self.workspace_groups.records.get_mut(&id) else {
                    return Outcome::NotFound {};
                };
                if record.plan.attempt != expected_attempt {
                    return unavailable(Unavailable::StaleAttempt);
                }
                if !matches!(
                    record.status,
                    Status::Failed {
                        resumable: true,
                        ..
                    }
                ) {
                    return unavailable(Unavailable::NotResumable);
                }
                if record.plan.attempt >= MAXIMUM_WORKSPACE_GROUP_CLOSE_ATTEMPTS {
                    return unavailable(Unavailable::AttemptExhausted);
                }
                if record.plan.worker != worker {
                    return unavailable(Unavailable::SourceChanged);
                }
                record.plan.attempt += 1;
                record.claimed = false;
                record.status = Status::Pending {};
                record.outcome()
            }
            Action::Read { .. } => unreachable!("read handled before admission"),
        }
    }
    /// Claims a single generation for the owned continuation; callers cannot start two submitters.
    pub fn claim_workspace_group_close(&mut self) -> Option<WorkspaceGroupClosePlan> {
        let record = self
            .workspace_groups
            .records
            .iter_mut()
            .find(|record| !record.claimed && matches!(record.status, Status::Pending {}))?;
        record.claimed = true;
        Some(record.plan.clone())
    }
    /// Publishes only monotone child identity and known Closed facts for the current claimed attempt.
    pub fn publish_workspace_group_close(
        &mut self,
        plan: &WorkspaceGroupClosePlan,
        status: Status,
    ) -> bool {
        let Some(record) = self.workspace_groups.records.get_mut(&plan.operation_id) else {
            return false;
        };
        if !record.claimed
            || !matches!(record.status, Status::Pending {})
            || !same_plan(&record.plan, plan)
        {
            return false;
        }
        for (old, new) in record.plan.members.iter().zip(&plan.members) {
            if let Some(old) = &old.member.close {
                let Some(new) = &new.member.close else {
                    return false;
                };
                if old.request_id != new.request_id
                    || old.observation.as_ref().is_some_and(|old_observation| {
                        new.observation.as_ref().is_none_or(|new_observation| {
                            old_observation.attempt_generation > new_observation.attempt_generation
                        })
                    })
                    || (old.is_closed() && old != new)
                {
                    return false;
                }
            }
        }
        let candidate = Record {
            plan: plan.clone(),
            status,
            claimed: true,
        };
        let result = WorkbenchWorkspaceGroupCloseResult {
            protocol_version: ProtocolVersion,
            request_id: plan.operation_id.clone(),
            operation_id: plan.operation_id.clone(),
            outcome: candidate.outcome(),
        };
        if result.validate().is_err() {
            return false;
        }
        *record = candidate;
        true
    }
    /// Proves the pending member token and canonical scope before the group may submit a child Close.
    pub(crate) fn workspace_group_member_matches(
        &self,
        operation_id: &WorkbenchRequestId,
        attempt: u32,
        index: usize,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> bool {
        let Some(record) = self.workspace_groups.records.get(operation_id) else {
            return false;
        };
        if !record.claimed
            || record.plan.attempt != attempt
            || !matches!(record.status, Status::Pending {})
        {
            return false;
        }
        let Some(member) = record.plan.members.get(index) else {
            return false;
        };
        if member.member.workspace_id != *workspace_id
            || member.member.close.is_some()
            || record.plan.members.iter().take(index).any(|member| {
                !member
                    .member
                    .close
                    .as_ref()
                    .is_some_and(|child| child.is_closed())
            })
        {
            return false;
        }
        self.snapshot()
            .navigation
            .workspace(workspace_id)
            .is_some_and(|workspace| {
                workspace.project_id.as_ref() == Some(&record.plan.project_id)
                    && workspace.terminal_context_id == member.context_id
            })
            && self.workspace_directory_target(workspace_id) == member.directory
    }
    /// The Terminal Context of every Area of Tabs of every member of a pending group, its members
    /// not yet reached included. A group that stops gives back the members it did not close.
    pub(super) fn workspace_group_removing_contexts(
        &self,
    ) -> impl Iterator<Item = &WorkbenchTerminalContextId> {
        let navigation = &self.snapshot().navigation;
        self.workspace_groups
            .records
            .iter()
            .filter(|record| matches!(record.status, Status::Pending {}))
            .flat_map(|record| &record.plan.members)
            .flat_map(move |member| {
                navigation
                    .workspace(&member.member.workspace_id)
                    .filter(|workspace| workspace.terminal_context_id == member.context_id)
                    .map_or_else(|| vec![&member.context_id], Workspace::terminal_contexts)
            })
    }
    pub(super) fn workspace_group_close_active(&self) -> bool {
        self.workspace_groups
            .records
            .iter()
            .any(|record| matches!(record.status, Status::Pending {}))
    }
}
impl Record {
    fn outcome(&self) -> Outcome {
        Outcome::Available {
            project_id: self.plan.project_id.clone(),
            attempt: self.plan.attempt,
            status: self.status.clone(),
            members: self
                .plan
                .members
                .iter()
                .map(|member| member.member.clone())
                .collect(),
        }
    }
}
fn same_plan(left: &WorkspaceGroupClosePlan, right: &WorkspaceGroupClosePlan) -> bool {
    left.operation_id == right.operation_id
        && left.project_id == right.project_id
        && left.worker == right.worker
        && left.attempt == right.attempt
        && left.members.len() == right.members.len()
        && left
            .members
            .iter()
            .zip(&right.members)
            .all(|(left, right)| {
                left.context_id == right.context_id
                    && left.directory == right.directory
                    && left.member.workspace_id == right.member.workspace_id
                    && left.member.label == right.member.label
            })
}
