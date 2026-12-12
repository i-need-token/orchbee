//! The Client's terminal exchanges: one OBCS viewer, control, send, launch-read or file request
//! per exchange, exactly correlated with its result, which must answer the action that was sent. An
//! answer that breaks the contract, or a failure after the request may have reached the Server,
//! leaves the outcome unknown and retires the connection; nothing is replayed.

use crate::time::Instant;
use std::{fmt, io};

use orchbee_client_server_protocol::{
    ClientMessage, ProtocolError, ReadMessageError, RequestId, ServerMessage,
    TerminalControlRequest, TerminalControlResult, TerminalFileRequest, TerminalFileResult,
    TerminalLaunchReadRequest, TerminalLaunchReadResult, TerminalSendRequest, TerminalSendResult,
    TerminalViewerRequest, TerminalViewerResult, encode_client_frame, read_server_message,
};

use super::{Exchange, ExchangeAttempt, Exchanges};

impl<X: Exchange> Exchanges<X> {
    pub fn submit_terminal_viewer_before(
        &mut self,
        request: TerminalViewerRequest,
        deadline: Instant,
    ) -> Result<TerminalViewerResult, SubmissionError> {
        self.submit_terminal_viewer(request, Some(deadline))
    }

    pub fn submit_terminal_viewer(
        &mut self,
        request: TerminalViewerRequest,
        deadline: Option<Instant>,
    ) -> Result<TerminalViewerResult, SubmissionError> {
        let request_id = request.request_id().clone();
        let action = request.action().clone();
        let message = ClientMessage::TerminalViewer(request);
        let result = self.exchange_message(message, &request_id, deadline)?;
        let ServerMessage::TerminalViewerResult(result) = result else {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::UnexpectedResult {
                    expected: ResultKind::Viewer,
                    received: result_kind(&result),
                },
            );
        };
        if result.request_id() != &request_id {
            let received = result.request_id().clone();
            return self.retire_with_unknown(
                request_id.clone(),
                OutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received,
                },
            );
        }

        if !action.admits(result.outcome()) {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::InvalidResult(ProtocolError::InvalidPayload),
            );
        }
        Ok(result)
    }

    pub fn submit_terminal_control_before(
        &mut self,
        request: TerminalControlRequest,
        deadline: Instant,
    ) -> Result<TerminalControlResult, SubmissionError> {
        self.submit_terminal_control(request, Some(deadline))
    }

    pub fn submit_terminal_control(
        &mut self,
        request: TerminalControlRequest,
        deadline: Option<Instant>,
    ) -> Result<TerminalControlResult, SubmissionError> {
        let request_id = request.request_id().clone();
        let action = request.action().clone();
        let message = ClientMessage::TerminalControl(request);
        let result = self.exchange_message(message, &request_id, deadline)?;
        let ServerMessage::TerminalControlResult(result) = result else {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::UnexpectedResult {
                    expected: ResultKind::Control,
                    received: result_kind(&result),
                },
            );
        };
        if result.request_id() != &request_id {
            let received = result.request_id().clone();
            return self.retire_with_unknown(
                request_id.clone(),
                OutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received,
                },
            );
        }
        if !action.admits(result.outcome()) {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::InvalidResult(ProtocolError::InvalidPayload),
            );
        }
        Ok(result)
    }

    pub fn submit_terminal_send_before(
        &mut self,
        request: TerminalSendRequest,
        deadline: Instant,
    ) -> Result<TerminalSendResult, SubmissionError> {
        let request_id = request.request_id().clone();
        let message = ClientMessage::TerminalSend(request);
        let result = self.exchange_message(message, &request_id, Some(deadline))?;
        let ServerMessage::TerminalSendResult(result) = result else {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::UnexpectedResult {
                    expected: ResultKind::Send,
                    received: result_kind(&result),
                },
            );
        };
        if result.request_id() != &request_id {
            let received = result.request_id().clone();
            return self.retire_with_unknown(
                request_id.clone(),
                OutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received,
                },
            );
        }
        // Every typed outcome variant is a legitimate send answer; impossible
        // input/cleanup pairs were already refused at the wire boundary.
        Ok(result)
    }

    pub fn submit_terminal_launch_read_before(
        &mut self,
        request: TerminalLaunchReadRequest,
        deadline: Instant,
    ) -> Result<TerminalLaunchReadResult, SubmissionError> {
        let request_id = request.request_id().clone();
        let message = ClientMessage::TerminalLaunchRead(request);
        let result = self.exchange_message(message, &request_id, Some(deadline))?;
        let ServerMessage::TerminalLaunchReadResult(result) = result else {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::UnexpectedResult {
                    expected: ResultKind::LaunchRead,
                    received: result_kind(&result),
                },
            );
        };
        if result.request_id() != &request_id {
            let received = result.request_id().clone();
            return self.retire_with_unknown(
                request_id.clone(),
                OutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received,
                },
            );
        }
        // Every typed outcome variant is a legitimate launch-read answer; the
        // conditional-null invariants were already enforced at the wire boundary.
        Ok(result)
    }

    /// Sends one chunk of a file for the terminal a viewer shows. Whether the outcome fits the
    /// chunk, such as a stored path only for the last one, is the sender's to judge.
    pub fn submit_terminal_file_before(
        &mut self,
        request: TerminalFileRequest,
        deadline: Instant,
    ) -> Result<TerminalFileResult, SubmissionError> {
        let request_id = request.request_id().clone();
        let message = ClientMessage::TerminalFile(request);
        let result = self.exchange_message(message, &request_id, Some(deadline))?;
        let ServerMessage::TerminalFileResult(result) = result else {
            return self.retire_with_unknown(
                request_id,
                OutcomeUnknownReason::UnexpectedResult {
                    expected: ResultKind::File,
                    received: result_kind(&result),
                },
            );
        };
        if result.request_id() != &request_id {
            let received = result.request_id().clone();
            return self.retire_with_unknown(
                request_id.clone(),
                OutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received,
                },
            );
        }
        Ok(result)
    }

    fn exchange_message(
        &mut self,
        request: ClientMessage,
        request_id: &RequestId,
        caller_deadline: Option<Instant>,
    ) -> Result<ServerMessage, SubmissionError> {
        if !self.connection.is_connected() {
            return Err(SubmissionError::ConnectionUnavailable);
        }

        let frame = encode_client_frame(&request).map_err(SubmissionError::RequestEncoding)?;
        let deadline = match caller_deadline {
            Some(deadline) => self
                .submission_deadline_before(deadline)
                .map_err(SubmissionError::RequestNotSubmitted)?,
            None => self
                .default_submission_deadline()
                .map_err(SubmissionError::RequestNotSubmitted)?,
        };
        let attempt = self
            .connection
            .exchange_once(deadline, &frame, |io| read_server_message(io));

        match attempt {
            ExchangeAttempt::Result(result) => Ok(result),
            ExchangeAttempt::NotSubmitted(error) => {
                Err(SubmissionError::RequestNotSubmitted(error))
            }
            ExchangeAttempt::WriteFailed(error) => {
                self.retire_with_unknown(request_id.clone(), OutcomeUnknownReason::Write(error))
            }
            ExchangeAttempt::ReadFailed(error) => match error {
                ReadMessageError::Io(error) => {
                    self.retire_with_unknown(request_id.clone(), OutcomeUnknownReason::Read(error))
                }
                ReadMessageError::Protocol(error) => self.retire_with_unknown(
                    request_id.clone(),
                    OutcomeUnknownReason::InvalidResult(error),
                ),
            },
            ExchangeAttempt::ReadDeadline(error) => {
                self.retire_with_unknown(request_id.clone(), OutcomeUnknownReason::Read(error))
            }
        }
    }

    fn retire_with_unknown<Value>(
        &mut self,
        request_id: RequestId,
        reason: OutcomeUnknownReason,
    ) -> Result<Value, SubmissionError> {
        let write_error = match &reason {
            OutcomeUnknownReason::Write(error) => Some(error),
            _ => None,
        };
        self.forget_connection_after_unknown(write_error);
        Err(SubmissionError::OutcomeUnknown { request_id, reason })
    }
}

