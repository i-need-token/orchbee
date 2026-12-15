//! Opening a file in a Desktop window from its card. The Open in Desktop button is enabled while
//! the Session serves the Area commands and lists a current Desktop window; a press leaves the
//! content's focus for the control lane to submit to that window, and only a press that did not
//! reach it says so.

use super::WorkbenchClientUi;
use crate::localization::{DesktopButton, DesktopUnavailable, WorkbenchClientNotice};
use crate::tui_hit_map::DrawnContentTarget;
use crate::workbench_client::client_control::{DesktopFocus, DesktopFocusOutcome};

#[derive(Default)]
pub(super) struct DesktopShow {
    /// Whether the control lane's last list named a current Desktop window, if one answered.
    listed: Option<bool>,
    /// A press waiting for the control lane.
    focus: Option<DesktopFocus>,
    /// A press the control lane submits, until its end comes back; another press waits for it.
    sending: bool,
}

impl WorkbenchClientUi {
    pub(super) fn serves_area_commands(&self) -> bool {
        crate::session_capabilities::serves_area_commands(
            self.start_jobs.session_capabilities().as_ref(),
        )
    }

    /// Whether a shown file card's button needs to know if a Desktop window is open: the Session
    /// serves the Area commands, and a Panel of the shown Tab shows a file.
    pub(super) fn wants_desktop(&self) -> bool {
        self.serves_area_commands()
            && self.state.as_ref().is_some_and(|state| {
                state
                    .active()
                    .and_then(|active| state.cache().tabs().get(active.index()))
                    .is_some_and(|tab| {
                        (0..tab.panel_count())
                            .filter_map(|index| tab.panel(index))
                            .any(|panel| {
                                state
                                    .shown_content(panel)
                                    .is_some_and(|content| content.file().is_some())
                            })
                    })
            })
    }

    /// Takes what the control lane last learned of the Desktop windows; true when the button
    /// changed.
    pub(super) fn observe_desktop(&mut self, listed: Option<bool>) -> bool {
        std::mem::replace(&mut self.desktop.listed, listed) != listed
    }

    pub(super) fn take_desktop_focus(&mut self) -> Option<DesktopFocus> {
        let focus = self.desktop.focus.take();
        self.desktop.sending |= focus.is_some();
        focus
    }

    /// Whether a press waits for the control lane or for its end.
    pub(super) const fn desktop_pending(&self) -> bool {
        self.desktop.focus.is_some() || self.desktop.sending
    }

    /// A press's content focus ended; a Desktop window that will show the content needs no word.
    pub(super) fn desktop_focus_finished(&mut self, outcome: DesktopFocusOutcome) {
        self.desktop.focus = None;
        self.desktop.sending = false;
        let notice = match outcome {
            DesktopFocusOutcome::Sent => return,
            DesktopFocusOutcome::NoDesktop => WorkbenchClientNotice::NoDesktopWindow,
            DesktopFocusOutcome::Failed => WorkbenchClientNotice::DesktopOpenFailed,
        };
        if let Some(state) = self.state.as_mut() {
            state.set_notice(notice);
        }
    }

    pub(super) fn desktop_button(&self) -> DesktopButton {
        if !self.serves_area_commands() {
            return DesktopButton::Disabled(DesktopUnavailable::SessionTooOld);
        }
        match self.desktop.listed {
            Some(true) => DesktopButton::Enabled,
            Some(false) => DesktopButton::Disabled(DesktopUnavailable::NoDesktop),
            None => DesktopButton::Checking,
        }
    }

    /// Open in Desktop on the card of `target`, while its file still shows there.
    pub(super) fn show_in_desktop(&mut self, target: &DrawnContentTarget) {
        if self.desktop_button() != DesktopButton::Enabled || self.desktop_pending() {
            return;
        }
        let focus = self.state.as_ref().and_then(|state| {
            let cache = state.cache();
            let tab = cache.tabs().get(state.active()?.index())?;
            if tab.tab_id() != &target.tab {
                return None;
            }
            let panel = tab.panel(tab.panel_index(&target.panel)?)?;
            let content_id = state.shown_content(panel)?.file()?.content_id();
            if content_id.as_str() != target.content {
                return None;
            }
            Some(DesktopFocus {
                terminal_context_id: cache.terminal_context_id()?.clone(),
                tab_id: target.tab.clone(),
                panel_id: target.panel.clone(),
                content_id: content_id.clone(),
                revision: cache.revision(),
            })
        });
        self.desktop.focus = focus;
    }
}
