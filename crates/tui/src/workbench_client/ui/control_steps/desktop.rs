//! The window's side of opening a file or page in a Desktop window: while a file card or the Peek
//! box shows it asks the lane to list the Client views every [`LIST_AGAIN`], hands the card what
//! the lane learned, a Desktop window and the files a Client holds unsaved, and passes a press to
//! the lane and its end back to the card's owner. A Peek's operation is read again every
//! [`READ_AGAIN`] until the Desktop window answers, for at most [`PEEK_ANSWER`].
use super::{ClientControl, WorkbenchClientUi};
use crate::workbench_client::client_control::{DesktopFocusOutcome, DesktopPeekOutcome};
use std::time::Duration;

/// How long one list of the Client views answers a shown card before the lane lists again: a Desktop
/// window opened or closed, or an edit saved, meanwhile changes no Workbench revision this window
/// would wake for.
const LIST_AGAIN: Duration = Duration::from_secs(2);

/// How often the lane reads a Peek's operation again while the Desktop window has not answered.
const READ_AGAIN: Duration = Duration::from_millis(250);

/// How long the window waits for a Desktop window to answer a Peek: one that took the Peek and
/// never answers leaves it delivered, which the Server does not end.
const PEEK_ANSWER: Duration = Duration::from_secs(15);

impl ClientControl {
    /// Advances the Desktop work; true when the card changed or a press ended.
    pub fn desktop_tick(&mut self, native: &mut WorkbenchClientUi) -> bool {
        let Some(lane) = self.lane.as_ref().filter(|lane| !lane.failed()) else {
            self.desktop_asked = None;
            self.peek_wait = None;
            // Without the lane, a press it held or never took ends here.
            let mut ended = native.desktop_pending();
            if ended {
                native.desktop_focus_finished(DesktopFocusOutcome::Failed);
            }
            if native.desktop_peek_pending() {
                native.desktop_peek_finished(DesktopPeekOutcome::Failed);
                ended = true;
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
        let now = self.clock.now();
        if let Some(peek) = native.take_desktop_peek() {
            if lane.send_desktop_peek(peek).is_ok() {
                self.peek_wait = Some((now + READ_AGAIN, now + PEEK_ANSWER));
            } else {
                native.desktop_peek_finished(DesktopPeekOutcome::Failed);
                ended = true;
            }
        }
        if let Some(outcome) = lane.take_desktop_peek_result() {
            self.peek_wait = None;
            native.desktop_peek_finished(outcome);
            ended = true;
        } else if let Some((read, give_up)) = self.peek_wait {
            if now >= give_up {
                self.peek_wait = None;
                lane.forget_desktop_peek();
                native.desktop_peek_finished(DesktopPeekOutcome::Failed);
                ended = true;
            } else if now >= read {
                lane.read_desktop_peek();
                self.peek_wait = Some((now + READ_AGAIN, give_up));
            }
        }
        native.observe_desktop(listed) | ended
    }
}