#[derive(Debug)]
pub enum SubmissionError {
    ConnectionUnavailable,
    RequestEncoding(ProtocolError),
    RequestNotSubmitted(io::Error),
    OutcomeUnknown {
        request_id: RequestId,
        reason: OutcomeUnknownReason,
    },
}

impl fmt::Display for SubmissionError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ConnectionUnavailable => {
                formatter.write_str("local Client Connection is unavailable")
            }
            Self::RequestEncoding(error) => {
                write!(
                    formatter,
                    "OBCS request encoding failed before submission: {error}"
                )
            }
            Self::RequestNotSubmitted(error) => write!(
                formatter,
                "OBCS request failed before any transport handoff: {error}"
            ),
            Self::OutcomeUnknown { request_id, reason } => {
                write!(
                    formatter,
                    "OBCS request {request_id} outcome is unknown: {reason}"
                )
            }
        }
    }
}

impl std::error::Error for SubmissionError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::RequestEncoding(error) => Some(error),
            Self::RequestNotSubmitted(error) => Some(error),
            Self::OutcomeUnknown { reason, .. } => reason.source(),
            Self::ConnectionUnavailable => None,
        }
    }
}

#[derive(Debug)]
pub enum OutcomeUnknownReason {
    Write(io::Error),
    Read(io::Error),
    InvalidResult(ProtocolError),
    UnexpectedResult {
        expected: ResultKind,
        received: ResultKind,
    },
    CorrelationMismatch {
        expected: RequestId,
        received: RequestId,
    },
}

