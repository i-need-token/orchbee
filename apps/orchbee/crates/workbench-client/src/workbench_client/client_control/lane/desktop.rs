//! The run's Desktop work: it lists the Client views when the window asks, so a card's or the Peek
//! box's Desktop button knows whether a current Desktop window is listed and a file card whether a
//! Client holds the file's changes unsaved, and it submits a press's content focus or Peek to the
//! window that list names, against that window's last view revision. A Peek's operation is read
//! again each time the window asks, until the Desktop window answers it.
use super::{
    AsLocalIo, ClientViewAction, ClientViewOutcome, Duration, LocalOperationClock, LocalStream,
    ProtocolVersion, SessionId, Shared, WorkbenchClientViewRequest, random_request_id,
};
use orchbee_tui::workbench_client::client_control::{
    DesktopFocusOutcome, DesktopPeekOutcome, PeekStep, listing, peek_step, submitted,
};

/// Lists the Client views and submits a waiting press, or reads a followed Peek again, then leaves
/// the answers in the handoff. A failed exchange leaves the lane running: the button reads that it
/// does not know, and the press reports that it failed.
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
    let ask = std::mem::take(&mut handoff.desktop.ask);
    let focus = handoff.desktop.focus.clone();
    let peek = handoff.desktop.peek.clone();
    let read = std::mem::take(&mut handoff.desktop.read)
        .then(|| handoff.desktop.following.clone())
        .flatten();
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
    // Reading a followed Peek again needs no list.
    let listed = ask || focus.is_some() || peek.is_some();
    let clients = match listed
        .then(|| exchange(ClientViewAction::List {}))
        .flatten()
    {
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
    let submitted_peek = peek.as_ref().map(|peek| {
        let Some(clients) = &clients else {
            return PeekStep::Ended(DesktopPeekOutcome::Failed);
        };
        let Some(operation_id) = random_request_id() else {
            return PeekStep::Ended(DesktopPeekOutcome::Failed);
        };
        let Some(control) = peek.control(clients, operation_id) else {
            return PeekStep::Ended(DesktopPeekOutcome::NoDesktop);
        };
        exchange(ClientViewAction::Submit {
            command: Box::new(control),
        })
        .map_or(PeekStep::Ended(DesktopPeekOutcome::Failed), |outcome| {
            peek_step(&outcome)
        })
    });
    let read_peek = read.as_ref().map(|operation_id| {
        exchange(ClientViewAction::Read {
            operation_id: operation_id.clone(),
        })
        .map_or(PeekStep::Ended(DesktopPeekOutcome::Failed), |outcome| {
            peek_step(&outcome)
        })
    });
    let Ok(mut handoff) = lock.lock() else {
        return;
    };
    if listed {
        handoff.desktop.listed = clients.as_deref().map(listing);
    }
    if let Some(outcome) = outcome {
        handoff.desktop.focus = None;
        handoff.desktop.result = Some(outcome);
    }
    // A Peek the window stopped waiting for meanwhile is no longer in the handoff; its answer is
    // dropped.
    let desktop = &mut handoff.desktop;
    if let Some(step) = submitted_peek
        && desktop.peek.is_some()
        && desktop.peek == peek
    {
        desktop.peek = None;
        match step {
            PeekStep::Waiting(operation_id) => desktop.following = Some(operation_id),
            PeekStep::Ended(outcome) => desktop.peek_result = Some(outcome),
        }
    }
    // A read that finds the window has not answered yet keeps following.
    if let Some(PeekStep::Ended(outcome)) = read_peek
        && desktop.following == read
    {
        desktop.following = None;
        desktop.peek_result = Some(outcome);
    }
}
