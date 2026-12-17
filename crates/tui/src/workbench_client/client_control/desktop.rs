//! Showing a Panel content, or a page in its Peek, in a Desktop window. While a file card or the
//! Peek box shows, the window asks the run to list the Client views now and then, so its Desktop
//! button knows whether a current Desktop window is listed and the card knows whether another
//! window holds the file's changes unsaved; a press leaves a content focus or a Peek for the run to
//! submit to that window. A Peek is followed until the window answers, the run reading its
//! operation each time the window asks. The run exchanges; this module decides each request and
//! reads each answer.

use super::{ClientControlLane, Reason};
use orchbee_workbench_protocol::{
    ClientKind, ClientViewAvailability, ClientViewControl, ClientViewControlReason,
    ClientViewControlStatus, ClientViewIntent, ClientViewOutcome, ClientViewRecord,
    WebContentOpener, WebContentProfileChoice, WebContentUrl, WorkbenchContentId, WorkbenchPanelId,
    WorkbenchPlacement, WorkbenchRequestId, WorkbenchRevision, WorkbenchTabId,
    WorkbenchTerminalContextId,
};

/// A Panel content to show in a Desktop window, as this window's card names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DesktopFocus {
    pub terminal_context_id: WorkbenchTerminalContextId,
    pub tab_id: WorkbenchTabId,
    pub panel_id: WorkbenchPanelId,
    /// A file's own identity, or a terminal content's primary Presentation's.
    pub content_id: WorkbenchContentId,
    /// The Workbench revision of the layout the card was drawn from.
    pub revision: WorkbenchRevision,
}

impl DesktopFocus {
    /// The control asking the Desktop window that `clients` lists as current to show this content,
    /// against the view revision that window last published; none while no current Desktop window
    /// is listed.
    pub fn control(
        &self,
        clients: &[ClientViewRecord],
        operation_id: WorkbenchRequestId,
    ) -> Option<ClientViewControl> {
        let desktop = desktop_window(clients)?;
        Some(ClientViewControl {
            operation_id,
            client_id: desktop.client_id.clone(),
            expected_view_revision: desktop.view_revision,
            minimum_workbench_revision: self.revision,
            intent: ClientViewIntent::ContentFocus {
                terminal_context_id: self.terminal_context_id.clone(),
                tab_id: self.tab_id.clone(),
                panel_id: self.panel_id.clone(),
                content_id: self.content_id.clone(),
            },
        })
    }
}

/// A page to show in a Desktop window's Peek, as this window's Peek box names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DesktopPeek {
    pub url: WebContentUrl,
    /// The machine the page runs on: the clicked terminal's.
    pub machine: WorkbenchPlacement,
    /// The terminal whose click opened the box.
    pub opener: Option<WebContentOpener>,
    /// The Workbench revision this window showed when the key was pressed.
    pub revision: WorkbenchRevision,
}

impl DesktopPeek {
    /// The control asking the Desktop window that `clients` lists as current to show this page in
    /// its Peek, against the view revision that window last published; none while no current
    /// Desktop window is listed.
    pub fn control(
        &self,
        clients: &[ClientViewRecord],
        operation_id: WorkbenchRequestId,
    ) -> Option<ClientViewControl> {
        let desktop = desktop_window(clients)?;
        Some(ClientViewControl {
            operation_id,
            client_id: desktop.client_id.clone(),
            expected_view_revision: desktop.view_revision,
            minimum_workbench_revision: self.revision,
            intent: ClientViewIntent::Peek {
                url: self.url.clone(),
                machine: self.machine.clone(),
                profile: WebContentProfileChoice::Default {},
                opener: self.opener.clone(),
            },
        })
    }
}

/// How a Peek sent toward a Desktop window ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DesktopPeekOutcome {
    /// The window's Peek shows the page.
    Opened,
    /// The person is using the window's Peek, which a page never replaces.
    Busy,
    /// No current Desktop window was listed when the run looked.
    NoDesktop,
    /// The Server or the window refused it, or the run could not learn how it ended.
    Failed,
}

