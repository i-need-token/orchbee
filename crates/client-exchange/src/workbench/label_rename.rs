//! Submits one admitted label rename and validates its exact correlation, action-compatible
//! result, and revision before classifying settlement. It does not edit a local draft or
//! authorize replay when delivery may have occurred.

use crate::time::Instant;
use std::{fmt, io};

use orchbee_workbench_protocol::{
    WorkbenchAction, WorkbenchCommandOutcome, WorkbenchCommandUnavailableReason,
    WorkbenchRejectionReason, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
    WorkbenchRevision, WorkbenchWireError, read_workbench_response, write_workbench_request,
};

use crate::{Exchange, ExchangeAttempt, Exchanges};
pub use orchbee_workbench_protocol::exchange::{
    WorkbenchLabelRenamePrecommit, WorkbenchLabelRenameRequest,
};

impl<X: Exchange> Exchanges<X> {
    pub fn submit_workbench_label_rename(
        &mut self,
        request: WorkbenchLabelRenameRequest,
        deadline: Instant,
    ) -> WorkbenchLabelRenameSubmission {
        if !self.connection.is_connected() {
            return WorkbenchLabelRenameSubmission::DefinitelyNotSubmitted(
                WorkbenchLabelRenameNotSubmitted::ConnectionUnavailable,
            );
        }
        let command = request.into_command();
        let request_id = command.request_id.clone();
        let expected_revision = command.expected_revision;
        let target = match &command.action {
            WorkbenchAction::PanelRename {
                presentation_id: Some(_),
                ..
            } => Target::Content,
            WorkbenchAction::PanelRename { .. } => Target::Panel,
            // The request admits only Tab and Panel renames.
            _ => Target::Tab,
        };
        let mut frame = Vec::new();
        if let Err(error) = write_workbench_request(&mut frame, &WorkbenchRequest::Command(command))
        {
            return WorkbenchLabelRenameSubmission::DefinitelyNotSubmitted(
                WorkbenchLabelRenameNotSubmitted::RequestEncoding(error),
            );
        }
        let deadline = match self.submission_deadline_before(deadline) {
            Ok(deadline) => deadline,
            Err(error) => {
                return WorkbenchLabelRenameSubmission::DefinitelyNotSubmitted(
                    WorkbenchLabelRenameNotSubmitted::RequestNotSubmitted(error),
                );
            }
        };
        if !self.connection.is_connected() {
            return WorkbenchLabelRenameSubmission::DefinitelyNotSubmitted(
                WorkbenchLabelRenameNotSubmitted::ConnectionUnavailable,
            );
        }
        let attempt = self
            .connection
            .exchange_once(deadline, &frame, |io| read_workbench_response(io));
        let response = match attempt {
            ExchangeAttempt::Result(response) => response,
            ExchangeAttempt::NotSubmitted(error) => {
                return WorkbenchLabelRenameSubmission::DefinitelyNotSubmitted(
                    WorkbenchLabelRenameNotSubmitted::RequestNotSubmitted(error),
                );
            }
            ExchangeAttempt::WriteFailed(error) => {
                return self.retire_with_label_rename_unknown(
                    request_id,
                    WorkbenchLabelRenameOutcomeUnknownReason::Write(error),
                );
            }
            ExchangeAttempt::ReadFailed(error) => {
                return self.retire_with_label_rename_unknown(
                    request_id,
                    WorkbenchLabelRenameOutcomeUnknownReason::Response(error),
                );
            }
            ExchangeAttempt::ReadDeadline(error) => {
                return self.retire_with_label_rename_unknown(
                    request_id,
                    WorkbenchLabelRenameOutcomeUnknownReason::ResponseDeadline(error),
                );
            }
        };
        let WorkbenchResponse::Command(result) = response else {
            return self.retire_with_label_rename_unknown(
                request_id,
                WorkbenchLabelRenameOutcomeUnknownReason::UnexpectedResponse,
            );
        };
        if result.request_id != request_id {
            return self.retire_with_label_rename_unknown(
                request_id.clone(),
                WorkbenchLabelRenameOutcomeUnknownReason::CorrelationMismatch {
                    expected: request_id,
                    received: result.request_id,
                },
            );
        }
        match classify_outcome(expected_revision, target, result.outcome) {
            Ok(submission) => submission,
            Err(reason) => self.retire_with_label_rename_unknown(request_id, reason),
        }
    }

    fn retire_with_label_rename_unknown(
        &mut self,
        request_id: WorkbenchRequestId,
        reason: WorkbenchLabelRenameOutcomeUnknownReason,
    ) -> WorkbenchLabelRenameSubmission {
        let write_error = match &reason {
            WorkbenchLabelRenameOutcomeUnknownReason::Write(error) => Some(error),
            _ => None,
        };
        self.forget_connection_after_unknown(write_error);
        WorkbenchLabelRenameSubmission::OutcomeUnknown { request_id, reason }
    }
}

#[derive(Debug)]
pub enum WorkbenchLabelRenameSubmission {
    DefinitelyNotSubmitted(WorkbenchLabelRenameNotSubmitted),
    DefinitePrecommit(WorkbenchLabelRenamePrecommit),
    Unchanged {
        revision: WorkbenchRevision,
    },
    Committed {
        revision: WorkbenchRevision,
    },
    OutcomeUnknown {
        request_id: WorkbenchRequestId,
        reason: WorkbenchLabelRenameOutcomeUnknownReason,
    },
}

