//! Secret-free receipts for the layout-specific send-once command adapter.
use super::error;
use crate::{
    cli::{Failure, FailureKind, query},
    local_client::{CreationRequest, CreationSubmission, LocalClient},
};
use orchbee_workbench_protocol::{
    ProtocolVersion, Snapshot, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchRejectionReason,
};
use serde_json::{Value, json};
use std::{io, time::Instant};

pub(super) fn submit(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    action: WorkbenchAction,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<(Value, Result<WorkbenchCommandOutcome, Failure>), Failure> {
    let kind = match &action {
        WorkbenchAction::TabCreateLayout { .. } => "tab.create-layout",
        WorkbenchAction::PanelCreateTerminal { .. } => "panel.create-terminal",
        // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
        _ => return Err(error(FailureKind::InternalFailure, "invalid-receipt")),
    };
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
                // Refused before anything applied only because the Session moved on.
                WorkbenchCommandOutcome::Rejected {
                    reason: WorkbenchRejectionReason::RevisionMismatch,
                    ..
                } => Some(error(FailureKind::Rejected, "layout-changed").mark_stale_view()),
                // A page of the layout that no page can show, or that this Session does not let
                // an Agent open.
                WorkbenchCommandOutcome::Rejected {
                    reason:
                        reason @ (WorkbenchRejectionReason::UrlInvalid
                        | WorkbenchRejectionReason::AgentPagesDisabled
                        | WorkbenchRejectionReason::ResourceLimit),
                    ..
                } => Some(error(
                    FailureKind::Rejected,
                    match reason {
                        WorkbenchRejectionReason::UrlInvalid => "url-invalid",
                        WorkbenchRejectionReason::AgentPagesDisabled => "agent-pages-disabled",
                        _ => "resource-limit",
                    },
                )),
                WorkbenchCommandOutcome::Rejected { .. } => {
                    Some(error(FailureKind::Rejected, "layout-changed"))
                }
                WorkbenchCommandOutcome::Unavailable { .. } => {
                    Some(error(FailureKind::ServiceUnavailable, "layout-changed"))
                }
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
            (
                json!({"kind":"not-submitted","reason":reason}),
                Err(error(failure, "launch-unavailable")),
            )
        }
        CreationSubmission::Unknown { reason } => (
            json!({"kind":"outcome-unknown","reason":reason}),
            Err(error(FailureKind::OutcomeUnknown, "launch-unavailable")),
        ),
    };
    Ok((
        json!({"action":kind,"sessionId":snapshot.session_id,"requestId":request_id,"baseRevision":snapshot.revision,"result":result}),
        outcome,
    ))
}
