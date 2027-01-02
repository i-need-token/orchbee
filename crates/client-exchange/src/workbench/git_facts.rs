//! Bounded one-shot reads of what Git knows before a worktree is made, opened or removed; a
//! malformed or uncorrelated answer retires the connection.
use crate::time::Instant;
use crate::{Exchange, ExchangeAttempt, Exchanges};
use orchbee_workbench_protocol::{
    RepositoriesRequest, RepositoriesResult, WorkbenchRequest, WorkbenchResponse,
    WorkbenchWireError, WorktreeRemovalFactsRequest, WorktreeRemovalFactsResult,
    read_workbench_response, write_workbench_request,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum GitFactsReadError {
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
    ) -> Result<WorktreeRemovalFactsResult, GitFactsReadError> {
        self.git_facts_before(
            &WorkbenchRequest::WorktreeRemovalFacts(request.clone()),
            deadline,
            |answer| match answer {
                WorkbenchResponse::WorktreeRemovalFacts(result) if result.answers(&request) => {
                    Some(result)
                }
                _ => None,
            },
        )
    }

    /// Asks once, before `deadline`, which repositories are in reach. Send it only to a Session
    /// whose handshake answer listed `worktree-sets`; the Server reads for up to six seconds, so
    /// `deadline` leaves it that long.
    pub fn repositories_before(
        &mut self,
        request: RepositoriesRequest,
        deadline: Instant,
    ) -> Result<RepositoriesResult, GitFactsReadError> {
        self.git_facts_before(
            &WorkbenchRequest::Repositories(request.clone()),
            deadline,
            |answer| match answer {
                WorkbenchResponse::Repositories(result) if result.answers(&request) => Some(result),
                _ => None,
            },
        )
    }

    fn git_facts_before<T>(
        &mut self,
        request: &WorkbenchRequest,
        deadline: Instant,
        correlated: impl FnOnce(WorkbenchResponse) -> Option<T>,
    ) -> Result<T, GitFactsReadError> {
        let mut frame = Vec::new();
        write_workbench_request(&mut frame, request).map_err(|_| GitFactsReadError::Encoding)?;
        let deadline = self
            .submission_deadline_before(deadline)
            .map_err(|_| GitFactsReadError::Timeout)?;
        if !self.connection.is_connected() {
            return Err(GitFactsReadError::Unavailable);
        }
        let attempt = self
            .connection
            .exchange_once(deadline, &frame, |io| read_workbench_response(io));
        let error = match attempt {
            ExchangeAttempt::Result(answer) => match correlated(answer) {
                Some(result) => return Ok(result),
                None => GitFactsReadError::Protocol,
            },
            ExchangeAttempt::ReadFailed(
                WorkbenchWireError::InvalidHeader | WorkbenchWireError::Contract(_),
            ) => GitFactsReadError::Protocol,
            ExchangeAttempt::ReadDeadline(_) => GitFactsReadError::Timeout,
            ExchangeAttempt::NotSubmitted(_)
            | ExchangeAttempt::ReadFailed(WorkbenchWireError::Io(_)) => {
                GitFactsReadError::Transport
            }
            ExchangeAttempt::WriteFailed(error) => {
                self.forget_connection_after_unknown(Some(&error));
                return Err(GitFactsReadError::Transport);
            }
        };
        self.connection.retire();
        Err(error)
    }
}
