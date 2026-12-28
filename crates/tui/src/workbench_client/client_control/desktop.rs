//! Showing a Panel content in a Desktop window. While a file card shows, the window asks the run to
//! list the Client views now and then, so its Open in Desktop button knows whether a current
//! Desktop window is listed and the card knows whether another window holds the file's changes
//! unsaved; a press leaves a content focus for the run to submit to that window. The run
//! exchanges; this module decides each request and reads each answer.

use super::{ClientControlLane, Reason};
use orchbee_workbench_protocol::{
    ClientKind, ClientViewAvailability, ClientViewControl, ClientViewControlStatus,
    ClientViewIntent, ClientViewOutcome, ClientViewRecord, WorkbenchContentId, WorkbenchPanelId,
    WorkbenchRequestId, WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId,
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
}

impl DesktopHandoff {
    /// Whether the run has Desktop work: a list the window asked for, or a press to submit.
    pub const fn due(&self) -> bool {
        self.ask || self.focus.is_some()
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
}

#[cfg(test)]
mod tests;
