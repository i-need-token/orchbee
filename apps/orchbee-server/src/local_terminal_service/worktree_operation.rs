//! Local transport and retained continuation for canonical Worktree operations.
use super::LocalTerminalService;
use crate::page_registry::LeaveGate;
use crate::session_coordinator::worktree_page_unsaved;
use orchbee_server::WorkbenchGrant;
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchRequest, WorkbenchWorktreeAction, WorkbenchWorktreeOutcome,
    WorkbenchWorktreeRequest, WorkbenchWorktreeResult, WorktreeAdmissionFailure,
};
use std::sync::Arc;
use std::{io, time::Instant};
mod driver;

impl LocalTerminalService {
    /// Answers a Worktree request. With `leave`, a removal first meets the leave gate of its
    /// Workspace's pages, under the same Session gate as its admission.
    pub(crate) fn execute_worktree_operation(
        self: &Arc<Self>,
        request: WorkbenchWorktreeRequest,
        leave: Option<&mut LeaveGate>,
    ) -> WorkbenchWorktreeResult {
        let unavailable = |reason| WorkbenchWorktreeResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            operation_id: request.action.operation_id().clone(),
            outcome: WorkbenchWorktreeOutcome::Unavailable { reason },
        };
        match self.workbench_session_matches(&request.session_id) {
            Some(true) => {}
            Some(false) => {
                return WorkbenchWorktreeResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    operation_id: request.action.operation_id().clone(),
                    outcome: WorkbenchWorktreeOutcome::Denied {},
                };
            }
            None => return unavailable(WorktreeAdmissionFailure::ServiceUnavailable),
        }
        let mutating = !matches!(request.action, WorkbenchWorktreeAction::Read { .. });
        if mutating && self.worktree_maintenance.ensure(self).is_err() {
            return unavailable(WorktreeAdmissionFailure::ServiceUnavailable);
        }
        let result = {
            let Ok(workers) = self.workers.lock() else {
                return unavailable(WorktreeAdmissionFailure::ServiceUnavailable);
            };
            let Ok(mut coordinator) = self.coordinator.lock() else {
                return unavailable(WorktreeAdmissionFailure::ServiceUnavailable);
            };
            if let Some(leave) = leave
                && !coordinator.leaves(&WorkbenchRequest::WorktreeOperation(request.clone()), leave)
            {
                return worktree_page_unsaved(&request);
            }
            let Some(authority) = coordinator.worktree_authority() else {
                return unavailable(WorktreeAdmissionFailure::ServiceUnavailable);
            };
            let worker = super::worker_identity(workers.request_handle().as_ref());
            let grant = WorkbenchGrant::manage_navigation_and_terminal_create(
                authority.session_id().clone(),
            )
            .with_directory_association()
            .with_terminal_lifecycle();
            authority.execute_worktree_request(
                Some(&grant),
                request,
                worker,
                self.worktree_maintenance.available(),
            )
        };
        if mutating {
            self.worktree_maintenance.notify();
        }
        result
    }

    pub(crate) fn stop_worktrees_before(&self, deadline: Instant) -> io::Result<()> {
        self.worktree_maintenance.stop_before(deadline)
    }

    pub(super) fn worktree_turn(&self, stop: &std::sync::atomic::AtomicBool) {
        let claim = || {
            self.coordinator
                .lock()
                .ok()?
                .worktree_authority()?
                .claim_worktree_operation()
        };
        // One turn may answer several announcements, so it takes all that is left.
        while let Some(mut plan) = claim() {
            driver::run(self, &mut plan, stop);
        }
    }
}

#[cfg(all(test, windows))]
mod tests;