impl fmt::Display for OutcomeUnknownReason {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Write(error) => write!(formatter, "request write failed: {error}"),
            Self::Read(error) => write!(formatter, "result read failed: {error}"),
            Self::InvalidResult(error) => write!(formatter, "invalid Server result: {error}"),
            Self::UnexpectedResult { expected, received } => {
                write!(formatter, "expected {expected} but received {received}")
            }
            Self::CorrelationMismatch { expected, received } => write!(
                formatter,
                "expected request identity {expected} but received {received}"
            ),
        }
    }
}

impl std::error::Error for OutcomeUnknownReason {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Write(error) | Self::Read(error) => Some(error),
            Self::InvalidResult(error) => Some(error),
            Self::UnexpectedResult { .. } | Self::CorrelationMismatch { .. } => None,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ResultKind {
    Create,
    Start,
    Viewer,
    Control,
    Send,
    LaunchRead,
    File,
}

impl fmt::Display for ResultKind {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(match self {
            Self::Create => "terminal.create.result",
            Self::Start => "terminal.start.result",
            Self::Viewer => "terminal.viewer.result",
            Self::Control => "terminal.control.result",
            Self::Send => "terminal.send.result",
            Self::LaunchRead => "terminal.launch.read.result",
            Self::File => "terminal.file.result",
        })
    }
}

fn result_kind(result: &ServerMessage) -> ResultKind {
    match result {
        ServerMessage::TerminalCreateResult(_) => ResultKind::Create,
        ServerMessage::TerminalStartResult(_) => ResultKind::Start,
        ServerMessage::TerminalViewerResult(_) => ResultKind::Viewer,
        ServerMessage::TerminalControlResult(_) => ResultKind::Control,
        ServerMessage::TerminalSendResult(_) => ResultKind::Send,
        ServerMessage::TerminalLaunchReadResult(_) => ResultKind::LaunchRead,
        ServerMessage::TerminalFileResult(_) => ResultKind::File,
    }
}

#[cfg(any(test, feature = "test-support"))]
mod test_support;
