//! The notice for one controller action that did not take effect. The pane keeps or loses control
//! by its own fact; this owner only says what became of the action, and never replays it. An ended
//! terminal takes no new size, so a resize it refused says nothing, and the end takes away a notice
//! about one that came before it.
use super::{WorkbenchClientNotice, WorkbenchClientUi};
use crate::workbench_client::mailbox::{ControlAction, ControlActionFailure};
use crate::workbench_state::PaneRef;
use std::time::Duration;

impl WorkbenchClientUi {
    /// Shows the failure for five seconds while `key` is still the pane's incarnation; a late
    /// answer for a departed incarnation says nothing.
    pub(super) fn note_control_action_failure(
        &mut self,
        key: &PaneRef,
        action: ControlAction,
        failure: ControlActionFailure,
    ) -> bool {
        let current = self.state.as_ref().is_some_and(|state| {
            state
                .pane_record(key.pane())
                .is_some_and(|record| record.pane_ref() == *key)
        });
        if !current || (action == ControlAction::Resize && self.pane_ended(key)) {
            return false;
        }
        let notice = match (action, failure) {
            (ControlAction::Input | ControlAction::Paste, ControlActionFailure::NotDone) => {
                WorkbenchClientNotice::TerminalInputNotSent
            }
            (ControlAction::Resize, ControlActionFailure::NotDone) => {
                WorkbenchClientNotice::TerminalResizeNotDone
            }
            (_, ControlActionFailure::Unknown) => WorkbenchClientNotice::TerminalActionUnknown,
        };
        let until = self.clock.now().checked_add(Duration::from_secs(5));
        let shown = until.map(|until| (notice, until));
        match action {
            ControlAction::Input | ControlAction::Paste => self.command_notice.set(shown),
            ControlAction::Resize => self.command_notice.set_for_resize(shown, key.clone()),
        }
        true
    }

    /// Takes away the notice about a refused resize of `key`'s terminal, which has ended.
    pub(super) fn retract_resize_failure(&mut self, key: &PaneRef) {
        self.command_notice.clear_resize_of(key);
    }

    fn pane_ended(&self, key: &PaneRef) -> bool {
        self.projections
            .iter()
            .any(|projection| &projection.key == key && projection.value.end().is_some())
    }
}
