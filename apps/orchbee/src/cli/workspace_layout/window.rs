//! The window part: how one explicitly named window shows the Workspace, read from that window.
use crate::{
    cli::{
        Failure, FailureKind,
        client_control::{exchange, selection, view_fence},
        console_interrupt::SignalWatch,
        query,
    },
    local_client::LocalClient,
};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewAvailability, ClientViewControl, ClientViewControlStatus,
    ClientViewIntent, ClientViewOutcome, ClientViewPhase, ClientViewRecord, ClientWorkspaceView,
    Snapshot, WorkbenchClientId, WorkbenchClientViewResult, WorkbenchWorkspaceId,
};
use serde_json::{Value, json};
use std::time::Instant;

/// Whether `record`'s window answers a read now: current, and ready or busy with a passive state
/// such as history mode.
pub(super) fn ready(record: &ClientViewRecord) -> bool {
    record.availability == ClientViewAvailability::Current
        && matches!(
            record.view.phase,
            ClientViewPhase::Ready | ClientViewPhase::Busy
        )
}

/// The window `id` names, refused when it cannot answer a read now.
pub(super) fn select<'a>(
    clients: &'a [ClientViewRecord],
    id: &WorkbenchClientId,
    snapshot: &Snapshot,
) -> Result<&'a ClientViewRecord, Failure> {
    let record = selection::select(clients, Some(id), None, snapshot)?;
    if !ready(record) {
        return Err(selection::refusal(
            FailureKind::ServiceUnavailable,
            "client-not-ready",
            &[record],
        ));
    }
    Ok(record)
}

/// The document's window member for `record`'s window; a window that runs no such read reports it
/// unsupported.
pub(super) fn read(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    workspace_id: &WorkbenchWorkspaceId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Value, Failure> {
    let (current, view) = view(client, snapshot, record, workspace_id, deadline, signals)?;
    let view = match view {
        Some(view) => {
            serde_json::to_value(view).map_err(|_| Failure::new(FailureKind::InternalFailure))?
        }
        None => json!({"kind": "unsupported"}),
    };
    Ok(answer(&current, view))
}

/// How `record`'s window shows the Workspace `workspace_id`, with the record it answered at; none
/// from a window that runs no such read. A view that moved before the window answered is read
/// again at the window's current record, whatever it selects now: the read depends on no
/// selection.
pub(in crate::cli) fn view(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    workspace_id: &WorkbenchWorkspaceId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<(ClientViewRecord, Option<ClientWorkspaceView>), Failure> {
    let mut current = record.clone();
    let mut addresses = 1;
    loop {
        match submit(client, snapshot, &current, workspace_id, deadline, signals) {
            Ok(view) => return Ok((current, Some(view))),
            Err(failure)
                if addresses < view_fence::ADDRESSES
                    && view_fence::readdressable(failure.client_refusal) =>
            {
                addresses += 1;
                view_fence::settle(failure.client_refusal, deadline, signals)?;
                current = reread(client, snapshot, &current, deadline, signals)?;
            }
            Err(failure) if exchange::unsupported(&failure) => return Ok((current, None)),
            Err(failure) => return Err(failure),
        }
    }
}

/// The window member: which window answered, at which view revision, and its view.
pub(super) fn answer(record: &ClientViewRecord, view: Value) -> Value {
    json!({
        "clientId": record.client_id,
        "clientKind": record.client_kind,
        "viewRevision": record.view_revision,
        "view": view,
    })
}

/// One workspace-view read addressed at `record`'s view revision.
fn submit(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    workspace_id: &WorkbenchWorkspaceId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<ClientWorkspaceView, Failure> {
    signals.check_before(deadline)?;
    let command = ClientViewControl {
        operation_id: query::request_id()?,
        client_id: record.client_id.clone(),
        expected_view_revision: record.view_revision,
        minimum_workbench_revision: snapshot.revision,
        intent: ClientViewIntent::WorkspaceView {
            workspace_id: workspace_id.clone(),
        },
    };
    let answer = exchange::submit_control(
        client,
        &snapshot.session_id,
        command.clone(),
        deadline,
        signals,
    )?;
    signals.check_before(deadline)?;
    let outcome = answer.reply.as_ref().map(|reply| &reply.outcome);
    if let Some(ClientViewOutcome::Operation { operation }) = outcome
        && operation.command != command
    {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    }
    if let Some(failure) = exchange::submission_refusal(answer.exit_code(), outcome) {
        return Err(failure);
    }
    let Some(WorkbenchClientViewResult {
        outcome: ClientViewOutcome::Operation { operation },
        ..
    }) = answer.reply
    else {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    };
    let ClientViewControlStatus::WorkspaceViewRead { workspace, view } = operation.status else {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    };
    if !workspace.answers(workspace_id, &view, snapshot.revision) {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    }
    Ok(*workspace)
}

/// The window's current record, refused as the first selection would refuse it.
fn reread(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    deadline: Instant,
    signals: &impl SignalWatch,
) -> Result<ClientViewRecord, Failure> {
    let reply = exchange::exchange(
        client,
        &snapshot.session_id,
        ClientViewAction::Get {
            client_id: record.client_id.clone(),
        },
        deadline,
        signals,
    )?;
    match reply.outcome {
        ClientViewOutcome::Found { client } => {
            select(std::slice::from_ref(&*client), &record.client_id, snapshot).cloned()
        }
        ClientViewOutcome::NotFound {} => Err(selection::failure(
            FailureKind::NotFound,
            "client-not-found",
            Vec::new(),
        )),
        ClientViewOutcome::Denied {} => Err(Failure::new(FailureKind::Denied)),
        ClientViewOutcome::Unavailable { .. } => Err(Failure::new(FailureKind::ServiceUnavailable)),
        ClientViewOutcome::Synchronized { .. }
        | ClientViewOutcome::Listed { .. }
        | ClientViewOutcome::Operation { .. }
        | ClientViewOutcome::Conflict {} => Err(Failure::new(FailureKind::ProtocolInvalid)),
    }
}
