//! One bounded `workbench.worktree-removal-facts` read, for a removal that asks with what it would
//! discard; a malformed or uncorrelated answer retires the connection.
use crate::time::Instant;
use crate::{Exchange, ExchangeAttempt, Exchanges};
use orchbee_workbench_protocol::{
    WorkbenchRequest, WorkbenchResponse, WorkbenchWireError, WorktreeRemovalFactsRequest,
    WorktreeRemovalFactsResult, read_workbench_response, write_workbench_request,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeRemovalFactsReadError {
    Unavailable,
    Encoding,
    Protocol,
    Transport,
    Timeout,
}

impl<X: Exchange> Exchanges<X> {
    /// Asks once, before `deadline`, what removing a Workspace's own checkout would discard. Send
    /// it only to a Session whose handshake answer listed `worktree-branch-removal`; the Server
    /// reads for up to six seconds, so `deadline` leaves it that long.
    pub fn worktree_removal_facts_before(
        &mut self,
        request: WorktreeRemovalFactsRequest,
        deadline: Instant,
    ) -> Result<WorktreeRemovalFactsResult, WorktreeRemovalFactsReadError> {
        let mut frame = Vec::new();
        write_workbench_request(
            &mut frame,
            &WorkbenchRequest::WorktreeRemovalFacts(request.clone()),
        )
        .map_err(|_| WorktreeRemovalFactsReadError::Encoding)?;
        let deadline = self
            .submission_deadline_before(deadline)
            .map_err(|_| WorktreeRemovalFactsReadError::Timeout)?;
        if !self.connection.is_connected() {
            return Err(WorktreeRemovalFactsReadError::Unavailable);
        }
        let attempt = self
            .connection
            .exchange_once(deadline, &frame, |io| read_workbench_response(io));
        let error = match attempt {
            ExchangeAttempt::Result(WorkbenchResponse::WorktreeRemovalFacts(result))
                if result.answers(&request) =>
            {
                return Ok(result);
            }
            ExchangeAttempt::Result(_)
            | ExchangeAttempt::ReadFailed(
                WorkbenchWireError::InvalidHeader | WorkbenchWireError::Contract(_),
            ) => WorktreeRemovalFactsReadError::Protocol,
            ExchangeAttempt::ReadDeadline(_) => WorktreeRemovalFactsReadError::Timeout,
            ExchangeAttempt::NotSubmitted(_)
            | ExchangeAttempt::ReadFailed(WorkbenchWireError::Io(_)) => {
                WorktreeRemovalFactsReadError::Transport
            }
            ExchangeAttempt::WriteFailed(error) => {
                self.forget_connection_after_unknown(Some(&error));
                return Err(WorktreeRemovalFactsReadError::Transport);
            }
        };
        self.connection.retire();
        Err(error)
    }
}
