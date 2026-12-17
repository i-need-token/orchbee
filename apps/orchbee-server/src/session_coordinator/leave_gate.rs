//! A request that unloads pages meets its leave gate under the Session gate, in the same hold as
//! its admission, so its scope and revision cannot change between the look and the commit. Its
//! refusal while pages wait for their checks retains nothing, and a request whose checks passed
//! runs at the revision current then.

use super::SessionCoordinator;
use crate::page_registry::LeaveGate;
use orchbee_workbench_protocol::{
    ProtocolVersion, TabSetCloseAction, TabSetCloseOutcome, TabSetCloseRejection, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchCommandResult, WorkbenchRejectionReason, WorkbenchRequest,
    WorkbenchRevision, WorkbenchTabSetCloseRequest, WorkbenchTabSetCloseResult,
    WorkbenchWorkspaceGroupCloseRequest, WorkbenchWorkspaceGroupCloseResult,
    WorkbenchWorktreeOutcome, WorkbenchWorktreeRequest, WorkbenchWorktreeResult,
    WorkspaceGroupCloseOutcome, WorkspaceGroupCloseUnavailable, WorktreeAdmissionFailure,
};

impl SessionCoordinator {
    /// Whether `request` may leave the pages it unloads now; `gate` keeps those still to check.
    pub(crate) fn leaves(&self, request: &WorkbenchRequest, gate: &mut LeaveGate) -> bool {
        self.workbench
            .as_ref()
            .is_none_or(|workbench| gate.admits(workbench.leaving_pages(request)))
    }

    /// Whether the command `command` may leave the pages it unloads now.
    pub(crate) fn command_leaves(&self, command: &WorkbenchCommand, gate: &mut LeaveGate) -> bool {
        self.leaves(&WorkbenchRequest::Command(command.clone()), gate)
    }

    /// A command whose leave checks passed runs at the revision current now: its Client's revision
    /// was compared when it came.
    pub(crate) fn continue_command(&self, command: &mut WorkbenchCommand, gate: &LeaveGate) {
        if gate.continuing()
            && let Some(revision) = self.workbench_revision()
        {
            command.expected_revision = revision;
        }
    }

    /// A Tab set Start whose leave checks passed runs at the revision current now.
    pub(crate) fn continue_tab_set(
        &self,
        request: &mut WorkbenchTabSetCloseRequest,
        gate: &LeaveGate,
    ) {
        if gate.continuing()
            && let Some(revision) = self.workbench_revision()
            && let TabSetCloseAction::Start {
                expected_revision, ..
            } = &mut request.action
        {
            *expected_revision = revision;
        }
    }
}

/// The answer to `command` while a page it unloads asks before it is left.
pub(crate) fn command_page_unsaved(
    command: &WorkbenchCommand,
    revision: WorkbenchRevision,
) -> WorkbenchCommandResult {
    WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: command.request_id.clone(),
        outcome: WorkbenchCommandOutcome::Rejected {
            revision,
            reason: WorkbenchRejectionReason::PageUnsaved,
        },
    }
}

/// The answer to a Tab set Start while a page of its members asks before it is left.
pub(crate) fn tab_set_page_unsaved(
    request: &WorkbenchTabSetCloseRequest,
    revision: WorkbenchRevision,
) -> WorkbenchTabSetCloseResult {
    WorkbenchTabSetCloseResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        operation_id: request.action.operation_id().clone(),
        outcome: TabSetCloseOutcome::Rejected {
            revision,
            reason: TabSetCloseRejection::PageUnsaved,
        },
    }
}

/// The answer to a Workspace group Start while a page of its members asks before it is left.
pub(crate) fn group_page_unsaved(
    request: &WorkbenchWorkspaceGroupCloseRequest,
) -> WorkbenchWorkspaceGroupCloseResult {
    WorkbenchWorkspaceGroupCloseResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        operation_id: request.action.operation_id().clone(),
        outcome: WorkspaceGroupCloseOutcome::Unavailable {
            reason: WorkspaceGroupCloseUnavailable::PageUnsaved,
        },
    }
}

/// The answer to a Worktree removal while a page of its Workspace asks before it is left.
pub(crate) fn worktree_page_unsaved(request: &WorkbenchWorktreeRequest) -> WorkbenchWorktreeResult {
    WorkbenchWorktreeResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        operation_id: request.action.operation_id().clone(),
        outcome: WorkbenchWorktreeOutcome::Unavailable {
            reason: WorktreeAdmissionFailure::PageUnsaved,
        },
    }
}
