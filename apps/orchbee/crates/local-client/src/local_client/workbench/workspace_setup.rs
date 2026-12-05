//! Submits admitted Workspace setup or organization commands and classifies exact
//! pre-submission, known-commit, and uncertain-delivery outcomes. It does not edit setup
//! drafts or install canonical membership into the Client.

use std::{fmt, io, time::Instant};

use orchbee_workbench_protocol::{
    WorkbenchAction, WorkbenchCommand, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
    WorkbenchRevision, WorkbenchWireError, read_workbench_response, write_workbench_request,
};

use crate::local_client::{ExchangeAttempt, LocalClient, exchange_once};

mod launch;
mod outcome;
pub use orchbee_workbench_protocol::exchange::{
    WorkbenchSetupCommit, WorkbenchSetupPrecommit, WorkbenchSetupRequest,
};
use outcome::classify_outcome;

impl LocalClient {
    pub fn submit_workbench_setup(
        &mut self,
        request: WorkbenchSetupRequest,
        deadline: Instant,
    ) -> WorkbenchSetupSubmission {
        self.submit_workbench_setup_with_wake(request, deadline, None)
    }
    pub fn submit_workbench_setup_with_wake(
        &mut self,
        request: WorkbenchSetupRequest,
        deadline: Instant,
        wake: Option<orchbee_local_ipc::LocalIo<'_>>,
    ) -> WorkbenchSetupSubmission {
        if matches!(
            request.command().action,
            WorkbenchAction::WorkspaceLaunch { .. }
        ) {
            return self.submit_setup_launch(request.into_command(), deadline, wake);
        }
        if self.connection.is_none() {
            return WorkbenchSetupSubmission::DefinitelyNotSubmitted(
                WorkbenchSetupNotSubmitted::ConnectionUnavailable,
            );
        }
        let command = request.into_command();
        let request_id = command.request_id.clone();
        let expected_revision = command.expected_revision;
        let action = command.action.clone();
        let mut frame = Vec::new();
        if let Err(error) = write_workbench_request(&mut frame, &WorkbenchRequest::Command(command))
        {
            return WorkbenchSetupSubmission::DefinitelyNotSubmitted(
                WorkbenchSetupNotSubmitted::RequestEncoding(error),
            );
        }
        let deadline = match self.submission_deadline_before(deadline) {
            Ok(deadline) => deadline,
            Err(error) => {
                return WorkbenchSetupSubmission::DefinitelyNotSubmitted(
                    WorkbenchSetupNotSubmitted::RequestNotSubmitted(error),
                );
            }
        };
        let Some(connection) = self.connection.as_mut() else {
            return WorkbenchSetupSubmission::DefinitelyNotSubmitted(
                WorkbenchSetupNotSubmitted::ConnectionUnavailable,
            );
        };
        let attempt = exchange_once(
            connection,
            &self.clock,
            deadline,
            self.io_chunk_limits,
            wake,
            &frame,
            |io| read_workbench_response(io),
        );
        let response = match attempt {
            ExchangeAttempt::Result(response) => response,
            ExchangeAttempt::NotSubmitted(error) => {
                return WorkbenchSetupSubmission::DefinitelyNotSubmitted(
                    WorkbenchSetupNotSubmitted::RequestNotSubmitted(error),
                );
            }
            ExchangeAttempt::WriteFailed(error) => {
                return self.retire_with_setup_unknown(
                    request_id,
                    WorkbenchSetupOutcomeUnknownReason::Write(error),
                );
            }
            ExchangeAttempt::ReadFailed(error) => {
                return self.retire_with_setup_unknown(
                    request_id,
                    WorkbenchSetupOutcomeUnknownReason::Response(error),
                );
            }
            ExchangeAttempt::ReadDeadline(error) => {
                return self.retire_with_setup_unknown(
                    request_id,
                    WorkbenchSetupOutcomeUnknownReason::ResponseDeadline(error),
                );
            }
        };
        let WorkbenchResponse::Command(result) = response else {
            return self.retire_with_setup_unknown(
                request_id,
                WorkbenchSetupOutcomeUnknownReason::UnexpectedResponse,
            );
        };
        if result.request_id != request_id {
            return self.retire_with_setup_unknown(
                request_id.clone(),
                WorkbenchSetupOutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received: result.request_id,
                },
            );
        }
        match classify_outcome(&action, expected_revision, result.outcome) {
            Ok(submission) => submission,
            Err(reason) => self.retire_with_setup_unknown(request_id, reason),
        }
    }

    fn retire_with_setup_unknown(
        &mut self,
        request_id: WorkbenchRequestId,
        reason: WorkbenchSetupOutcomeUnknownReason,
    ) -> WorkbenchSetupSubmission {
        let write_error = match &reason {
            WorkbenchSetupOutcomeUnknownReason::Write(error) => Some(error),
            _ => None,
        };
        self.forget_connection_after_unknown(write_error);
        WorkbenchSetupSubmission::OutcomeUnknown { request_id, reason }
    }
}

