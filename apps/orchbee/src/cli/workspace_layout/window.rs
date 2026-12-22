//! The window part: how one explicitly named window shows the Workspace, read from that window.
use crate::{
    cli::{Failure, FailureKind, client_control::workspace_view, console_interrupt::SignalWatch},
    local_client::LocalClient,
};
use orchbee_workbench_protocol::{ClientViewRecord, Snapshot, WorkbenchWorkspaceId};
use serde_json::{Value, json};
use std::time::Instant;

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
    let (current, view) =
        workspace_view::read(client, snapshot, record, workspace_id, deadline, signals)?;
    let view = match view {
        Some(view) => {
            serde_json::to_value(view).map_err(|_| Failure::new(FailureKind::InternalFailure))?
        }
        None => json!({"kind": "unsupported"}),
    };
    Ok(answer(&current, view))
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
