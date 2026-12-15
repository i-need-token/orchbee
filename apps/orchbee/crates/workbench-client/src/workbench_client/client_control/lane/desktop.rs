//! The run's Desktop work: it lists the Client views when the window asks, so a file card's Open in
//! Desktop button knows whether a current Desktop window is listed, and it submits a press's
//! content focus to the window that list names, against that window's last view revision.
use super::{
    AsLocalIo, ClientViewAction, ClientViewOutcome, Duration, LocalOperationClock, LocalStream,
    ProtocolVersion, SessionId, Shared, WorkbenchClientViewRequest, random_request_id,
};
use orchbee_tui::workbench_client::client_control::{
    DesktopFocusOutcome, desktop_window, submitted,
};

/// Lists the Client views and submits a waiting press, then leaves both answers in the handoff.
/// A failed exchange leaves the lane running: the button reads that it does not know, and the
/// press reports that it failed.
pub(super) fn step(
    client: &mut crate::local_client::LocalClient,
    clock: &LocalOperationClock,
    session_id: &SessionId,
    wake: &LocalStream,
    shared: &Shared,
) {
    let (lock, _) = &**shared;
    let Ok(mut handoff) = lock.lock() else {
        return;
    };
    handoff.desktop.ask = false;
    let focus = handoff.desktop.focus.clone();
    drop(handoff);
    let mut exchange = |action| {
        let request_id = random_request_id()?;
        client
            .exchange_client_view(
                WorkbenchClientViewRequest {
                    protocol_version: ProtocolVersion,
                    request_id,
                    session_id: session_id.clone(),
                    action,
                },
                clock.now() + Duration::from_secs(2),
                Some(wake.as_local_io()),
            )
            .ok()
            .map(|result| result.outcome)
    };
    let clients = match exchange(ClientViewAction::List {}) {
        Some(ClientViewOutcome::Listed { clients }) => Some(clients),
        _ => None,
    };
    let outcome = focus.map(|focus| {
        let Some(clients) = &clients else {
            return DesktopFocusOutcome::Failed;
        };
        let Some(operation_id) = random_request_id() else {
            return DesktopFocusOutcome::Failed;
        };
        let Some(control) = focus.control(clients, operation_id) else {
            return DesktopFocusOutcome::NoDesktop;
        };
        exchange(ClientViewAction::Submit {
            command: Box::new(control),
        })
        .map_or(DesktopFocusOutcome::Failed, |outcome| submitted(&outcome))
    });
    let Ok(mut handoff) = lock.lock() else {
        return;
    };
    handoff.desktop.listed = clients
        .as_deref()
        .map(|clients| desktop_window(clients).is_some());
    if let Some(outcome) = outcome {
        handoff.desktop.focus = None;
        handoff.desktop.result = Some(outcome);
    }
}