/// Where one answer about a Peek leaves it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PeekStep {
    /// The window has not answered yet; the run reads this operation again when asked.
    Waiting(WorkbenchRequestId),
    Ended(DesktopPeekOutcome),
}

/// Where the Server's answer to a Peek's Submit or Read leaves it.
pub fn peek_step(outcome: &ClientViewOutcome) -> PeekStep {
    let ClientViewOutcome::Operation { operation } = outcome else {
        return PeekStep::Ended(DesktopPeekOutcome::Failed);
    };
    PeekStep::Ended(match &operation.status {
        status if status.pending() => {
            return PeekStep::Waiting(operation.command.operation_id.clone());
        }
        ClientViewControlStatus::PeekOpened { .. } => DesktopPeekOutcome::Opened,
        ClientViewControlStatus::Rejected {
            reason: ClientViewControlReason::PeekBusy,
        }
        | ClientViewControlStatus::Incomplete {
            reason: ClientViewControlReason::PeekBusy,
            ..
        } => DesktopPeekOutcome::Busy,
        _ => DesktopPeekOutcome::Failed,
    })
}

/// The first Desktop window `clients` lists as current.
pub fn desktop_window(clients: &[ClientViewRecord]) -> Option<&ClientViewRecord> {
    clients.iter().find(|client| {
        client.availability == ClientViewAvailability::Current
            && client.client_kind == Some(ClientKind::Desktop)
    })
}

/// What one list of the Client views tells a file card.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Listing {
    /// Whether a current Desktop window is listed.
    pub desktop: bool,
    /// The file contents a listed Client holds unsaved changes for.
    pub unsaved: Box<[WorkbenchContentId]>,
}

/// What `clients` tells a file card: whether a current Desktop window is listed, and every file
/// content any listed Client holds unsaved changes for.
pub fn listing(clients: &[ClientViewRecord]) -> Listing {
    let mut unsaved: Vec<WorkbenchContentId> = Vec::new();
    for id in clients
        .iter()
        .filter_map(|client| client.unsaved_contents.as_ref())
        .flat_map(|contents| contents.ids())
    {
        if !unsaved.contains(id) {
            unsaved.push(id.clone());
        }
    }
    Listing {
        desktop: desktop_window(clients).is_some(),
        unsaved: unsaved.into_boxed_slice(),
    }
}

/// How a content focus sent toward a Desktop window ended.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DesktopFocusOutcome {
    /// The Server took it for the Desktop window, which shows the content as it applies it.
    Sent,
    /// No current Desktop window was listed when the run looked.
    NoDesktop,
    /// The Server refused it, or the run could not send it or learn how the Server answered.
    Failed,
}

/// How the Server answered a content focus's Submit: it queues one for the Desktop window, and
/// refuses one at once that the window cannot take, such as for a window that did not negotiate
/// the Area commands. The run does not follow the operation further.
pub fn submitted(outcome: &ClientViewOutcome) -> DesktopFocusOutcome {
    match outcome {
        ClientViewOutcome::Operation { operation } => match operation.status {
            ClientViewControlStatus::Rejected { .. }
            | ClientViewControlStatus::Incomplete { .. } => DesktopFocusOutcome::Failed,
            _ => DesktopFocusOutcome::Sent,
        },
        _ => DesktopFocusOutcome::Failed,
    }
}

/// The lane's Desktop work, shared with its run.
#[derive(Default)]
pub struct DesktopHandoff {
    /// The window asks the run to list the Client views again.
    pub ask: bool,
    /// What the run's last list told the card; `None` before a list answered since the window
    /// last asked, and after one failed.
    pub listed: Option<Listing>,
    /// A content focus waiting for the run to submit.
    pub focus: Option<DesktopFocus>,
    pub result: Option<DesktopFocusOutcome>,
    /// A Peek waiting for the run to submit.
    pub peek: Option<DesktopPeek>,
    /// The submitted Peek's operation, until the window answers it.
    pub following: Option<WorkbenchRequestId>,
    /// The window asks the run to read the followed operation again.
    pub read: bool,
    pub peek_result: Option<DesktopPeekOutcome>,
}