#[derive(Debug)]
pub enum WorkbenchLabelRenameNotSubmitted {
    ConnectionUnavailable,
    RequestEncoding(WorkbenchWireError),
    RequestNotSubmitted(io::Error),
}

impl fmt::Display for WorkbenchLabelRenameNotSubmitted {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ConnectionUnavailable => f.write_str("local Client Connection is unavailable"),
            Self::RequestEncoding(error) => {
                write!(f, "OBWP label-rename request encoding failed: {error}")
            }
            Self::RequestNotSubmitted(error) => write!(
                f,
                "OBWP label-rename request failed before any transport handoff: {error}"
            ),
        }
    }
}

impl std::error::Error for WorkbenchLabelRenameNotSubmitted {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::ConnectionUnavailable => None,
            Self::RequestEncoding(error) => Some(error),
            Self::RequestNotSubmitted(error) => Some(error),
        }
    }
}

#[derive(Debug)]
pub enum WorkbenchLabelRenameOutcomeUnknownReason {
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

impl fmt::Display for WorkbenchLabelRenameOutcomeUnknownReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Write(error) => write!(f, "request write failed: {error}"),
            Self::Response(error) => write!(f, "invalid command response: {error}"),
            Self::ResponseDeadline(error) => write!(f, "command response failed: {error}"),
            Self::UnexpectedResponse => f.write_str("expected workbench.command.result response"),
            Self::CorrelationMismatch { expected, received } => write!(
                f,
                "expected Workbench request identity {expected} but received {received}"
            ),
            Self::ActionIncompatible => {
                f.write_str("received an action-incompatible label-rename outcome")
            }
            Self::ExpectedRevisionOverflow { expected } => {
                write!(
                    f,
                    "label-rename expected revision {expected} has no successor"
                )
            }
            Self::RevisionMismatch { expected, received } => write!(
                f,
                "expected Workbench revision {expected} but received {received}"
            ),
        }
    }
}

impl std::error::Error for WorkbenchLabelRenameOutcomeUnknownReason {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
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

/// What a rename names, which decides the rejections it can meet before any commit.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Target {
    Tab,
    /// A Panel's only terminal content.
    Panel,
    /// One terminal content of a Panel, by its primary Presentation.
    Content,
}

fn classify_outcome(
    expected_revision: WorkbenchRevision,
    target: Target,
    outcome: WorkbenchCommandOutcome,
) -> Result<WorkbenchLabelRenameSubmission, WorkbenchLabelRenameOutcomeUnknownReason> {
    match outcome {
        WorkbenchCommandOutcome::Rejected { revision, reason }
            if matches!(
                reason,
                WorkbenchRejectionReason::SessionMismatch
                    | WorkbenchRejectionReason::RevisionMismatch
                    | WorkbenchRejectionReason::TerminalContextUnavailable
                    | WorkbenchRejectionReason::TabUnavailable
                    | WorkbenchRejectionReason::ResourceLimit
                    | WorkbenchRejectionReason::RevisionExhausted
                    | WorkbenchRejectionReason::RequestIdentityConflict
            ) || (target != Target::Tab
                && reason == WorkbenchRejectionReason::PanelUnavailable)
                || (target == Target::Content
                    && reason == WorkbenchRejectionReason::ContentUnavailable) =>
        {
            Ok(WorkbenchLabelRenameSubmission::DefinitePrecommit(
                WorkbenchLabelRenamePrecommit::Rejected { revision, reason },
            ))
        }
        WorkbenchCommandOutcome::Denied {} => {
            Ok(WorkbenchLabelRenameSubmission::DefinitePrecommit(
                WorkbenchLabelRenamePrecommit::Denied,
            ))
        }
        WorkbenchCommandOutcome::Unavailable { reason }
            if matches!(
                reason,
                WorkbenchCommandUnavailableReason::RequestLedgerFull
                    | WorkbenchCommandUnavailableReason::ServiceUnavailable
            ) =>
        {
            Ok(WorkbenchLabelRenameSubmission::DefinitePrecommit(
                WorkbenchLabelRenamePrecommit::Unavailable { reason },
            ))
        }
        WorkbenchCommandOutcome::Unchanged { revision } => {
            validate_revision(expected_revision, revision)?;
            Ok(WorkbenchLabelRenameSubmission::Unchanged { revision })
        }
        WorkbenchCommandOutcome::Renamed { revision } => {
            let successor = expected_revision.value().checked_add(1).ok_or(
                WorkbenchLabelRenameOutcomeUnknownReason::ExpectedRevisionOverflow {
                    expected: expected_revision,
                },
            )?;
            validate_revision(WorkbenchRevision::new(successor), revision)?;
            Ok(WorkbenchLabelRenameSubmission::Committed { revision })
        }
        // This verifier is scoped to its original mutation; a different command receipt cannot prove its postconditions.
        _ => Err(WorkbenchLabelRenameOutcomeUnknownReason::ActionIncompatible),
    }
}

fn validate_revision(
    expected: WorkbenchRevision,
    received: WorkbenchRevision,
) -> Result<(), WorkbenchLabelRenameOutcomeUnknownReason> {
    if expected == received {
        Ok(())
    } else {
        Err(WorkbenchLabelRenameOutcomeUnknownReason::RevisionMismatch { expected, received })
    }
}
