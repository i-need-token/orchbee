//! One bounded `workbench.machine-release` exchange, for a Client that removes a saved machine:
//! the Session ends its terminals there first. A malformed or uncorrelated answer retires the
//! connection, and an answer that does not arrive leaves the release unknown.
use crate::local_client::{ExchangeAttempt, LocalClient, exchange_once};
use orchbee_workbench_protocol::{
    WorkbenchMachineReleaseRequest, WorkbenchMachineReleaseResult, WorkbenchRequest,
    WorkbenchResponse, WorkbenchWireError, read_workbench_response, write_workbench_request,
};
use std::time::Instant;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MachineReleaseError {
    Unavailable,
    Encoding,
    Protocol,
    Transport,
    Timeout,
}

impl LocalClient {
    /// Asks once, before `deadline`, that the Session release a saved machine before it is
    /// removed. Send it only to a Session whose handshake answer listed `machine-release`; the
    /// Server spends up to fifteen seconds ending the terminals there, so `deadline` leaves it
    /// that long.
    pub fn machine_release_before(
        &mut self,
        request: WorkbenchMachineReleaseRequest,
        deadline: Instant,
    ) -> Result<WorkbenchMachineReleaseResult, MachineReleaseError> {
        let mut frame = Vec::new();
        write_workbench_request(
            &mut frame,
            &WorkbenchRequest::MachineRelease(request.clone()),
        )
        .map_err(|_| MachineReleaseError::Encoding)?;
        let deadline = self
            .submission_deadline_before(deadline)
            .map_err(|_| MachineReleaseError::Timeout)?;
        let connection = self
            .connection
            .as_mut()
            .ok_or(MachineReleaseError::Unavailable)?;
        let attempt = exchange_once(
            connection,
            &self.clock,
            deadline,
            self.io_chunk_limits,
            None,
            &frame,
            |io| read_workbench_response(io),
        );
        let error = match attempt {
            ExchangeAttempt::Result(WorkbenchResponse::MachineRelease(result))
                if result.answers(&request) =>
            {
                return Ok(result);
            }
            ExchangeAttempt::Result(_)
            | ExchangeAttempt::ReadFailed(
                WorkbenchWireError::InvalidHeader | WorkbenchWireError::Contract(_),
            ) => MachineReleaseError::Protocol,
            ExchangeAttempt::ReadDeadline(_) => MachineReleaseError::Timeout,
            ExchangeAttempt::NotSubmitted(_)
            | ExchangeAttempt::ReadFailed(WorkbenchWireError::Io(_)) => {
                MachineReleaseError::Transport
            }
            ExchangeAttempt::WriteFailed(error) => {
                self.forget_connection_after_unknown(Some(&error));
                return Err(MachineReleaseError::Transport);
            }
        };
        self.connection = None;
        Err(error)
    }
}
