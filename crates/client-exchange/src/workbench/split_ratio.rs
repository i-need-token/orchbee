//! One canonical mutation; lost or mismatched replies never trigger replay.
use crate::time::Instant;
use crate::{Exchange, ExchangeAttempt, Exchanges};
pub use orchbee_workbench_protocol::exchange::SplitRatioFailure;
use orchbee_workbench_protocol::{
    ClientViewControlReason as Reason, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchRejectionReason, WorkbenchRequest, WorkbenchResponse, WorkbenchRevision,
    read_workbench_response, write_workbench_request,
};

impl<X: Exchange> Exchanges<X> {
    pub fn set_split_ratio(
        &mut self,
        command: WorkbenchCommand,
        deadline: Instant,
    ) -> Result<WorkbenchRevision, SplitRatioFailure> {
        let before = |reason| SplitRatioFailure {
            may_have_committed: false,
            reason,
        };
        let WorkbenchAction::SplitRatioSet {
            previous_ratio,
            ratio,
            ..
        } = &command.action
        else {
            return Err(before(Reason::Unsupported));
        };
        let changed = ratio != previous_ratio;
        let expected = if changed {
            command.expected_revision.value().checked_add(1)
        } else {
            Some(command.expected_revision.value())
        };
        let mut frame = Vec::new();
        write_workbench_request(&mut frame, &WorkbenchRequest::Command(command.clone()))
            .map_err(|_| before(Reason::TargetUnavailable))?;
        let deadline = self
            .submission_deadline_before(deadline)
            .map_err(|_| before(Reason::Expired))?;
        if !self.connection.is_connected() {
            return Err(before(Reason::ClientDisconnected));
        }
        let attempt = self
            .connection
            .exchange_once(deadline, &frame, |io| read_workbench_response(io));
        let keep_connection = self.keep_connection_after_attempt(&attempt);
        match attempt {
            ExchangeAttempt::Result(WorkbenchResponse::Command(result))
                if result.request_id == command.request_id =>
            {
                match result.outcome {
                    WorkbenchCommandOutcome::SplitRatioConfigured { revision }
                        if changed && Some(revision.value()) == expected =>
                    {
                        return Ok(revision);
                    }
                    WorkbenchCommandOutcome::Unchanged { revision }
                        if !changed && Some(revision.value()) == expected =>
                    {
                        return Ok(revision);
                    }
                    WorkbenchCommandOutcome::Rejected { reason, .. } => {
                        let reason = match reason {
                            WorkbenchRejectionReason::RevisionMismatch
                            | WorkbenchRejectionReason::SessionMismatch => Reason::StaleView,
                            WorkbenchRejectionReason::ResourceLimit
                            | WorkbenchRejectionReason::RevisionExhausted
                            | WorkbenchRejectionReason::IdentityExhausted => Reason::Busy,
                            WorkbenchRejectionReason::ProjectUnavailable
                            | WorkbenchRejectionReason::WorkspaceUnavailable
                            | WorkbenchRejectionReason::WorkspaceMoveIndexOutOfBounds
                            | WorkbenchRejectionReason::WorkspaceMoveTargetInBlock
                            | WorkbenchRejectionReason::InvalidNavigationConfiguration
                            | WorkbenchRejectionReason::WorkspaceGroupCloseRequired
                            | WorkbenchRejectionReason::WorkspaceDirectoryUnavailable
                            | WorkbenchRejectionReason::WorkspaceDirectoryConflict
                            | WorkbenchRejectionReason::TerminalContextUnavailable
                            | WorkbenchRejectionReason::TabUnavailable
                            | WorkbenchRejectionReason::TabGroupUnavailable
                            | WorkbenchRejectionReason::TabMoveIndexOutOfBounds
                            | WorkbenchRejectionReason::TabMoveOrderConflict
                            | WorkbenchRejectionReason::PanelUnavailable
                            | WorkbenchRejectionReason::SplitUnavailable
                            | WorkbenchRejectionReason::RequestIdentityConflict
                            | WorkbenchRejectionReason::ConfirmationRequired
                            | WorkbenchRejectionReason::LaunchRequestTooLarge
                            | WorkbenchRejectionReason::SameTab
                            | WorkbenchRejectionReason::ContentUnavailable
                            | WorkbenchRejectionReason::AreaUnavailable
                            | WorkbenchRejectionReason::ContentUnsaved
                            | WorkbenchRejectionReason::LastDockedArea
                            | WorkbenchRejectionReason::PageUnsaved
                            | WorkbenchRejectionReason::ProfileUnavailable
                            | WorkbenchRejectionReason::ProfileInUse
                            | WorkbenchRejectionReason::ProfileNameTaken
                            | WorkbenchRejectionReason::UrlInvalid
                            | WorkbenchRejectionReason::AgentPagesDisabled => {
                                Reason::TargetUnavailable
                            }
                        };
                        return Err(before(reason));
                    }
                    WorkbenchCommandOutcome::Denied {} => return Err(before(Reason::Unsupported)),
                    WorkbenchCommandOutcome::Unavailable { .. } => {
                        return Err(before(Reason::Busy));
                    }
                    // This verifier is scoped to its original mutation; a different command receipt cannot prove its postconditions.
                    _ => {}
                }
            }
            ExchangeAttempt::NotSubmitted(_) => return Err(before(Reason::ClientDisconnected)),
            // This verifier is scoped to its original mutation; a different command receipt cannot prove its postconditions.
            _ => {}
        }
        if !keep_connection {
            self.connection.retire();
        }
        Err(SplitRatioFailure {
            may_have_committed: true,
            reason: Reason::ProjectionUnavailable,
        })
    }
}
