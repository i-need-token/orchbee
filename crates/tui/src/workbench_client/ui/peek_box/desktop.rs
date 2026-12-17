//! The Peek box's `d`: a Desktop window shows the box's page in its own Peek. The box stays, saying
//! so, until the Desktop window answers; the page then shows there and the box closes, and a
//! refusal or no answer stays in the box, where `d` tries again. The control lane lists the Client
//! views, submits the Peek and reads its operation again. Like a card's Desktop button, the key is
//! painted disabled until a list names a current Desktop window, and a press while the list names
//! none says so.

use super::WorkbenchClientUi;
use crate::localization::{DesktopButton, DesktopUnavailable, WorkbenchClientNotice};
use crate::peek_box::PeekStatus;
use crate::workbench_client::client_control::{DesktopPeek, DesktopPeekOutcome};
use orchbee_workbench_protocol::WebContentOpener;

impl WorkbenchClientUi {
    /// `d`: asks a Desktop window to show the box's page in its Peek.
    pub(super) fn peek_in_desktop(&mut self) {
        let Some(token) = self.peek_boxes.card().map(|card| card.token) else {
            return;
        };
        match self.desktop_button() {
            DesktopButton::Enabled => {}
            DesktopButton::Disabled(DesktopUnavailable::NoDesktop) => {
                self.set_peek_status(PeekStatus::NoDesktop);
                return;
            }
            // The window is still learning whether a Desktop window is open; a Session that serves
            // pages serves the Area commands too.
            DesktopButton::Checking
            | DesktopButton::Disabled(DesktopUnavailable::SessionTooOld) => {
                return;
            }
        }
        // A page an earlier box sent to Desktop is still on its way, and one goes at a time.
        if self.peek_boxes.desktop_box.is_some() {
            self.set_peek_status(PeekStatus::Busy);
            return;
        }
        let Some(peek) = self.desktop_peek() else {
            self.set_peek_status(PeekStatus::DesktopFailed);
            return;
        };
        self.peek_boxes.desktop = Some(peek);
        self.peek_boxes.desktop_box = Some(token);
        self.set_peek_status(PeekStatus::DesktopOpening);
    }

    /// The Peek that shows the box's page, opened by its terminal, while that terminal is still
    /// in the layout.
    fn desktop_peek(&self) -> Option<DesktopPeek> {
        let shown = self.peek_boxes.shown.as_ref()?;
        let state = self.state.as_ref()?;
        shown
            .member
            .snapshot_member(state.cache().canonical_snapshot())?;
        Some(DesktopPeek {
            url: shown.card.url.clone(),
            machine: shown.card.machine.clone(),
            opener: Some(WebContentOpener::Terminal {
                presentation_id: shown.member.presentation.clone(),
            }),
            revision: state.cache().revision(),
        })
    }

    /// The Peek a press left for the control lane.
    pub(in crate::workbench_client) fn take_desktop_peek(&mut self) -> Option<DesktopPeek> {
        self.peek_boxes.desktop.take()
    }

    /// Whether a Peek waits for the control lane or for the Desktop window's answer.
    pub(in crate::workbench_client) const fn desktop_peek_pending(&self) -> bool {
        self.peek_boxes.desktop_box.is_some()
    }

    /// The Desktop window answered the Peek, or the window stopped waiting for it. The box that
    /// asked closes once the page shows there, and says why otherwise; a box the person closed
    /// meanwhile leaves the status line to say only that the page did not open.
    pub(in crate::workbench_client) fn desktop_peek_finished(
        &mut self,
        outcome: DesktopPeekOutcome,
    ) {
        let Some(token) = self.peek_boxes.desktop_box.take() else {
            return;
        };
        self.peek_boxes.desktop = None;
        if self
            .peek_boxes
            .card()
            .is_some_and(|card| card.token == token)
        {
            match outcome {
                DesktopPeekOutcome::Opened => self.close_peek_box(),
                DesktopPeekOutcome::Busy => self.set_peek_status(PeekStatus::DesktopBusy),
                DesktopPeekOutcome::NoDesktop => self.set_peek_status(PeekStatus::NoDesktop),
                DesktopPeekOutcome::Failed => self.set_peek_status(PeekStatus::DesktopFailed),
            }
            return;
        }
        let notice = match outcome {
            DesktopPeekOutcome::Opened => return,
            DesktopPeekOutcome::NoDesktop => WorkbenchClientNotice::NoDesktopWindow,
            DesktopPeekOutcome::Busy | DesktopPeekOutcome::Failed => {
                WorkbenchClientNotice::DesktopOpenFailed
            }
        };
        self.set_page_notice(notice);
    }
}