impl DesktopHandoff {
    /// Whether the run has Desktop work: a list the window asked for, a press to submit, or a
    /// followed Peek to read again.
    pub const fn due(&self) -> bool {
        self.ask || self.focus.is_some() || self.peek.is_some() || self.read
    }
}

impl ClientControlLane {
    /// Asks the run to list the Client views again, waking it.
    pub(in crate::workbench_client) fn ask_desktop(&self) {
        let (lock, signal) = &*self.shared;
        let Ok(mut handoff) = lock.lock() else {
            return;
        };
        handoff.desktop.ask = true;
        drop(handoff);
        signal.notify_one();
        let _notified = self.run.notify();
    }

    /// No card needs the Desktop windows any more: a later card waits for a fresh list.
    pub(in crate::workbench_client) fn forget_desktop(&self) {
        if let Ok(mut handoff) = self.shared.0.lock() {
            handoff.desktop.ask = false;
            handoff.desktop.listed = None;
        }
    }

    /// What the run's last list told the card, if one answered.
    pub(in crate::workbench_client) fn desktop_listed(&self) -> Option<Listing> {
        self.shared.0.lock().ok()?.desktop.listed.clone()
    }

    /// Leaves `focus` for the run to submit; busy while an earlier one has not ended.
    pub(in crate::workbench_client) fn send_desktop_focus(
        &self,
        focus: DesktopFocus,
    ) -> Result<(), Reason> {
        let (lock, signal) = &*self.shared;
        let mut handoff = lock.lock().map_err(|_| Reason::ProjectionUnavailable)?;
        if handoff.stopped || handoff.failed {
            return Err(Reason::ProjectionUnavailable);
        }
        if handoff.desktop.focus.is_some() || handoff.desktop.result.is_some() {
            return Err(Reason::Busy);
        }
        handoff.desktop.focus = Some(focus);
        drop(handoff);
        signal.notify_one();
        let _notified = self.run.notify();
        Ok(())
    }

    pub(in crate::workbench_client) fn take_desktop_result(&self) -> Option<DesktopFocusOutcome> {
        self.shared.0.lock().ok()?.desktop.result.take()
    }

    /// Leaves `peek` for the run to submit; busy while an earlier one has not ended.
    pub(in crate::workbench_client) fn send_desktop_peek(
        &self,
        peek: DesktopPeek,
    ) -> Result<(), Reason> {
        let (lock, signal) = &*self.shared;
        let mut handoff = lock.lock().map_err(|_| Reason::ProjectionUnavailable)?;
        if handoff.stopped || handoff.failed {
            return Err(Reason::ProjectionUnavailable);
        }
        let desktop = &handoff.desktop;
        if desktop.peek.is_some() || desktop.following.is_some() || desktop.peek_result.is_some() {
            return Err(Reason::Busy);
        }
        handoff.desktop.peek = Some(peek);
        drop(handoff);
        signal.notify_one();
        let _notified = self.run.notify();
        Ok(())
    }

    /// Asks the run to read the followed Peek's operation again, waking it; nothing while none is
    /// followed.
    pub(in crate::workbench_client) fn read_desktop_peek(&self) {
        let (lock, signal) = &*self.shared;
        let Ok(mut handoff) = lock.lock() else {
            return;
        };
        if handoff.desktop.following.is_none() {
            return;
        }
        handoff.desktop.read = true;
        drop(handoff);
        signal.notify_one();
        let _notified = self.run.notify();
    }

    pub(in crate::workbench_client) fn take_desktop_peek_result(
        &self,
    ) -> Option<DesktopPeekOutcome> {
        self.shared.0.lock().ok()?.desktop.peek_result.take()
    }

    /// The window stopped waiting for the Peek: an answer the run gets later is dropped.
    pub(in crate::workbench_client) fn forget_desktop_peek(&self) {
        if let Ok(mut handoff) = self.shared.0.lock() {
            handoff.desktop.peek = None;
            handoff.desktop.following = None;
            handoff.desktop.read = false;
            handoff.desktop.peek_result = None;
        }
    }
}

#[cfg(test)]
mod tests;
