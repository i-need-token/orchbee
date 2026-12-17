//! Secret-free receipts for the layout-specific send-once command adapter.
use super::error;
use crate::{
    cli::{Failure, FailureKind, query},
    local_client::{CreationRequest, CreationSubmission, LocalClient},
};
use orchbee_workbench_protocol::{
    ProtocolVersion, Snapshot, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchCommandUnavailableReason, WorkbenchRejectionReason,
};
use serde_json::{Value, json};
use std::{io, time::Instant};

/// The layout commands this adapter sends.
#[derive(Clone, Copy)]
enum Action {
    TabLayout,
    WorkspaceLayout,
    Terminal,
}

impl Action {
    const fn of(action: &WorkbenchAction) -> Option<Self> {
        match action {
            WorkbenchAction::TabCreateLayout { .. } => Some(Self::TabLayout),
            WorkbenchAction::WorkspaceReplaceLayout { .. } => Some(Self::WorkspaceLayout),
            WorkbenchAction::PanelCreateTerminal { .. } => Some(Self::Terminal),
            // Other commands use their own admission and receipt paths.
            _ => None,
        }
    }

    const fn as_str(self) -> &'static str {
        match self {
            Self::TabLayout => "tab.create-layout",
            Self::WorkspaceLayout => "workspace.replace-layout",
            Self::Terminal => "panel.create-terminal",
        }
    }

    /// The failure for a refusal, which applied nothing.
    fn rejected(self, reason: WorkbenchRejectionReason) -> Failure {
        use WorkbenchRejectionReason as Reason;
        let reason = match (self, reason) {
            // Refused only because the Session moved on.
            (_, Reason::RevisionMismatch) => {
                return error(FailureKind::Rejected, "layout-changed").mark_stale_view();
            }
            (
                _,
                Reason::SessionMismatch
                | Reason::WorkspaceUnavailable
                | Reason::TerminalContextUnavailable
                | Reason::TabUnavailable
                | Reason::PanelUnavailable
                | Reason::ContentUnavailable,
            ) => "layout-changed",
            // Anything else a terminal is refused for is its own: its launch, or a limit it meets.
            (Self::Terminal, _) => "launch-failed",
            // A page of the layout that no page can show, or that this Session does not let an
            // Agent open.
            (_, Reason::UrlInvalid) => "url-invalid",
            (_, Reason::AgentPagesDisabled) => "agent-pages-disabled",
            (_, Reason::ResourceLimit) => "resource-limit",
            // A file or page of the layout being replaced that closing would lose.
            (_, Reason::ContentUnsaved) => "content-unsaved",
            (_, Reason::PageUnsaved) => "page-unsaved",
            _ => "layout-changed",
        };
        error(FailureKind::Rejected, reason)
    }

    /// The failure where the Session cannot take the command now, which applied nothing.
    fn unavailable(self, reason: WorkbenchCommandUnavailableReason) -> Failure {
        error(
            FailureKind::ServiceUnavailable,
            match (self, reason) {
                (Self::Terminal, _) => "launch-unavailable",
                (_, WorkbenchCommandUnavailableReason::TerminalBusy) => "terminal-busy",
                _ => "destination-unavailable",
            },
        )
    }

    /// The failure where no answer tells whether the Session took the command.
    fn unknown(self) -> Failure {
        error(
            FailureKind::OutcomeUnknown,
            match self {
                Self::Terminal => "launch-unavailable",
                Self::TabLayout | Self::WorkspaceLayout => "destination-unavailable",
            },
        )
    }
}

pub(super) fn submit(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    action: WorkbenchAction,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<(Value, Result<WorkbenchCommandOutcome, Failure>), Failure> {
    let kind = Action::of(&action)
        .ok_or_else(|| error(FailureKind::InternalFailure, "invalid-receipt"))?;
    let request_id = query::request_id()?;
    let request = CreationRequest::try_from(WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: request_id.clone(),
        session_id: snapshot.session_id.clone(),
        expected_revision: snapshot.revision,
        action,
    })
    .map_err(|_| error(FailureKind::InternalFailure, "invalid-receipt"))?;
    let (result, outcome) = match client.submit_workbench_creation(request, deadline, wake) {
        CreationSubmission::Outcome(outcome) => {
            let outcome = *outcome;
            let result = json!(outcome);
            let failure = match &outcome {
                WorkbenchCommandOutcome::Denied {} => {
                    Some(error(FailureKind::Denied, "layout-changed"))
                }
                WorkbenchCommandOutcome::Rejected { reason, .. } => Some(kind.rejected(*reason)),
                WorkbenchCommandOutcome::Unavailable { reason } => Some(kind.unavailable(*reason)),
                // This step consumes its specific mutation receipt; other command results cannot confirm the requested postcondition.
                _ => None,
            };
            (result, failure.map_or_else(|| Ok(outcome), Err))
        }
        CreationSubmission::NotSubmitted { kind, reason } => {
            let failure = match kind {
                io::ErrorKind::Interrupted => FailureKind::Cancelled,
                io::ErrorKind::TimedOut => FailureKind::Timeout,
                io::ErrorKind::InvalidInput => FailureKind::ProtocolInvalid,
                _ => FailureKind::ServiceUnavailable,
            };
            // The Session never saw the command, whichever it was.
            (
                json!({"kind":"not-submitted","reason":reason}),
                Err(error(failure, "destination-unavailable")),
            )
        }
        CreationSubmission::Unknown { reason } => (
            json!({"kind":"outcome-unknown","reason":reason}),
            Err(kind.unknown()),
        ),
    };
    Ok((
        json!({"action":kind.as_str(),"sessionId":snapshot.session_id,"requestId":request_id,"baseRevision":snapshot.revision,"result":result}),
        outcome,
    ))
}
