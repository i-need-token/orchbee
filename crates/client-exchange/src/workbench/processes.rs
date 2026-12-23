//! One `workbench.processes` request outside a stream: a report read once, a stopped service or
//! process, or a port forwarded to this computer. A malformed or uncorrelated answer retires the
//! connection, and so does a request whose answer did not come: a stop sent twice names the same
//! process, which cannot be another one by then, but the caller decides whether to ask again.
use crate::time::Instant;
use crate::{Exchange, ExchangeAttempt, Exchanges};
use orchbee_workbench_protocol::{
    ProcessesRequest, ProcessesResult, WorkbenchRequest, WorkbenchResponse, WorkbenchWireError,
    read_workbench_response, write_workbench_request,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ProcessesExchangeError {
    Unavailable,
    Encoding,
    Protocol,
    Transport,
    Timeout,
}

impl<X: Exchange> Exchanges<X> {
    /// Sends `request`, which is no `watch`, before `deadline`. Send it only to a Session whose
    /// handshake answer listed `workbench-processes`.
    pub fn processes_before(
        &mut self,
        request: ProcessesRequest,
        deadline: Instant,
    ) -> Result<ProcessesResult, ProcessesExchangeError> {
        let mut frame = Vec::new();
        write_workbench_request(&mut frame, &WorkbenchRequest::Processes(request.clone()))
            .map_err(|_| ProcessesExchangeError::Encoding)?;
        let deadline = self
            .submission_deadline_before(deadline)
            .map_err(|_| ProcessesExchangeError::Timeout)?;
        if !self.connection.is_connected() {
            return Err(ProcessesExchangeError::Unavailable);
        }
        let attempt = self
            .connection
            .exchange_once(deadline, &frame, |io| read_workbench_response(io));
        let error = match attempt {
            ExchangeAttempt::Result(WorkbenchResponse::Processes(result))
                if result.answers(&request) =>
            {
                return Ok(result);
            }
            ExchangeAttempt::Result(_)
            | ExchangeAttempt::ReadFailed(
                WorkbenchWireError::InvalidHeader | WorkbenchWireError::Contract(_),
            ) => ProcessesExchangeError::Protocol,
            ExchangeAttempt::ReadDeadline(_) => ProcessesExchangeError::Timeout,
            ExchangeAttempt::NotSubmitted(_)
            | ExchangeAttempt::ReadFailed(WorkbenchWireError::Io(_)) => {
                ProcessesExchangeError::Transport
            }
            ExchangeAttempt::WriteFailed(error) => {
                self.forget_connection_after_unknown(Some(&error));
                return Err(ProcessesExchangeError::Transport);
            }
        };
        self.connection.retire();
        Err(error)
    }
}
