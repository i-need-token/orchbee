//! One correlated Worktree exchange. Only caller-driven reads follow an accepted operation.
use crate::local_client::{Exchange, ExchangeAttempt, Exchanges};
use orchbee_workbench_protocol::{
    WorkbenchRequest, WorkbenchResponse, WorkbenchWorktreeRequest, WorkbenchWorktreeResult,
    read_workbench_response, write_workbench_request,
};
use std::time::Instant;
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorktreeExchangeError {
    /// False proves no transport handoff; true means the request may have been accepted.
    pub submitted: bool,
    pub reason: &'static str,
}
impl<X: Exchange> Exchanges<X> {
    pub fn submit_worktree_operation(
        &mut self,
        request: WorkbenchWorktreeRequest,
        deadline: Instant,
    ) -> Result<WorkbenchWorktreeResult, WorktreeExchangeError> {
        let not_submitted = |reason| WorktreeExchangeError {
            submitted: false,
            reason,
        };
        if !self.connection.is_connected() {
            return Err(not_submitted("session-unavailable"));
        }
        let request_id = request.request_id.clone();
        let operation_id = request.action.operation_id().clone();
        let mut frame = Vec::new();
        write_workbench_request(
            &mut frame,
            &WorkbenchRequest::WorktreeOperation(request.clone()),
        )
        .map_err(|_| not_submitted("request-encoding"))?;
        let deadline = self
            .submission_deadline_before(deadline)
            .map_err(|_| not_submitted("request-deadline"))?;
        if !self.connection.is_connected() {
            return Err(not_submitted("session-unavailable"));
        }
        let attempt = self
            .connection
            .exchange_once(deadline, &frame, |io| read_workbench_response(io));
        let reason = match attempt {
            ExchangeAttempt::Result(WorkbenchResponse::WorktreeOperation(result))
                if result.request_id == request_id
                    && result.operation_id == operation_id
                    && request.action.admits(&result.outcome) =>
            {
                return Ok(result);
            }
            ExchangeAttempt::Result(_) => "response-correlation",
            ExchangeAttempt::NotSubmitted(_) => return Err(not_submitted("request-not-submitted")),
            ExchangeAttempt::WriteFailed(error) => {
                self.forget_connection_after_unknown(Some(&error));
                return Err(WorktreeExchangeError {
                    submitted: true,
                    reason: "request-write",
                });
            }
            ExchangeAttempt::ReadFailed(_) => "response-read",
            ExchangeAttempt::ReadDeadline(_) => "response-deadline",
        };
        self.connection.retire();
        Err(WorktreeExchangeError {
            submitted: true,
            reason,
        })
    }
}
