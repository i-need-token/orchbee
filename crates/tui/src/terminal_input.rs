//! Routes decoded host events to current Client capture owners and terminal forwarding.
//! Workbench owns the input port and feature state; terminal events own pure byte parsing.

// module-layer: input

use crate::client_view::ClientView;
pub use crate::terminal_events::{
    DecodedItem, DecodedKind, HostReply, LegacyDecoder, MouseAction, MouseButton, MouseEvent,
    PaneEncode, PaneMouseEvent, encode_cursor_arrows, encode_pane_report,
};
use crate::terminal_events::{decoder, mouse, utf8};
use crate::workbench_client::RenameEdit;
use crate::workbench_client::input::navigation_holds_input;
pub use crate::workbench_client::input::{
    BoardAction, CopyAction, LayoutAction, MenuAction, ProcessesGesture, RenameAction,
    SettingsAction, SetupAction, SurfaceAction, TabAction, WorktreeAction,
};
#[cfg(any(test, feature = "test-support"))]
pub use crate::workbench_client::input::{
    CloseDecision, PointerFrameFacts, PointerPane, PointerProbe, PointerSelectionIntent,
    PointerTab, TerminalInputUnavailable,
};
pub use crate::workbench_client::input::{
    ModeRequest, PaneAdmission, PaneInput, PointerCaptureRequest, SurfaceInput, TerminalInputPort,
    TerminalObservation, TextEntry, UnavailableTerminalInputPort,
};
use crate::workbench_state::rename_draft::RenameDraftToken;
use crate::workbench_state::workspace_setup::{SetupEdit, SetupToken};
mod dispatcher;
mod modal;
pub use dispatcher::InputDispatcher;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DispatchOutcome {
    Continue,
    Exit,
}

/// Test helper: drives the real `InputDispatcher` path so tests exercise the
/// same decode → ownership → dispatch rules as production, instead of a
/// parallel byte-level loop.
#[cfg(any(test, feature = "test-support"))]
pub(crate) fn dispatch_input<Port: TerminalInputPort + ?Sized, LayoutError>(
    dispatcher: &mut InputDispatcher,
    view: &mut ClientView,
    input: &[u8],
    terminal_input: &mut Port,
    now: orchbee_client_exchange::time::Instant,
    mut after_layout_change: impl FnMut(&mut ClientView, &mut Port) -> Result<(), LayoutError>,
) -> Result<DispatchOutcome, LayoutError> {
    dispatcher.dispatch(
        view,
        input,
        terminal_input,
        now,
        |view, port| after_layout_change(view, port).map(|()| false),
        &mut |_| Ok(()),
    )
}

fn forward_or_report(
    view: &mut ClientView,
    input: &[u8],
    terminal_input: &mut (impl TerminalInputPort + ?Sized),
) {
    if navigation_holds_input(view, terminal_input) {
        return;
    }
    terminal_input.observe_terminal(TerminalObservation::KeyboardIntent);
    match terminal_input.forward(input) {
        Ok(()) => {}
        Err(_) => view.report_terminal_input_unavailable(),
    }
}

/// A paste for the focused terminal goes as one paste, under the admission typed input meets; an
/// empty paste has nothing to send.
fn paste_or_report(
    view: &mut ClientView,
    text: &str,
    terminal_input: &mut (impl TerminalInputPort + ?Sized),
) {
    if text.is_empty() || navigation_holds_input(view, terminal_input) {
        return;
    }
    terminal_input.observe_terminal(TerminalObservation::KeyboardIntent);
    match terminal_input.paste(text) {
        Ok(()) => {}
        Err(_) => view.report_terminal_input_unavailable(),
    }
}

impl ClientView {
    /// Whether something else holds the keyboard, so a login notice waits: the picker or a login
    /// question, another overlay, a mode, copy mode, a native capture, sidebar navigation, the Tab
    /// list or an armed prefix.
    pub fn login_notice_held(&self, port: &(impl TerminalInputPort + ?Sized)) -> bool {
        self.machines.open
            || self.machines.login_shown()
            || self.machines.move_shown()
            || self.machines.refusal_shown()
            || self.machines.left_terminals_shown()
            || self.overlay().is_some()
            || self.prefix_active()
            || self.surface_owns_input()
            || port.copy_mode_active()
            || port.native_capture_claims().exclusive_any()
    }
}

#[cfg(test)]
mod tests;
