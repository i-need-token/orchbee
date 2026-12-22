//! How one Client shows a Workspace, read from that Client: the Tab, Panel and terminals of each of
//! its Areas of Tabs. A Desktop window answers this read and none about its cells, so a command that
//! needs only what a Client shows takes it from here.
use super::{
    exchange, selection,
    view_fence::{self, ViewFence},
};
use crate::{
    cli::{Failure, FailureKind, console_interrupt::SignalWatch, query},
    local_client::LocalClient,
};
use orchbee_connection_handshake::WORKBENCH_AREAS;
use orchbee_workbench_protocol::{
    ClientAreaView, ClientViewAction, ClientViewAvailability, ClientViewControl,
    ClientViewControlStatus, ClientViewIntent, ClientViewObservation, ClientViewOutcome,
    ClientViewPhase, ClientViewRecord, ClientWorkspaceView, Snapshot, WorkbenchClientId,
    WorkbenchClientViewResult, WorkbenchPanelId, WorkbenchTabId, WorkbenchTerminalContextId,
    WorkbenchWorkspaceId,
};
use std::time::Instant;

/// Whether `record`'s Client answers a read now: current, and ready or busy with a passive state
/// such as history mode.
pub(in crate::cli) fn ready(record: &ClientViewRecord) -> bool {
    record.availability == ClientViewAvailability::Current
        && matches!(
            record.view.phase,
            ClientViewPhase::Ready | ClientViewPhase::Busy
        )
}

/// The Client `id` names, refused when it cannot answer a read now.
pub(in crate::cli) fn select<'a>(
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

/// How `record`'s Client shows the Workspace `workspace_id`, with the record it was asked at and the
/// view it answered in; none where the Session or the Client runs no such read. A view that moved
/// before the Client answered is read again at the Client's current record, whatever it selects now:
/// the read depends on no selection.
pub(in crate::cli) fn read(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    workspace_id: &WorkbenchWorkspaceId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<(ClientViewRecord, Option<ClientWorkspaceView>), Failure> {
    let mut current = record.clone();
    if !client.server_serves(WORKBENCH_AREAS) {
        return Ok((current, None));
    }
    let mut addresses = 1;
    loop {
        match submit(client, snapshot, &current, workspace_id, deadline, signals) {
            Ok((workspace, view)) => {
                current.view = view;
                return Ok((current, Some(workspace)));
            }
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

/// What a Client's view of a Workspace says of one Area of Tabs.
pub(in crate::cli) enum Area {
    /// The Area as the Client shows it.
    Shown(ClientAreaView),
    /// The Client shows another Workspace.
    Hidden,
    /// The Session or the Client runs no such read.
    Unread,
}

/// The Area of Tabs `context_id` as `record`'s Client shows it at `snapshot`, for a read that joins
/// other facts of that snapshot: a Client that drew a later Workbench, or that selects something
/// else by now, fails it.
pub(in crate::cli) fn area(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    context_id: &WorkbenchTerminalContextId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Area, Failure> {
    let Some(workspace) = snapshot.navigation.context_workspace(context_id) else {
        return Ok(Area::Unread);
    };
    let (current, view) = read(
        client,
        snapshot,
        record,
        &workspace.workspace_id,
        deadline,
        signals,
    )?;
    let Some(view) = view else {
        return Ok(Area::Unread);
    };
    if view.workbench_revision != snapshot.revision {
        return Err(query::workbench_failure("workbench-changed"));
    }
    if !ViewFence::Selection.holds_record(record, &current) {
        return Err(query::workbench_failure("client-changed"));
    }
    Ok(shown_area(view, context_id).map_or(Area::Hidden, Area::Shown))
}

fn shown_area(
    view: ClientWorkspaceView,
    context_id: &WorkbenchTerminalContextId,
) -> Option<ClientAreaView> {
    view.areas
        .into_iter()
        .find(|area| &area.terminal_context_id == context_id)
}

/// What a Client shows of one Tab, for a command that needs no cells.
#[derive(Default)]
pub(in crate::cli) struct ShownTab {
    /// Whether the Client maximizes a Panel there.
    pub(in crate::cli) zoomed: bool,
    /// The Panel with the Tab's focus there.
    pub(in crate::cli) focused_panel_id: Option<WorkbenchPanelId>,
}

/// How `record`'s Client shows the Tab `tab_id` of the Area `context_id`: as its view of the
/// Workspace names it, and as its selection does where the Session or the Client runs no such
/// read. A Tab the Client does not show is neither maximized nor focused.
pub(in crate::cli) fn tab(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    (context_id, tab_id): (&WorkbenchTerminalContextId, &WorkbenchTabId),
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<ShownTab, Failure> {
    let (record, view) = match snapshot.navigation.context_workspace(context_id) {
        Some(workspace) => read(
            client,
            snapshot,
            record,
            &workspace.workspace_id,
            deadline,
            signals,
        )?,
        None => (record.clone(), None),
    };
    Ok(match view {
        Some(view) => shown_area(view, context_id)
            .filter(|area| area.shown_tab_id.as_ref() == Some(tab_id))
            .map(|area| ShownTab {
                zoomed: area.maximized_panel_id.is_some(),
                focused_panel_id: area.focused_panel_id,
            }),
        None => record
            .view
            .selection
            .filter(|selection| {
                &selection.terminal_context_id == context_id
                    && selection.tab_id.as_ref() == Some(tab_id)
            })
            .map(|selection| ShownTab {
                zoomed: selection.zoomed,
                focused_panel_id: selection.panel_id,
            }),
    }
    .unwrap_or_default())
}

/// One workspace-view read addressed at `record`'s view revision.
fn submit(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    record: &ClientViewRecord,
    workspace_id: &WorkbenchWorkspaceId,
    deadline: Instant,
    signals: &mut impl SignalWatch,
) -> Result<(ClientWorkspaceView, ClientViewObservation), Failure> {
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
    Ok((*workspace, view))
}

/// The Client's current record, refused as the first selection would refuse it.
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
