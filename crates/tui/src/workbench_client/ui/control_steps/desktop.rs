//! The window's side of opening a file in a Desktop window: while a file card shows it asks the lane
//! to list the Client views every [`LIST_AGAIN`], hands the card what the lane learned, a Desktop
//! window and the files a Client holds unsaved, and passes a press to the lane and its end back to
//! the card's owner.
use super::{ClientControl, WorkbenchClientUi};
use crate::workbench_client::client_control::DesktopFocusOutcome;
use std::time::Duration;

/// How long one list of the Client views answers a shown card before the lane lists again: a Desktop
/// window opened or closed, or an edit saved, meanwhile changes no Workbench revision this window
/// would wake for.
const LIST_AGAIN: Duration = Duration::from_secs(2);

impl ClientControl {
    /// Advances the Desktop work; true when the card changed or a press ended.
    pub fn desktop_tick(&mut self, native: &mut WorkbenchClientUi) -> bool {
        let Some(lane) = self.lane.as_ref().filter(|lane| !lane.failed()) else {
            self.desktop_asked = None;
            // Without the lane, a press it held or never took ends here.
            let ended = native.desktop_pending();
            if ended {
                native.desktop_focus_finished(DesktopFocusOutcome::Failed);
            }
            return native.observe_desktop(None) | ended;
        };
        let listed = if native.wants_desktop() {
            let now = self.clock.now();
            if self
                .desktop_asked
                .is_none_or(|asked| now >= asked + LIST_AGAIN)
            {
                lane.ask_desktop();
                self.desktop_asked = Some(now);
            }
            lane.desktop_listed()
        } else {
            if self.desktop_asked.take().is_some() {
                lane.forget_desktop();
            }
            None
        };
        let mut ended = false;
        if let Some(focus) = native.take_desktop_focus()
            && lane.send_desktop_focus(focus).is_err()
        {
            native.desktop_focus_finished(DesktopFocusOutcome::Failed);
            ended = true;
        }
        if let Some(outcome) = lane.take_desktop_result() {
            native.desktop_focus_finished(outcome);
            ended = true;
        }
        native.observe_desktop(listed) | ended
    }
}