#[derive(Debug)]
pub enum WorkbenchSetupSubmission {
    DefinitelyNotSubmitted(WorkbenchSetupNotSubmitted),
    DefinitePrecommit(WorkbenchSetupPrecommit),
    Committed(WorkbenchSetupCommit),
    OutcomeUnknown {
        request_id: WorkbenchRequestId,
        reason: WorkbenchSetupOutcomeUnknownReason,
    },
}

#[derive(Debug)]
pub enum WorkbenchSetupNotSubmitted {
    ConnectionUnavailable,
    RequestEncoding(WorkbenchWireError),
    RequestNotSubmitted(io::Error),
}

impl fmt::Display for WorkbenchSetupNotSubmitted {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ConnectionUnavailable => f.write_str("local Client Connection is unavailable"),
            Self::RequestEncoding(error) => {
                write!(f, "OBWP workspace setup request encoding failed: {error}")
            }
            Self::RequestNotSubmitted(error) => write!(
                f,
                "OBWP workspace setup request failed before any transport handoff: {error}"
            ),
        }
    }
}

impl std::error::Error for WorkbenchSetupNotSubmitted {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::ConnectionUnavailable => None,
            Self::RequestEncoding(error) => Some(error),
            Self::RequestNotSubmitted(error) => Some(error),
        }
    }
}

#[derive(Debug)]
pub enum WorkbenchSetupOutcomeUnknownReason {
    Launch(Box<super::WorkbenchTabCreateOutcomeUnknownReason>),
    Write(io::Error),
    Response(WorkbenchWireError),
    ResponseDeadline(io::Error),
    UnexpectedResponse,
    CorrelationMismatch {
        expected: WorkbenchRequestId,
        received: WorkbenchRequestId,
    },
    ActionIncompatible,
    ExpectedRevisionOverflow {
        expected: WorkbenchRevision,
    },
    RevisionMismatch {
        expected: WorkbenchRevision,
        received: WorkbenchRevision,
    },
}

impl fmt::Display for WorkbenchSetupOutcomeUnknownReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Launch(reason) => write!(f, "Workspace launch: {reason}"),
            Self::Write(error) => write!(f, "request write failed: {error}"),
            Self::Response(error) => write!(f, "invalid command response: {error}"),
            Self::ResponseDeadline(error) => write!(f, "command response failed: {error}"),
            Self::UnexpectedResponse => f.write_str("expected workbench.command.result response"),
            Self::CorrelationMismatch { expected, received } => write!(
                f,
                "expected Workbench request identity {expected} but received {received}"
            ),
            Self::ActionIncompatible => {
                f.write_str("received an action-incompatible workspace setup outcome")
            }
            Self::ExpectedRevisionOverflow { expected } => {
                write!(
                    f,
                    "workspace setup expected revision {expected} has no successor"
                )
            }
            Self::RevisionMismatch { expected, received } => write!(
                f,
                "expected Workbench revision {expected} but received {received}"
            ),
        }
    }
}

impl std::error::Error for WorkbenchSetupOutcomeUnknownReason {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Launch(reason) => Some(reason.as_ref()),
            Self::Write(error) | Self::ResponseDeadline(error) => Some(error),
            Self::Response(error) => Some(error),
            Self::UnexpectedResponse
            | Self::CorrelationMismatch { .. }
            | Self::ActionIncompatible
            | Self::ExpectedRevisionOverflow { .. }
            | Self::RevisionMismatch { .. } => None,
        }
    }
}
