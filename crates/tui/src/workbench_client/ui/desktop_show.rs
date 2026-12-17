//! Showing a file or page in a Desktop window from its card. The card's Desktop button, Open in
//! Desktop on a file's and Show in Desktop on a page's, is enabled while the Session serves the
//! Area commands and lists a current Desktop window; a press leaves the content's focus for the
//! control lane to submit to that window, and only a press that did not reach it says so. The same
//! list names the files another window holds unsaved changes for, which their cards say.

use super::WorkbenchClientUi;
use crate::localization::{DesktopButton, DesktopUnavailable, WorkbenchClientNotice};
use crate::tui_hit_map::DrawnContentTarget;
use crate::workbench_client::client_control::{DesktopFocus, DesktopFocusOutcome, Listing};
use orchbee_workbench_protocol::WorkbenchContentId;

#[derive(Default)]
pub(super) struct DesktopShow {
    /// What the control lane's last list told the cards, if one answered.
    listed: Option<Listing>,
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

    /// Whether a shown card's button or the Peek box's `d` needs to know if a Desktop window is
    /// open: the Session serves the Area commands, and the Peek box is open or a Panel of the shown
    /// Tab shows a file or page.
    pub(super) fn wants_desktop(&self) -> bool {
        self.serves_area_commands()
            && (self.peek_boxes.card().is_some()
                || self.state.as_ref().is_some_and(|state| {
                    state
                        .active()
                        .and_then(|active| state.cache().tabs().get(active.index()))
                        .is_some_and(|tab| {
                            (0..tab.panel_count())
                                .filter_map(|index| tab.panel(index))
                                .any(|panel| {
                                    state
                                        .shown_content(panel)
                                        .is_some_and(|content| content.card().is_some())
                                })
                        })
                }))
    }

    /// Takes what the control lane last learned of the Client views; true when a card changed.
    pub(super) fn observe_desktop(&mut self, listed: Option<Listing>) -> bool {
        if self.desktop.listed == listed {
            return false;
        }
        self.desktop.listed = listed;
        true
    }

    /// The file contents the last list named another Client holding unsaved changes for.
    pub(super) fn unsaved_contents(&self) -> &[WorkbenchContentId] {
        self.desktop
            .listed
            .as_ref()
            .map_or(&[], |listing| &listing.unsaved)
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
        match self.desktop.listed.as_ref().map(|listing| listing.desktop) {
            Some(true) => DesktopButton::Enabled,
            Some(false) => DesktopButton::Disabled(DesktopUnavailable::NoDesktop),
            None => DesktopButton::Checking,
        }
    }

    /// The Desktop button on the card of `target`, while its file or page still shows there.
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
            let content_id = state.shown_content(panel)?.card()?;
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
