//! Keys go only to the terminal this window types into. Once another window or an Agent moves that
//! terminal elsewhere, typing stops: keys follow it nowhere and never reach what its Panel shows
//! next, until the person clicks or acts in this window. A terminal that closes, or starts again in
//! its place, stops nothing. The outer terminal composes input-method text, so no composition is
//! pending here to cancel. `apps/orchbee/docs/workbench-client-runtime.md` owns the rule.

use super::WorkbenchClientUi;
use crate::localization::WorkbenchClientNotice;
use orchbee_workbench_protocol::{Snapshot, TerminalPresentationId};
use std::time::Duration;

/// How long the notice that typing stopped shows, from the move and from each key it drops.
const NOTICE: Duration = Duration::from_secs(5);

#[derive(Debug, Default)]
pub(super) struct TypingHold {
    /// The terminal this window last typed into, until the person acts again.
    typed_into: Option<TerminalPresentationId>,
    /// Whether that terminal moved elsewhere, which stops typing until the person acts.
    held: bool,
}

impl TypingHold {
    /// Whether the terminal last typed into moved elsewhere: `focused`, what the focused Panel
    /// shows now, is another, and `snapshot` still lays it out somewhere. Typing stops then; a
    /// terminal `snapshot` no longer holds, closed or started again in its place, stops nothing.
    fn observe(&mut self, focused: Option<&TerminalPresentationId>, snapshot: &Snapshot) -> bool {
        let Some(typed) = self.typed_into.as_ref() else {
            return false;
        };
        if focused == Some(typed) {
            return false;
        }
        let moved = lays_out(snapshot, typed);
        self.typed_into = None;
        self.held |= moved;
        moved
    }
}

impl WorkbenchClientUi {
    /// The terminal the focused Panel shows, which typed keys reach.
    fn focused_terminal(&self) -> Option<TerminalPresentationId> {
        let state = self.state.as_ref()?;
        state
            .focus_panel_id()
            .and_then(|panel| state.shown_presentation_id(panel))
            .cloned()
    }

    /// Records that keys went to the terminal the focused Panel shows, while the Session serves
    /// the Area commands, which move a terminal without its window.
    pub(super) fn note_typed(&mut self) {
        if self.serves_area_commands() {
            self.typing.typed_into = self.focused_terminal();
        }
    }

    /// The person acted in this window: what it shows next is theirs to type into.
    pub(super) fn release_typing(&mut self) {
        self.typing = TypingHold::default();
    }

    /// Stops typing once the terminal this window typed into moved elsewhere, and says so.
    pub(super) fn observe_typed_terminal(&mut self) -> bool {
        if self.typing.typed_into.is_none() {
            return false;
        }
        let focused = self.focused_terminal();
        let Some(state) = self.state.as_ref() else {
            return false;
        };
        if !self
            .typing
            .observe(focused.as_ref(), state.cache().canonical_snapshot())
        {
            return false;
        }
        self.note_typing_stopped();
        true
    }

    /// Whether typing stopped, which drops what is typed or pasted and says why again.
    pub(super) fn typing_stopped(&mut self) -> bool {
        if self.typing.held {
            self.note_typing_stopped();
        }
        self.typing.held
    }

    fn note_typing_stopped(&mut self) {
        self.command_notice.set(
            self.clock
                .now()
                .checked_add(NOTICE)
                .map(|until| (WorkbenchClientNotice::TypingStopped, until)),
        );
    }
}

/// Whether `snapshot` still lays out `presentation` in some Panel of the Session.
fn lays_out(snapshot: &Snapshot, presentation: &TerminalPresentationId) -> bool {
    snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| &context.tabs)
        .flat_map(|tab| tab.root.panels())
        .flat_map(|panel| panel.presentations())
        .any(|candidate| &candidate.presentation_id == presentation)
}

#[cfg(test)]
mod tests;
