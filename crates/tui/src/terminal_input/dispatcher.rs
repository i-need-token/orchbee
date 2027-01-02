//! Owns packet-level keyboard, pointer, modal, and host-reply routing against current capture
//! claims and the last drawn interaction map. It preserves release and unread-tail ownership
//! without executing backend commands or bypassing feature admission.

use orchbee_client_exchange::time::Instant;

use crate::client_view::{
    ClientAction, ClientActionDisposition, ClientKey, ClientView, KeyCode, KeyKind, Modifiers,
    PrefixInput, ShellCommand,
};
use crate::tui_composition::{
    CaptureOwner, ClientCaptureClaims, WorkbenchCaptureOwner, project_capture,
};
use crate::tui_hit_map::{FrameHitMap, InteractionTarget, PrimaryContract};
use crate::tui_pointer::{
    CancelledModalEvent, MotionObservability, PointerOutcome, PointerState, ReleaseOwnership,
};
use crate::workbench_state::workspace_setup::SetupStage;

use super::{
    BoardAction, CopyAction, DispatchOutcome, HostReply, LayoutAction, MenuAction, ModeRequest,
    PageGesture, PaneAdmission, PaneInput, PointerCaptureRequest, RenameAction, RenameDraftToken,
    RenameEdit, SettingsAction, SetupAction, SetupEdit, SetupToken, SurfaceAction, SurfaceInput,
    TabAction, TerminalInputPort, TerminalObservation, TextEntry, WorktreeAction,
    decoder::{DecodedItem, DecodedKind, LegacyDecoder},
    forward_or_report,
    modal::{ModalCapacity, ModalDecoder, ModalInputEvent},
    paste_or_report,
};

mod clipboard;
mod fenced_chord;
mod navigator;
mod tab_list;

struct ActionDecision {
    transition: crate::client_view::ClientTransition,
    captured: Option<crate::workbench_client::input::CapturedClientAction>,
}

impl From<crate::client_view::ClientTransition> for ActionDecision {
    fn from(transition: crate::client_view::ClientTransition) -> Self {
        Self {
            transition,
            captured: None,
        }
    }
}

#[derive(Default)]
pub struct InputDispatcher {
    navigator: navigator::Capture,
    graphics: crate::terminal_graphics::Probe,
    pointer_admission: crate::terminal_pointer_admission::Probe,
    grapheme_clustering: crate::terminal_grapheme_admission::Probe,
    /// Set once an enable reached the outer terminal; the next frame repaints every cell.
    full_repaint_pending: bool,
    /// Set once a probe settled without its answer; the frame is rewritten once none is pending.
    unanswered_probe: bool,
    /// The next frame writes every cell in place over text a host printed for a query.
    rewrite_pending: bool,
    /// The outer terminal prints queries it cannot parse, so it receives no capability probe.
    host_queries_withheld: bool,
    host_appearance: crate::terminal_host_appearance::Probe,
    /// The outer terminal's clipboard: its probe, paste events, reads, and the input held behind
    /// them.
    clipboard: clipboard::Clipboard,
    /// Reads the host's own appearance once the probe's deadline passes unanswered.
    system_appearance: Option<fn() -> crate::host_appearance::HostAppearance>,
    host_background: Option<u32>,
    pointer_capture: PointerCaptureRequest,
    /// A real button-free report is independent of optional DECRQM support on
    /// the admitted Windows console endpoint. It grants presentation only.
    native_motion_observed: bool,
    /// A failed level switch may have emitted a prefix. Runtime must exit and
    /// lifecycle cleanup must settle it; input never retries that transition.
    pointer_transition_failed: bool,
    graphics_replies: Vec<crate::terminal_graphics::Reply>,
    graphics_reply_overflow: bool,
    decoder: ModalDecoder,
    keys: LegacyDecoder,
    epoch: Option<ModalEpoch>,
    /// A modal press owns its release even after the modal has submitted.
    modal_release: Option<super::MouseButton>,
    /// Decoded bytes of the in-flight packet that still owe an ordered
    /// forward; always drained before `dispatch`/`synchronize` returns.
    pending: Vec<u8>,
    /// An open confirmation captured the current packet whole, so every
    /// later item of the same read stays swallowed.
    confirm_packet: bool,
    /// A visible Client control owns the rest of its decision packet.
    pointer_packet: bool,
    machine_packet: bool,
    /// The Agent row the last click activated and when, which a second click soon after on the
    /// same row turns into a double-click.
    last_agent_click: Option<(crate::machine_picker::SidebarTarget, Instant)>,
    sidebar_packet: bool,
    sidebar_owned: bool,
    sidebar_cancel_capture: bool,
    popup_packet: bool,
    copy_packet: bool,
    copy_owned: bool,
    settings_packet: bool,
    settings_cancel_capture: bool,
    /// The clicks on Settings rows, so a row knows a click that repeats the one before it.
    settings_clicks: crate::tui_pointer::MultiClick<crate::native_settings::Row>,
    menu_packet: bool,
    /// A cancelled menu was still the painted input surface. Capture reads until a fresh frame.
    menu_cancel_capture: bool,
    /// Search opened over the sidebar, which has the keys again when Search closes without
    /// taking a row.
    search_over_sidebar: bool,
    menu_release: Option<super::MouseButton>,
    /// Prefix chords a decision packet fenced; they resolve once the keyboard is free again.
    fenced_chords: fenced_chord::FencedChords,
    popup_owned: Option<orchbee_workbench_protocol::WorkbenchRequestId>,
    /// Pointer ownership: capture flag, last-drawn hit map, gesture
    /// lifecycle, and the bounded wheel stream.
    pointer: PointerState,
    /// Conservative repaint decision for the most recently completed input packet.
    dispatch_redraw: bool,
    /// Set only by the ordinary pointer path for one button-free motion item.
    item_idle_motion: Option<bool>,
    /// Last observed result of the shared stateless compositor. This only
    /// detects presentation-map edges; owner selection is always recomputed.
    capture_owner: Option<CaptureOwner>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum ModalEpoch {
    Rename(RenameDraftToken),
    Setup(SetupToken),
    Worktree(crate::workbench_state::worktree_launch::WorktreeToken),
}

struct ProjectedCaptureItem {
    owner: CaptureOwner,
    item: DecodedItem,
    now: Instant,
}

#[cfg(test)]
mod tests;

/// The key that copies the focused pane's selection before it can interrupt the program, as
/// Windows terminals do. Other hosts keep their own copy chord and always pass Ctrl+C on.
const SELECTION_COPY_KEY: Option<crate::client_view::Binding> = if cfg!(windows) {
    Some(crate::client_view::Binding::new(
        KeyCode::Char('c'),
        Modifiers::CTRL,
    ))
} else {
    None
};

/// Whether `event` presses a mouse button, as a wheel step or a movement does not.
fn presses_button(event: super::MouseEvent) -> bool {
    event.action == super::MouseAction::Press
        && matches!(
            event.button,
            super::MouseButton::Left | super::MouseButton::Middle | super::MouseButton::Right
        )
}

/// Whether `item` is the person typing, pasting or pressing a button, which releases, movements and
/// the outer terminal's own reports are not.
fn person_acts(item: &DecodedItem) -> bool {
    match &item.kind {
        DecodedKind::Key(event) => event.kind != KeyKind::Release,
        DecodedKind::Mouse(event) => presses_button(*event),
        DecodedKind::Paste { .. } | DecodedKind::ImagePaste(_) => true,
        _ => false,
    }
}

/// Adapts one decoded item to the confirmation port's decision vocabulary. Only
/// legal single keys convert; every other complete item (modified keys,
/// other navigation keys, paste runs, non-decision sequences) maps to `Other` so an
/// open confirmation swallows it without a decision — never a tail leak.
fn client_key(item: &DecodedItem) -> ClientKey {
    match item.kind {
        DecodedKind::Key(event) if event.kind != KeyKind::Release => {
            let (code, mods) = (event.code, event.mods);
            // Legacy CR is the canonical Ctrl+M alias. Named protocol Enter
            // must itself be unmodified; Ctrl+Enter is a distinct report.
            if (code == KeyCode::Enter && mods == Modifiers::NONE)
                || (code == KeyCode::Char('m') && mods == Modifiers::CTRL)
            {
                ClientKey::Enter
            } else if (code == KeyCode::Tab && mods == Modifiers::NONE)
                || (code == KeyCode::Char('i') && mods == Modifiers::CTRL)
            {
                ClientKey::Tab
            } else if mods == Modifiers::NONE {
                match code {
                    KeyCode::Char(c) => ClientKey::Plain(c),
                    KeyCode::Space => ClientKey::Plain(' '),
                    KeyCode::Left => ClientKey::Left,
                    KeyCode::Right => ClientKey::Right,
                    KeyCode::Esc => ClientKey::Escape,
                    _ => ClientKey::Other,
                }
            } else if code == KeyCode::Char('b') && mods == Modifiers::CTRL {
                ClientKey::ControlB
            } else {
                ClientKey::Other
            }
        }
        _ => ClientKey::Other,
    }
}

/// The single C0 byte a literal-prefix forward emits for the chord.
fn literal_chord_byte(item: &DecodedItem) -> Option<u8> {
    match item.kind {
        DecodedKind::Key(event) => match event.normalized() {
            (KeyCode::Char(c @ 'a'..='z'), mods) if mods == Modifiers::CTRL => Some(c as u8 - 0x60),
            (KeyCode::Char(' '), mods) if mods == Modifiers::CTRL => Some(0x00),
            _ => None,
        },
        _ => None,
    }
}

impl InputDispatcher {
    /// Called between frames; retire an unknown write rather than replaying it.
    pub fn synchronize_host_background<E>(
        &mut self,
        theme: &crate::tui_theme::Theme,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), E>,
    ) -> Result<(), E> {
        let background = theme.host_background();
        if self.host_background == background {
            return Ok(());
        }
        self.host_background = background;
        mode(ModeRequest::HostBackground(background))
    }

    fn projected_capture(
        _view: &ClientView,
        port: &(impl TerminalInputPort + ?Sized),
    ) -> Option<CaptureOwner> {
        let client = ClientCaptureClaims::default();
        let client = client
            .with_machine(_view.machines.captures())
            .with_sessions(_view.sessions.captures());
        let native = port
            .native_capture_claims()
            .with_copy(port.copy_mode_active());

        project_capture(client, native)
    }

    fn modal_remaining(port: &mut (impl TerminalInputPort + ?Sized), epoch: ModalEpoch) -> usize {
        use crate::workbench_client::CaptureContext;

        match epoch {
            ModalEpoch::Rename(token) => {
                match port.native_capture_context(WorkbenchCaptureOwner::Rename) {
                    Some(crate::workbench_client::CaptureContext::Rename(context))
                        if context.token == token =>
                    {
                        context.remaining_scalars
                    }
                    _ => 0,
                }
            }
            ModalEpoch::Setup(token) => {
                match port.native_capture_context(WorkbenchCaptureOwner::Setup) {
                    Some(CaptureContext::Setup(context)) if context.token == token => {
                        if context.stage == SetupStage::QuickDirectory {
                            context.remaining_bytes
                        } else {
                            context.remaining_scalars
                        }
                    }
                    _ => 0,
                }
            }
            ModalEpoch::Worktree(token) => {
                match port.native_capture_context(WorkbenchCaptureOwner::Worktree) {
                    Some(CaptureContext::Worktree(context)) if context.token == token => {
                        context.remaining_bytes
                    }
                    _ => 0,
                }
            }
        }
    }

    fn settle_settings_closed(&mut self, port: &mut (impl TerminalInputPort + ?Sized)) {
        self.settings_clicks.clear();
        self.settings_packet = true;
        self.settings_cancel_capture = true;
        self.keys.capture_pending();
        self.pointer.invalidate_map_with_port(port);
    }
    fn settle_action_menu_closed(&mut self, port: &mut (impl TerminalInputPort + ?Sized)) {
        self.menu_packet = true;
        self.menu_cancel_capture = true;
        self.keys.capture_pending();
        self.pointer.invalidate_map_with_port(port);
    }
    /// Completes input decided before this packet boundary: pastes the outer terminal's
    /// clipboard settled and the input held behind them, an action menu choice that became
    /// available, then prefix chords a decision packet fenced.
    pub fn complete_deferred_input<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<Option<DispatchOutcome>, Error> {
        let clipboard = self.pump_clipboard(view, port, now, after_layout, mode)?;
        if clipboard == Some(DispatchOutcome::Exit) {
            return Ok(clipboard);
        }
        if let Some(outcome) = self.complete_action_menu(view, port, now, after_layout, mode)? {
            return Ok(Some(outcome));
        }
        Ok(self
            .replay_fenced_chords(view, port, now, after_layout, mode)?
            .or(clipboard))
    }

    fn complete_action_menu<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<Option<DispatchOutcome>, Error> {
        let action = port.take_action_menu_action(view.pointer_released());
        // Search over the sidebar leaves it once it takes a row, as a chosen sidebar row does.
        if self.search_over_sidebar
            && let Some(chosen) = port.action_menu_closed_by_choice()
        {
            self.search_over_sidebar = false;
            if chosen {
                view.dismiss_focus_modes();
                after_layout(view, port)?;
            }
        }
        // A chosen Agent or Workspace goes where a press on its sidebar row goes.
        if let Some(target) = port.take_search_place()
            && view.machines.go_to_search_place(&target)
        {
            self.machine_packet = true;
            self.keys.capture_pending();
            self.pointer.invalidate_map_with_port(port);
        }
        let Some(action) = action else {
            return Ok(None);
        };
        self.settle_action_menu_closed(port);
        let (intent, captured) = action.into_parts();
        let transition = view.decide_action(intent);
        let decision = ActionDecision {
            transition,
            captured,
        };
        self.apply_transition(view, port, now, decision, None, after_layout, mode)
            .map(Some)
    }
    fn host_reply(
        &mut self,
        reply: HostReply,
        now: Instant,
    ) -> Option<crate::host_appearance::HostAppearance> {
        match reply {
            HostReply::Graphics(reply) => {
                self.graphics.reply(reply, now);
                if matches!(reply, crate::terminal_graphics::Reply::Kitty { .. }) {
                    if self.graphics_replies.len() < 128 {
                        self.graphics_replies.push(reply);
                    } else {
                        self.graphics_reply_overflow = true;
                    }
                }
                None
            }
            HostReply::Pointer(reply) => {
                self.pointer_admission.observe(reply, now);
                None
            }
            HostReply::Grapheme(reply) => {
                self.grapheme_clustering.observe(reply, now);
                None
            }
            HostReply::Appearance(reply) => self.host_appearance.observe(reply, now),
            HostReply::Clipboard(reply) => {
                self.observe_clipboard(*reply, now);
                None
            }
        }
    }

    /// Starts the endpoint's only host-color query before its first frame is drawn. Should the
    /// terminal not answer by the deadline, `system` reads the host's own appearance.
    pub fn begin_host_appearance<Error>(
        &mut self,
        now: Instant,
        system: fn() -> crate::host_appearance::HostAppearance,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<(), Error> {
        if let Some(query) = self.host_appearance.begin(now) {
            self.system_appearance = Some(system);
            mode(ModeRequest::AppearanceQuery(query))?;
        }
        Ok(())
    }
    pub fn take_graphics_replies(&mut self) -> (Vec<crate::terminal_graphics::Reply>, bool) {
        (
            std::mem::take(&mut self.graphics_replies),
            std::mem::take(&mut self.graphics_reply_overflow),
        )
    }
    pub fn activate_graphics_probe(&mut self, id: u32) {
        if !self.host_queries_withheld {
            self.graphics.activate(id);
        }
    }
    /// Withholds the graphics probe and both DECRQM queries from an outer terminal known to print
    /// queries it cannot parse. Each capability keeps the value an unanswered probe settles to.
    pub fn withhold_host_queries(&mut self) {
        self.host_queries_withheld = true;
    }
    pub fn graphics_facts(&self) -> crate::terminal_graphics::Facts {
        self.graphics.facts()
    }
    pub fn query_graphics<Error>(
        &mut self,
        cells: (u16, u16),
        now: Instant,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<bool, Error> {
        let previous = self.graphics.facts();
        if let Some(query) = self.graphics.query(cells, now) {
            mode(ModeRequest::GraphicsQuery(query))?;
        }
        Ok(self.graphics.facts() != previous)
    }

    /// Starts this endpoint's sole pointer capability query after the
    /// ButtonOnly baseline is known to be active.
    pub fn begin_pointer_admission<Error>(
        &mut self,
        now: Instant,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<(), Error> {
        if self.pointer_capture == PointerCaptureRequest::ButtonOnly
            && !self.host_queries_withheld
            && let Some(query) = self.pointer_admission.begin(now)
        {
            mode(ModeRequest::PointerAdmissionQuery(query))?;
        }
        Ok(())
    }

    /// Starts the endpoint's sole grapheme-clustering query at startup, inside the same
    /// reply window as the pointer query.
    pub fn begin_grapheme_clustering<Error>(
        &mut self,
        now: Instant,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<(), Error> {
        if !self.host_queries_withheld
            && let Some(query) = self.grapheme_clustering.begin(now)
        {
            mode(ModeRequest::GraphemeQuery(query))?;
        }
        Ok(())
    }

    /// Enables grapheme clustering once an admitting Reset report has arrived. Returns whether
    /// the enable was sent, so the frame it changes is redrawn.
    fn synchronize_grapheme_clustering<Error>(
        &mut self,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<bool, Error> {
        if self.grapheme_clustering.take_enable() {
            mode(ModeRequest::EnableGraphemeClustering)?;
            // Frames drawn before the outer terminal had 2027 on may hold stale clusters.
            self.full_repaint_pending = true;
            return Ok(true);
        }
        Ok(false)
    }

    /// Whether the next frame must repaint every cell, once per admitted enable.
    pub fn full_repaint_pending(&self) -> bool {
        self.full_repaint_pending
    }

    /// Whether the next frame must write every cell in place, without clearing first.
    pub fn rewrite_pending(&self) -> bool {
        self.rewrite_pending
    }

    /// Clears the pending full repaint once the frame that repainted every cell is painted.
    pub fn clear_full_repaint(&mut self) {
        self.full_repaint_pending = false;
        self.rewrite_pending = false;
    }

    /// A host that cannot parse a query may print it as text, which no later diff would cover. A
    /// probe that settled without its answer therefore owes one rewrite of every cell, taken once
    /// no probe is still pending so the startup probes share it. A host that answers every probe
    /// is never rewritten.
    fn settle_unanswered_probes(&mut self) -> bool {
        self.unanswered_probe |= self.graphics.take_unanswered()
            | self.pointer_admission.take_unanswered()
            | self.grapheme_clustering.take_unanswered()
            | self.clipboard.take_unanswered();
        if !self.unanswered_probe
            || self.graphics.pending()
            || self.pointer_admission.pending()
            || self.grapheme_clustering.pending()
            || self.host_appearance.pending()
            || self.clipboard.pending()
        {
            return false;
        }
        self.unanswered_probe = false;
        self.rewrite_pending = true;
        true
    }

    fn admitted_pointer_capture(&self) -> PointerCaptureRequest {
        if self.pointer_admission.any_motion_admitted() {
            PointerCaptureRequest::AnyMotion
        } else {
            PointerCaptureRequest::ButtonOnly
        }
    }

    fn pointer_observability(&self, request: PointerCaptureRequest) -> MotionObservability {
        match request {
            PointerCaptureRequest::AnyMotion => MotionObservability::AnyMotion,
            PointerCaptureRequest::MenuMotion => MotionObservability::AnyMotion,
            PointerCaptureRequest::ButtonOnly if self.native_motion_observed => {
                MotionObservability::AnyMotion
            }
            PointerCaptureRequest::Release | PointerCaptureRequest::ButtonOnly => {
                MotionObservability::ButtonOnly
            }
        }
    }

    /// Global motion follows capability admission. An already armed capturing menu may also
    /// request motion with button fallback; a released pointer is never implicitly re-armed.
    /// Every mode effect precedes publication, including menu exit and late probe settlement.
    fn synchronize_pointer_admission<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &ClientView,
        port: &Port,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<(), Error> {
        if self.pointer_transition_failed
            || matches!(
                self.pointer_capture,
                PointerCaptureRequest::Release | PointerCaptureRequest::AnyMotion
            )
        {
            return Ok(());
        }
        let request = self.admitted_pointer_capture();
        let request = if request == PointerCaptureRequest::ButtonOnly
            && Self::projected_capture(view, port)
                == Some(CaptureOwner::Native(WorkbenchCaptureOwner::ActionMenu))
        {
            PointerCaptureRequest::MenuMotion
        } else {
            request
        };

        if self.pointer_capture == request {
            return Ok(());
        }
        if let Err(error) = mode(ModeRequest::PointerCapture(request)) {
            self.pointer_transition_failed = true;
            return Err(error);
        }
        self.pointer_capture = request;
        self.pointer
            .set_motion_observability(self.pointer_observability(request));
        Ok(())
    }
    pub fn machine_surface_changed(&mut self) {
        self.keys.capture_pending();
        self.pointer.invalidate_map();
    }

    /// The shell settles the armed flag after the terminal mode write
    /// succeeded, so client state never claims a capture the host did not
    /// actually take.
    #[cfg(any(test, feature = "test-support"))]
    pub fn set_pointer_capture(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        enabled: bool,
    ) {
        self.settle_pointer_capture(
            view,
            port,
            if enabled {
                PointerCaptureRequest::ButtonOnly
            } else {
                PointerCaptureRequest::Release
            },
        );
    }

    /// Publishes the exact tracking level after its lifecycle request has
    /// completed. Direct fixture callers retain the ButtonOnly helper above.
    pub fn settle_pointer_capture(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        request: PointerCaptureRequest,
    ) {
        let enabled = request != PointerCaptureRequest::Release;
        if !enabled {
            let closing = port
                .native_capture_claims()
                .contains(WorkbenchCaptureOwner::ActionMenu);
            port.surface_action(SurfaceAction::ActionMenu(MenuAction::Cancel));
            self.menu_release = None;
            if closing {
                self.settle_action_menu_closed(port);
            }
        }
        self.pointer
            .set_motion_observability(self.pointer_observability(request));
        self.pointer.set_capture_with_port(port, enabled);
        view.settle_pointer_released(!enabled);
        self.pointer_capture = request;
        self.pointer_transition_failed = false;
    }

    #[cfg(test)]
    pub(crate) fn set_pointer_motion_observability(
        &mut self,
        observability: crate::tui_pointer::MotionObservability,
    ) {
        self.pointer.set_motion_observability(observability);
    }

    pub fn pointer_projection(&self) -> crate::tui_hit_map::PointerProjection {
        self.pointer.projection()
    }

    pub fn take_pointer_projection_redraw(&mut self) -> bool {
        self.pointer.take_projection_redraw()
    }

    pub const fn dispatch_requested_redraw(&self) -> bool {
        self.dispatch_redraw
    }

    /// The renderer's finished frame map becomes the resolution authority.
    pub fn publish_hit_map(&mut self, map: FrameHitMap) {
        self.settings_cancel_capture = false;
        {
            if self.navigator.owned {
                self.navigator.unpresented = map.navigator_paint().is_none();
            } else {
                self.navigator.cancel_capture = false;
            }
            self.menu_cancel_capture = false;
            self.sidebar_cancel_capture = false;
        }
        self.pointer.publish(map);
    }

    /// A layout change or pending redraw drops the recorded regions:
    /// until the next publish, pointer events drop instead of misrouting.
    pub fn invalidate_hit_map(&mut self, port: &mut (impl TerminalInputPort + ?Sized)) {
        self.pointer.invalidate_map_with_port(port);
    }

    /// Keeps an already published `panel_held` Chrome/Strip map active while a deferred
    /// `NavigationHold::Frame` tick leaves the painted pixels unchanged; otherwise drops the map.
    pub fn invalidate_hit_map_preserving_panel_held(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
    ) {
        self.pointer.invalidate_map_preserving_panel_held(port);
    }

    /// A Client control step changed what the next frame paints: the recorded regions drop as
    /// for any layout change, while an admitted divider drag waits for that frame to keep or
    /// end it.
    pub fn invalidate_hit_map_for_control(&mut self, port: &mut (impl TerminalInputPort + ?Sized)) {
        self.pointer.invalidate_map_for_control(port);
    }

    /// Ends an admitted pointer selection before the shell exits while the
    /// surface that owns it is still available.
    pub fn cancel_pointer(&mut self, port: &mut (impl TerminalInputPort + ?Sized)) {
        self.pointer.cancel_selection(port);
        {
            self.pointer.cancel_divider();
            self.pointer.cancel_sidebar_width();
            self.pointer.cancel_child_drawer();
            self.pointer.cancel_floating_box();
            self.pointer.cancel_tab_drag();
            self.pointer.cancel_content_drag();
            self.pointer.cancel_sidebar_reorder();
        }
    }

    pub fn sidebar_reorder_preview(&self) -> Option<crate::tui_pointer::SidebarReorderPreview> {
        self.pointer.sidebar_reorder_preview()
    }

    /// Before a frame paints, shows a sidebar drag's live order, or restores the native one once
    /// no drag shows it. Running after the native observation lets an admitted drop hand its order
    /// to the pending-move projection without passing through the old one.
    pub fn show_sidebar_reorder(&self, view: &mut ClientView) -> bool {
        view.machines.preview_sidebar_reorder(
            self.pointer.sidebar_reorder_order(),
            self.pointer.sidebar_reorder_held(),
        )
    }

    pub fn resize_projection(&self) -> crate::tui_layout::ResizeProjection {
        self.pointer.resize_projection()
    }

    pub fn resize_presentation_allowed(&self) -> bool {
        self.pointer.resize_presentation_allowed()
    }

    /// Immutable preview supplied by the gesture owner for one paint pass.
    pub fn divider_preview(&self) -> Option<&crate::tui_layout::DividerDrag> {
        self.pointer.divider_preview()
    }

    pub fn tab_drag_preview(&self) -> Option<crate::tui_hit_map::TabDragPreview> {
        self.pointer.tab_drag_preview()
    }

    pub fn content_drag_preview(&self) -> Option<crate::tui_hit_map::ContentDragPreview> {
        self.pointer.content_drag_preview()
    }

    /// Whether the pointer holds a press on a Tab, a Panel's title or a link, whose click or drag
    /// lasts only while the Workbench and the terminal read as they did at the press.
    pub fn press_held(&self) -> bool {
        self.pointer.tab_drag_captured()
            || self.pointer.content_drag_captured()
            || self.pointer.link_press_held()
    }

    pub fn sidebar_width_preview(&self) -> Option<&crate::tui_layout::SidebarWidthDrag> {
        self.pointer.sidebar_width_preview()
    }

    /// The move or size of a floating window's box the pointer holds.
    pub fn floating_box_preview(&self) -> Option<&crate::tui_layout::FloatingBoxDrag> {
        self.pointer.floating_box_preview()
    }

    /// The move of a separator between Areas of Tabs the pointer holds.
    pub fn area_separator_preview(&self) -> Option<&crate::tui_layout::AreaSeparatorDrag> {
        self.pointer.area_separator_preview()
    }

    /// Detects an edge in the shared composition result. The cached value is
    /// only a map/packet fence; the next owner is always recomputed from the
    /// current claims rather than selected from this history.
    fn settle_capture_edge<Port: TerminalInputPort + ?Sized>(
        &mut self,
        view: &ClientView,
        port: &mut Port,
    ) -> bool {
        let current = Self::projected_capture(view, port);
        let popup = if current == Some(CaptureOwner::Native(WorkbenchCaptureOwner::Popup)) {
            match port.native_capture_context(WorkbenchCaptureOwner::Popup) {
                Some(crate::workbench_client::CaptureContext::Popup(context)) => {
                    Some(context.id().clone())
                }
                _ => None,
            }
        } else {
            None
        };
        let popup_changed = popup != self.popup_owned;
        {
            self.popup_owned = popup;
        }
        if current == self.capture_owner && !popup_changed {
            return false;
        }

        let previous = std::mem::replace(&mut self.capture_owner, current);
        if current.is_some() && self.pointer.retire_covered_chrome_gesture() {
            self.pointer_packet = true;
        }
        if previous == Some(CaptureOwner::Native(WorkbenchCaptureOwner::Settings))
            && current != previous
        {
            self.settle_settings_closed(port);
        }
        if previous == Some(CaptureOwner::Native(WorkbenchCaptureOwner::ActionMenu))
            && current != previous
        {
            self.settle_action_menu_closed(port);
        }
        if previous == Some(CaptureOwner::Native(WorkbenchCaptureOwner::Popup))
            && (current != previous || popup_changed)
        {
            self.popup_packet = true;
        }
        if matches!(
            previous,
            Some(CaptureOwner::Machine | CaptureOwner::Sessions)
        ) && current != previous
        {
            self.machine_packet = true;
        }
        if matches!(
            previous,
            Some(CaptureOwner::Native(
                WorkbenchCaptureOwner::PanelClose
                    | WorkbenchCaptureOwner::TabClose
                    | WorkbenchCaptureOwner::WorkspaceClose
                    | WorkbenchCaptureOwner::LinkBox
                    | WorkbenchCaptureOwner::EndQuestion
            ))
        ) && current != previous
        {
            self.confirm_packet = true;
        }
        if previous == Some(CaptureOwner::Native(WorkbenchCaptureOwner::AgentBoard))
            && current != previous
        {
            self.pointer_packet = true;
        }
        self.keys.capture_pending();
        // A newly covering compositor owner revokes painted chrome authority,
        // but it does not own an already admitted pane gesture. Preserve that
        // gesture for its live-identity settlement while dropping the old map
        // and any queued list work.
        self.pointer.cancel_list_scroll();
        self.pointer.stale_map();
        true
    }

    #[cfg(test)]
    pub(crate) const fn pointer_capture_enabled(&self) -> bool {
        self.pointer.capture_enabled()
    }

    pub fn synchronize<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<bool, Error> {
        self.synchronize_input(view, port, now, mode, true)
    }

    /// A decision in the current packet, or a cancellation not yet repainted, owns the tail.
    fn packet_fenced(&self) -> bool {
        let fenced = self.confirm_packet || self.settings_packet || self.pointer_packet;
        fenced
            || self.navigator.packet
            || self.machine_packet
            || self.sidebar_packet
            || self.popup_packet
            || self.copy_packet
            || self.menu_packet
    }

    fn synchronize_input<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
        idle: bool,
    ) -> Result<bool, Error> {
        self.graphics.tick(now);
        self.pointer_admission.tick(now);
        self.grapheme_clustering.tick(now);
        self.clipboard.tick(now);
        self.synchronize_pointer_admission(view, port, mode)?;
        let grapheme_enabled = self.synchronize_grapheme_clustering(mode)?;
        let appearance_changed = if self.host_appearance.timeout(now).is_some() {
            let fallback = self
                .system_appearance
                .map_or(crate::host_appearance::HostAppearance::Unknown, |system| {
                    system()
                });

            let appearance = self
                .host_appearance
                .settle_fallback(fallback)
                .expect("appearance timeout owns one platform fallback settlement");
            self.unanswered_probe = true;
            view.configure_host_appearance(appearance)
        } else {
            false
        };
        let rewrite = self.settle_unanswered_probes();
        // An idle read is a packet boundary too: a `Released` guard left
        // over from an earlier packet ends here so the lease is returned
        // even when no further bytes ever arrive. A release produced by
        // this call's own reconcile still guards the current packet tail.
        self.decoder.end_released(now);
        let mut changed =
            appearance_changed | grapheme_enabled | rewrite | self.reconcile(view, port, now);
        if idle {
            let events = self.decoder.tick(now);
            changed |= !events.is_empty();
            self.take_modal_events(view, port, events, now);
            self.synchronize_pointer_admission(view, port, mode)?;
        }
        self.confirm_packet = false;
        self.pointer_packet = false;
        self.settings_packet = self.settings_cancel_capture;
        {
            self.machine_packet = false;
            self.sidebar_packet = self.sidebar_cancel_capture;
            self.popup_packet = false;
            self.copy_packet = false;
            self.menu_packet = self.menu_cancel_capture;
            self.navigator.packet = self.navigator.cancel_capture;
        }
        if idle {
            for item in self.keys.tick(now) {
                changed = true;
                if let Some(item) = self.hold_behind_clipboard(item) {
                    self.handle_item(view, port, now, item, &mut |_, _| Ok(false), mode)?;
                }
            }
        }
        self.flush_pending(view, port);
        if idle {
            changed |= self.pointer.flush_list_scroll(view, port);
        }
        let pointer_owner = Self::projected_capture(view, port);
        changed |= self.pointer.tick(view, port, now, pointer_owner);
        changed |= self.reconcile(view, port, now);
        self.synchronize_pointer_admission(view, port, mode)?;
        Ok(changed)
    }

    pub fn dispatch<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        input: &[u8],
        port: &mut Port,
        now: Instant,
        // True reports an observed viewport/visibility change, including within this read.
        mut after_layout: impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<DispatchOutcome, Error> {
        self.dispatch_redraw = true;
        self.item_idle_motion = None;
        let mut redraw = self.synchronize_input(view, port, now, mode, input.is_empty())?;
        let mut saw_item = false;
        let mut only_idle_motion = true;
        // Ready bytes resolve pending frames before idle timeouts, and a newly
        // available reversal precedes draining the previous list burst.
        if let Some(outcome) =
            self.complete_deferred_input(view, port, now, &mut after_layout, mode)?
        {
            redraw = true;
            only_idle_motion = false;
            if outcome == DispatchOutcome::Exit {
                return Ok(DispatchOutcome::Exit);
            }
        }
        // A new read packet begins: the modal's packet-tail guard ends at
        // this boundary, while an in-flight frame or an open ESC
        // disambiguation keeps ownership under its own rules.
        self.decoder.begin_packet(now);
        for byte in input.iter().copied() {
            redraw |= self.reconcile(view, port, now);
            let remaining = self
                .epoch
                .map_or(0, |epoch| Self::modal_remaining(port, epoch));
            let (captured, events) = self.decoder.push(byte, now, remaining);
            if captured || !events.is_empty() {
                redraw = true;
                only_idle_motion = false;
                self.flush_pending(view, port);
                self.take_modal_events(view, port, events, now);
                self.synchronize_pointer_admission(view, port, mode)?;
                redraw |= self.reconcile(view, port, now);
                if captured {
                    continue;
                }
            }
            // A frame opened inside a captured packet carries `owned`
            // provenance: it stays captured even when it completes in a
            // later read, while genuinely later input decodes normally.
            let owned = self.packet_fenced();
            for item in self.keys.push(byte, now, owned) {
                saw_item = true;
                self.item_idle_motion = None;
                let Some(item) = self.hold_behind_clipboard(item) else {
                    continue;
                };
                if let DispatchOutcome::Exit =
                    self.handle_item(view, port, now, item, &mut after_layout, mode)?
                {
                    self.flush_pending(view, port);
                    return Ok(DispatchOutcome::Exit);
                }
                self.synchronize_pointer_admission(view, port, mode)?;
                match self.item_idle_motion.take() {
                    Some(changed) => redraw |= changed,
                    None => {
                        redraw = true;
                        only_idle_motion = false;
                    }
                }
            }
        }
        self.flush_pending(view, port);
        // Queued pointer gestures and the wheel stream advance at the same
        // packet boundary the modal leases do.
        redraw |= self.pointer.flush_list_scroll(view, port);
        let pointer_owner = Self::projected_capture(view, port);
        redraw |= self.pointer.tick(view, port, now, pointer_owner);
        // The final pointer report may retire an input owner without a
        // following byte. Settle that edge before a frame can be published.
        redraw |= self.reconcile(view, port, now);
        if let Some(outcome) =
            self.complete_deferred_input(view, port, now, &mut after_layout, mode)?
        {
            redraw = true;
            only_idle_motion = false;
            if outcome == DispatchOutcome::Exit {
                return Ok(DispatchOutcome::Exit);
            }
        }
        self.synchronize_pointer_admission(view, port, mode)?;
        self.dispatch_redraw = redraw || !saw_item || !only_idle_motion;
        Ok(DispatchOutcome::Continue)
    }

    fn handle_projected_capture<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        projected: ProjectedCaptureItem,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<DispatchOutcome, Error> {
        use crate::workbench_client::CaptureContext;

        let ProjectedCaptureItem {
            owner,
            mut item,
            now,
        } = projected;

        if owner == CaptureOwner::Sessions {
            let mut regions_changed = false;
            match item.kind {
                DecodedKind::Key(key) => {
                    view.sessions.key(key);
                    regions_changed = true;
                }
                DecodedKind::Paste { text, .. } => {
                    view.sessions.paste(&text);
                    regions_changed = true;
                }
                DecodedKind::Mouse(event) if self.pointer.capture_enabled() => {
                    self.pointer.external_capture_event(event);
                    let decision = self.pointer.sessions_event(view, event);
                    self.capture_modal_release(event);
                    if event.action == super::MouseAction::Press
                        && matches!(
                            event.button,
                            super::MouseButton::Left
                                | super::MouseButton::Right
                                | super::MouseButton::Middle
                        )
                    {
                        self.modal_release = Some(event.button);
                    }
                    if decision {
                        self.machine_packet = true;
                        self.keys.capture_pending();
                        regions_changed = true;
                    }
                }
                _ => {}
            }
            // A closed switcher owns the rest of the packet, so no trailing byte reaches a pane.
            if !view.sessions.captures() {
                self.machine_packet = true;
                self.keys.capture_pending();
                regions_changed = true;
            }
            // A press, or the motion that shows a hover, keeps the painted page: dropping its map
            // would cancel the press before its release.
            if regions_changed {
                self.pointer.invalidate_map_with_port(port);
            }
            return Ok(DispatchOutcome::Continue);
        }
        if owner == CaptureOwner::Machine {
            let mut regions_changed = false;
            let login = view.machines.login().is_some()
                || view.machines.waiting_shown()
                || view.machines.move_shown()
                || view.machines.host_replacement_shown()
                || view.machines.refusal_shown()
                || view.machines.left_terminals_shown();
            match item.kind {
                DecodedKind::Key(key) => {
                    // Keyboard input settles at most one exposed wheel chunk
                    // at the common pre-dispatch boundary, then cancels the
                    // remainder before this edit reaches the Picker.
                    view.machines.key(key);
                    regions_changed = true;
                }
                DecodedKind::Paste { text, .. } => {
                    // A login field takes the run into its buffer and wipes the run.
                    // A login notice takes no paste; a management page's field takes it. A paste
                    // none of them takes is dropped.
                    let _dropped = view
                        .machines
                        .login_paste(text)
                        .and_then(|text| view.machines.waiting_paste(text))
                        .and_then(|text| view.machines.move_paste(text))
                        .and_then(|text| view.machines.host_replacement_paste(text))
                        .and_then(|text| view.machines.refusal_paste(text))
                        .and_then(|text| view.machines.left_terminals_paste(text))
                        .and_then(|text| view.machines.manage_paste(text));
                    regions_changed = true;
                }
                DecodedKind::Mouse(event) if login && self.pointer.capture_enabled() => {
                    self.pointer.external_capture_event(event);
                    let decision = self.pointer.machine_login_event(view, event);
                    self.capture_modal_release(event);
                    if event.action == super::MouseAction::Press
                        && matches!(
                            event.button,
                            super::MouseButton::Left
                                | super::MouseButton::Right
                                | super::MouseButton::Middle
                        )
                    {
                        self.modal_release = Some(event.button);
                    }
                    if decision {
                        self.machine_packet = true;
                        self.keys.capture_pending();
                        regions_changed = true;
                    }
                }
                DecodedKind::Mouse(event) if self.pointer.capture_enabled() => {
                    self.pointer.external_capture_event(event);
                    match self.pointer.machine_picker_event(event, now) {
                        PointerOutcome::Interaction {
                            target: InteractionTarget::MachinePicker(target),
                            contract: PrimaryContract::ActivateOnRelease,
                        } => {
                            regions_changed = view.machines.activate_drawn_picker(&target);
                            self.machine_packet = true;
                            self.keys.capture_pending();
                        }
                        PointerOutcome::Interaction { .. } | PointerOutcome::InteractionEnded => {
                            // The drawn Picker target owns this release even
                            // when exact source revalidation refuses its effect.
                            self.machine_packet = true;
                            self.keys.capture_pending();
                        }
                        PointerOutcome::RegionsChanged => regions_changed = true,
                        PointerOutcome::Ignored
                        | PointerOutcome::Handled
                        | PointerOutcome::IdleMotion { .. } => {}
                        PointerOutcome::TabGestureEnded
                        | PointerOutcome::SidebarReorderEnded
                        | PointerOutcome::SidebarWidthEnded
                        | PointerOutcome::MenuRequested { .. }
                        | PointerOutcome::ChromeGestureEnded => {
                            unreachable!("Machine Picker routing cannot produce chrome output")
                        }
                    }
                }
                _ => {}
            }
            // The bytes a login answer arrived in leave no copy behind this item.
            if login {
                orchbee_machine_protocol::wipe(&mut item.raw);
            }
            if !view.machines.captures() || view.machines.request.is_some() {
                self.machine_packet = true;
                self.keys.capture_pending();
                regions_changed = true;
            }
            if regions_changed {
                self.pointer.invalidate_map_with_port(port);
            }
            return Ok(DispatchOutcome::Continue);
        }

        // The prefix stays live over the Find bar, so prefix actions run without closing it.
        if owner == CaptureOwner::Copy
            && !self.copy_packet
            && port.find_bar_active()
            && matches!(
                &item.kind,
                DecodedKind::Key(event)
                    if event.kind != KeyKind::Release
                        && (view.prefix_active() || view.bindings().prefix.matches(*event))
            )
        {
            self.flush_pending(view, port);
            return self.decide(view, port, now, item, after_layout, mode);
        }
        // Search admits the prefix for its own key alone; see `ClientView::decide_search_prefix`.
        if owner == CaptureOwner::Native(WorkbenchCaptureOwner::ActionMenu)
            && !self.menu_packet
            && port.search_takes_keys()
            && let DecodedKind::Key(event) = item.kind
            && event.kind != KeyKind::Release
            && (view.prefix_active() || view.bindings().prefix.matches(event))
        {
            self.flush_pending(view, port);
            let transition = view.decide_search_prefix(PrefixInput::Key(event));
            return self.apply_transition(
                view,
                port,
                now,
                transition,
                Some(&item),
                after_layout,
                mode,
            );
        }
        if owner == CaptureOwner::Copy {
            if !self.copy_packet {
                match &item.kind {
                    DecodedKind::Mouse(event) => {
                        if after_layout(view, port)? {
                            self.pointer.invalidate_map_with_port(port);
                        }
                        let decision = if port.find_bar_active() {
                            self.pointer.find_event(port, *event)
                        } else {
                            self.pointer.copy_event(port, *event)
                        };
                        self.capture_modal_release(*event);
                        if event.action == super::MouseAction::Press
                            && matches!(
                                event.button,
                                super::MouseButton::Left
                                    | super::MouseButton::Right
                                    | super::MouseButton::Middle
                            )
                        {
                            self.modal_release = Some(event.button);
                        }
                        if decision {
                            self.copy_packet = true;
                            self.keys.capture_pending();
                        }
                    }
                    DecodedKind::Key(key) => {
                        port.surface_input(SurfaceInput::CopyMode(TextEntry::Key(*key)));
                    }
                    DecodedKind::Paste { text } => {
                        port.surface_input(SurfaceInput::CopyMode(TextEntry::Paste(Some(text))));
                    }
                    DecodedKind::RejectedPaste => {
                        port.surface_input(SurfaceInput::CopyMode(TextEntry::Paste(None)));
                    }
                    _ => {}
                }
                if !port.copy_mode_active() {
                    self.copy_packet = true;
                    self.keys.capture_pending();
                }
            }
            view.settle_copy_mode(port.copy_mode_active());
            view.settle_find_bar(port.find_bar_active());
            return Ok(DispatchOutcome::Continue);
        }

        let native_owner = match owner {
            CaptureOwner::Machine | CaptureOwner::Sessions => {
                unreachable!("the machine and Session captures returned above")
            }
            CaptureOwner::Copy => unreachable!("the client capture returned above"),
            CaptureOwner::Native(owner) => owner,
        };
        let context = port.native_capture_context(native_owner);
        match (native_owner, context) {
            (WorkbenchCaptureOwner::Settings, Some(CaptureContext::Settings(expected))) => {
                match item.kind {
                    DecodedKind::Paste { text } => {
                        let _consumed = port.surface_input(SurfaceInput::Settings {
                            expected,
                            entry: TextEntry::Paste(Some(&text)),
                        });
                        self.pointer.invalidate_map_with_port(port);
                    }
                    DecodedKind::RejectedPaste => {
                        let _consumed = port.surface_input(SurfaceInput::Settings {
                            expected,
                            entry: TextEntry::Paste(None),
                        });
                        self.pointer.invalidate_map_with_port(port);
                    }
                    // Settings stays the owner after Enter or Esc unless it closed, so the rest
                    // of the packet is typed-ahead page input in order; only a close fences it.
                    DecodedKind::Key(event) => {
                        let _consumed = port.surface_input(SurfaceInput::Settings {
                            expected,
                            entry: TextEntry::Key(event),
                        });
                        self.pointer.invalidate_map_with_port(port);
                    }
                    DecodedKind::Mouse(event) => {
                        self.settings_clicks.observe(event, now);
                        match self.pointer.settings_event(event, now) {
                            PointerOutcome::IdleMotion { changed } => {
                                self.item_idle_motion = Some(changed);
                            }
                            PointerOutcome::Interaction { target, contract } => {
                                if contract == PrimaryContract::ActivateOnRelease {
                                    match target {
                                        InteractionTarget::SettingsRow { token, row } => {
                                            let repeated = self.settings_clicks.click(
                                                row,
                                                (event.column, event.row),
                                                now,
                                            );
                                            port.surface_action(SurfaceAction::Settings(
                                                SettingsAction::Row {
                                                    token,
                                                    row,
                                                    repeated,
                                                },
                                            ));
                                        }
                                        InteractionTarget::SettingsControl { token, control } => {
                                            self.settings_clicks.clear();
                                            port.surface_action(SurfaceAction::Settings(
                                                SettingsAction::Control { token, control },
                                            ));
                                        }
                                        _ => {}
                                    }
                                }
                                self.settings_packet = true;
                                self.keys.capture_pending();
                                self.pointer.invalidate_map_with_port(port);
                            }
                            PointerOutcome::InteractionEnded => {
                                self.settings_packet = true;
                                self.keys.capture_pending();
                            }
                            _ => {}
                        }
                    }
                    _ => {}
                }
                // About's Updates row asks for a check, or for the Update control's switch.
                match port.take_settings_update() {
                    Some(crate::update_status::UpdateRequest::Check) => port.check_for_updates(),
                    Some(crate::update_status::UpdateRequest::Switch) => {
                        let switch = port.switch_to_update();
                        if switch == crate::update_status::UpdateSwitch::Leave {
                            self.cancel_pointer(port);
                            return Ok(DispatchOutcome::Exit);
                        }
                        view.update_refused(switch);
                    }
                    None => {}
                }
                if Self::projected_capture(view, port)
                    != Some(CaptureOwner::Native(WorkbenchCaptureOwner::Settings))
                {
                    self.settle_settings_closed(port);
                }
            }
            (WorkbenchCaptureOwner::ActionMenu, Some(CaptureContext::ActionMenu(expected))) => {
                match item.kind {
                    DecodedKind::Key(event) => {
                        let _consumed = port.surface_input(SurfaceInput::ActionMenu {
                            expected,
                            key: event,
                        });
                        if crate::client_view::Binding::new(KeyCode::Enter, Modifiers::NONE)
                            .matches(event)
                            || crate::client_view::Binding::new(KeyCode::Esc, Modifiers::NONE)
                                .matches(event)
                        {
                            self.menu_packet = true;
                            self.keys.capture_pending();
                        }
                    }
                    DecodedKind::Mouse(event) if self.pointer.capture_enabled() => {
                        let outcome = self.pointer.action_menu_event(port, event, now);
                        if event.action == super::MouseAction::Release
                            && self.menu_release.is_some_and(|button| {
                                event.button == button || event.button == super::MouseButton::None
                            })
                        {
                            self.menu_release = None;
                        }
                        if event.action == super::MouseAction::Press
                            && matches!(
                                event.button,
                                super::MouseButton::Left | super::MouseButton::Right
                            )
                        {
                            self.menu_release = Some(event.button);
                        }
                        match outcome {
                            PointerOutcome::IdleMotion { changed } => {
                                self.item_idle_motion = Some(changed);
                            }
                            PointerOutcome::Interaction { target, contract } => {
                                if contract == PrimaryContract::ActivateOnRelease {
                                    match target {
                                        InteractionTarget::ActionMenuRow { source, token, row } => {
                                            port.surface_action(SurfaceAction::ActionMenu(
                                                MenuAction::Row {
                                                    source: &source,
                                                    token,
                                                    row,
                                                },
                                            ));
                                        }
                                        InteractionTarget::ActionMenuControl {
                                            source,
                                            token,
                                            control,
                                        } => {
                                            port.surface_action(SurfaceAction::ActionMenu(
                                                MenuAction::Control {
                                                    source: &source,
                                                    token,
                                                    control,
                                                },
                                            ));
                                        }
                                        _ => {}
                                    }
                                }
                                self.menu_packet = true;
                                self.keys.capture_pending();
                                self.pointer.invalidate_map_with_port(port);
                            }
                            PointerOutcome::InteractionEnded => {
                                self.menu_packet = true;
                                self.keys.capture_pending();
                            }
                            PointerOutcome::RegionsChanged => {
                                self.menu_packet = true;
                                self.keys.capture_pending();
                                self.pointer.stale_map();
                            }
                            PointerOutcome::Ignored | PointerOutcome::Handled => {}
                            _ => {}
                        }
                    }
                    _ => {}
                }
                if Self::projected_capture(view, port)
                    != Some(CaptureOwner::Native(WorkbenchCaptureOwner::ActionMenu))
                {
                    self.settle_action_menu_closed(port);
                }
            }
            (WorkbenchCaptureOwner::Popup, Some(CaptureContext::Popup(expected))) => {
                if let DecodedKind::Mouse(event) = &item.kind {
                    self.pointer.external_capture_event(*event);
                    match self.pointer.popup_event(port, *event, now) {
                        PointerOutcome::Interaction { target, contract } => {
                            self.popup_packet = true;
                            self.keys.capture_pending();
                            if let (
                                InteractionTarget::PopupClose(target),
                                PrimaryContract::ActivateOnRelease,
                            ) = (target, contract)
                            {
                                let _activated =
                                    port.surface_action(SurfaceAction::PopupClose(&target));
                            }
                            // Accepted and stale exact releases both retire this
                            // painted authority. Neither may re-hit a replacement.
                            self.pointer.invalidate_map_with_port(port);
                        }
                        PointerOutcome::InteractionEnded => {
                            self.popup_packet = true;
                            self.keys.capture_pending();
                        }
                        PointerOutcome::IdleMotion { changed } => {
                            self.item_idle_motion = Some(changed);
                        }
                        PointerOutcome::Ignored
                        | PointerOutcome::Handled
                        | PointerOutcome::RegionsChanged
                        | PointerOutcome::TabGestureEnded
                        | PointerOutcome::SidebarReorderEnded
                        | PointerOutcome::SidebarWidthEnded
                        | PointerOutcome::ChromeGestureEnded
                        | PointerOutcome::MenuRequested { .. } => {}
                    }
                } else if expected.interactive() {
                    port.surface_input(SurfaceInput::Popup {
                        id: expected.id(),
                        item: &item,
                    });
                }
                if Self::projected_capture(view, port)
                    != Some(CaptureOwner::Native(WorkbenchCaptureOwner::Popup))
                {
                    self.popup_packet = true;
                    self.keys.capture_pending();
                    self.pointer.invalidate_map_with_port(port);
                }
            }
            (WorkbenchCaptureOwner::Worktree, Some(CaptureContext::Worktree(_)))
            | (WorkbenchCaptureOwner::Setup, Some(CaptureContext::Setup(_)))
            | (WorkbenchCaptureOwner::Rename, Some(CaptureContext::Rename(_))) => {
                // The modal decoder owns all interactive and recovery input for
                // these surfaces. A complete legacy item here means its exact
                // context disappeared between byte reconciliation and dispatch;
                // consume it without selecting a lower owner.
            }

            (WorkbenchCaptureOwner::PanelClose, Some(CaptureContext::PanelClose(expected))) => {
                if let DecodedKind::Mouse(event) = &item.kind {
                    self.capture_confirmation_mouse(port, *event);
                } else {
                    let key = client_key(&item);
                    let _consumed = port.surface_input(SurfaceInput::PanelClose {
                        token: expected.token,
                        key,
                    });
                    self.fence_close_question(view, port, WorkbenchCaptureOwner::PanelClose, key);
                }
            }
            (WorkbenchCaptureOwner::TabClose, Some(CaptureContext::TabClose(expected))) => {
                if let DecodedKind::Mouse(event) = &item.kind {
                    self.capture_confirmation_mouse(port, *event);
                } else {
                    let key = client_key(&item);
                    let _consumed = port.surface_input(SurfaceInput::TabClose {
                        token: expected.token,
                        key,
                    });
                    self.fence_close_question(view, port, WorkbenchCaptureOwner::TabClose, key);
                }
            }
            (
                WorkbenchCaptureOwner::WorkspaceClose,
                Some(CaptureContext::WorkspaceClose(expected)),
            ) => {
                if let DecodedKind::Mouse(event) = &item.kind {
                    self.capture_confirmation_mouse(port, *event);
                } else {
                    let _consumed = port.surface_input(SurfaceInput::WorkspaceClose {
                        token: expected.token,
                        key: client_key(&item),
                    });
                    self.confirm_packet = true;
                    self.keys.capture_pending();
                }
            }
            (WorkbenchCaptureOwner::LinkBox, Some(CaptureContext::LinkBox(expected))) => {
                if let DecodedKind::Mouse(event) = &item.kind {
                    self.capture_confirmation_mouse(port, *event);
                } else {
                    let _consumed = port.surface_input(SurfaceInput::LinkBox {
                        token: expected.token,
                        key: client_key(&item),
                    });
                    self.confirm_packet = true;
                    self.keys.capture_pending();
                }
            }
            (WorkbenchCaptureOwner::EndQuestion, Some(CaptureContext::EndQuestion(expected))) => {
                if let DecodedKind::Mouse(event) = &item.kind {
                    self.capture_confirmation_mouse(port, *event);
                } else {
                    let _consumed = port.surface_input(SurfaceInput::EndQuestion {
                        token: expected.token,
                        key: client_key(&item),
                    });
                    self.confirm_packet = true;
                    self.keys.capture_pending();
                }
            }
            (WorkbenchCaptureOwner::AgentBoard, Some(CaptureContext::AgentBoard(expected))) => {
                if let DecodedKind::Mouse(event) = item.kind {
                    let outcome = self.pointer.board_event(port, event, now);
                    self.capture_modal_release(event);
                    if event.action == super::MouseAction::Press
                        && matches!(
                            event.button,
                            super::MouseButton::Left
                                | super::MouseButton::Right
                                | super::MouseButton::Middle
                        )
                    {
                        self.modal_release = Some(event.button);
                    }
                    match outcome {
                        PointerOutcome::IdleMotion { changed } => {
                            self.item_idle_motion = Some(changed);
                        }
                        PointerOutcome::Interaction { target, contract } => {
                            if let (
                                InteractionTarget::AgentBoardControl(target),
                                PrimaryContract::ActivateOnRelease,
                            ) = (target, contract)
                            {
                                let _accepted = port.surface_action(SurfaceAction::AgentBoard(
                                    BoardAction::Control(&target),
                                ));
                            }
                            self.pointer_packet = true;
                            self.keys.capture_pending();
                            self.pointer.invalidate_map_with_port(port);
                        }
                        PointerOutcome::InteractionEnded => {
                            self.pointer_packet = true;
                            self.keys.capture_pending();
                        }
                        PointerOutcome::RegionsChanged => {
                            self.pointer_packet = true;
                            self.keys.capture_pending();
                            self.pointer.stale_map();
                        }
                        PointerOutcome::Ignored | PointerOutcome::Handled => {}
                        _ => {}
                    }
                } else if let DecodedKind::Key(event) = item.kind {
                    let _consumed = port.surface_input(SurfaceInput::AgentBoard {
                        episode: expected.episode(),
                        key: event,
                    });
                }
                if Self::projected_capture(view, port)
                    != Some(CaptureOwner::Native(WorkbenchCaptureOwner::AgentBoard))
                {
                    self.pointer_packet = true;
                    self.keys.capture_pending();
                    self.pointer.invalidate_map_with_port(port);
                }
            }
            // An owner changed its exact context between the claim and this
            // lookup. The selected surface still consumes this item; the next
            // complete item obtains a fresh projection.
            _ => {}
        }
        Ok(DispatchOutcome::Continue)
    }

    /// Routes one decoded item, noting whether it raised the packet fence: chords in the tail of a
    /// pointer decision resolve after it, while a key decision consumes its tail whole.
    fn handle_item<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        item: DecodedItem,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<DispatchOutcome, Error> {
        if person_acts(&item) {
            view.one_time_hints.record_use();
        }
        let fenced = self.packet_fenced();
        let pointer = matches!(item.kind, DecodedKind::Mouse(_));
        let outcome = self.route_item(view, port, now, item, after_layout, mode)?;
        self.switch_to_held_workspace(view, port, now, after_layout)?;
        if !fenced && self.packet_fenced() {
            self.fenced_chords.fence_raised(pointer);
        }
        Ok(outcome)
    }

    /// A drag the person ended, by a release or Escape, leaves the Workspace it held current, as
    /// a click on that row would. The sidebar stays open for further organizing.
    fn switch_to_held_workspace<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
    ) -> Result<(), Error> {
        let Some(held) = self.pointer.take_sidebar_reorder_switch() else {
            return Ok(());
        };
        if view.machines.switch_to_held_workspace(&held) {
            view.machines.leave_sidebar_navigation();
            self.machine_packet = true;
            self.reconcile(view, port, now);
            after_layout(view, port)?;
        }
        Ok(())
    }

    /// Routes one decoded item through the ownership order: an open
    /// confirmation packet consumes the whole rest of the chunk, an armed
    /// prefix resolves the item against the binding registry, and anything
    /// else joins `self.pending` so its source bytes forward in order.
    /// the configured prefix arms its layer; configured direct bindings run
    /// after capture and history ownership.
    fn route_item<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        item: DecodedItem,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<DispatchOutcome, Error> {
        if let DecodedKind::HostReply(reply) = item.kind {
            self.flush_pending(view, port);
            if let Some(appearance) = self.host_reply(reply, now) {
                view.configure_host_terminal(appearance, self.host_appearance.colors());
            }
            self.synchronize_pointer_admission(view, port, mode)?;
            return Ok(DispatchOutcome::Continue);
        }
        if let DecodedKind::Focus(focused) = item.kind {
            // Preserve the active-drag edge before focus teardown installs its
            // cleanup tombstone; that edge owns the rest of this host packet.
            let tab_drag_cancelled = !focused
                && (self.pointer.cancel_tab_drag()
                    | self.pointer.cancel_content_drag()
                    | self.pointer.cancel_sidebar_reorder());
            self.pointer.set_host_focus(focused);
            if !focused {
                view.cancel_prefix();
                self.dismiss_fenced_introducer();
                self.pointer.cancel_list_scroll();
                self.pointer.cancel_modal_press();
                self.pointer.cancel_scrollbar();
            }
            if !focused {
                self.menu_release = None;
                self.navigator.release = None;
                if tab_drag_cancelled {
                    self.menu_packet = true;
                    self.keys.capture_pending();
                }
            }
            self.flush_pending(view, port);
            port.observe_terminal(TerminalObservation::Focus(focused));
            self.settle_capture_edge(view, port);
            return Ok(DispatchOutcome::Continue);
        }
        if let DecodedKind::Mouse(event) = item.kind {
            self.observe_button_press(event);
            if self.pointer_capture != PointerCaptureRequest::Release
                && !self.pointer_transition_failed
                && event.action == super::MouseAction::Motion
                && event.button == super::MouseButton::None
                && event.mods == Modifiers::NONE
            {
                // Native console movement is already delivered independently of
                // the VT query. Do not discard it or change any host capture mode.
                self.native_motion_observed = true;
                self.pointer
                    .set_motion_observability(MotionObservability::AnyMotion);
            }
            match self.pointer.cancelled_modal_event(event) {
                CancelledModalEvent::Ended => {
                    // The painted owner and the packet-level button debt are
                    // one gesture. Settle both before a newer surface can
                    // reinterpret the same physical release.
                    self.modal_release = None;
                    {
                        self.menu_release = None;
                    }
                    self.pointer_packet = true;
                    self.keys.capture_pending();
                    return Ok(DispatchOutcome::Continue);
                }
                CancelledModalEvent::Captured => return Ok(DispatchOutcome::Continue),
                CancelledModalEvent::Retired => {
                    // A fresh press proves the old release can no longer
                    // arrive. It remains eligible for the current owner.
                    self.modal_release = None;
                    {
                        self.menu_release = None;
                    }
                }
                CancelledModalEvent::Ignored => {}
            }
            match self.pointer.cancelled_ui_event(event) {
                PointerOutcome::InteractionEnded => {
                    // A click whose painted authority ended before its release reached nothing.
                    // When the user's own switch began holding its frame meanwhile, it is
                    // reported like a press on that frame.
                    if port.unresolved_press() {
                        view.report_input_held_for_navigation();
                    }
                    self.modal_release = None;
                    {
                        // A generic menu interaction and the legacy packet
                        // release latch describe the same physical button.
                        // Retire both when the generic owner settles it.
                        self.menu_release = None;
                    }
                    self.pointer_packet = true;
                    self.keys.capture_pending();
                    return Ok(DispatchOutcome::Continue);
                }
                PointerOutcome::ChromeGestureEnded => {
                    self.pointer_packet = true;
                    self.keys.capture_pending();
                    return Ok(DispatchOutcome::Continue);
                }
                PointerOutcome::TabGestureEnded | PointerOutcome::SidebarReorderEnded => {
                    self.menu_packet = true;
                    self.keys.capture_pending();
                    self.pointer.invalidate_map_with_port(port);
                    return Ok(DispatchOutcome::Continue);
                }
                PointerOutcome::Handled => return Ok(DispatchOutcome::Continue),
                PointerOutcome::Ignored => {}
                _ => unreachable!("cancelled UI cleanup cannot produce a semantic effect"),
            }
            if self.capture_modal_release(event) {
                return Ok(DispatchOutcome::Continue);
            }
        }
        if matches!(
            &item.kind,
            DecodedKind::Key(_) | DecodedKind::Paste { .. } | DecodedKind::RejectedPaste
        ) {
            // The key closes a pointer tooltip and continues to its owner below.
            self.pointer.dismiss_tooltip();
            self.pointer.flush_list_scroll(view, port);
            self.pointer.cancel_list_scroll();
            self.pointer.cancel_modal_press();
            self.pointer.cancel_scrollbar();
        }
        if let DecodedKind::Mouse(event) = item.kind
            && event.action == super::MouseAction::Press
            && !matches!(
                event.button,
                super::MouseButton::WheelUp
                    | super::MouseButton::WheelDown
                    | super::MouseButton::WheelLeft
                    | super::MouseButton::WheelRight
            )
            && !self.menu_packet
            && !item.owned
            && self.menu_release.is_some()
        {
            // A new physical press proves that an unreported old menu release can no
            // longer complete that gesture. The current owner may immediately arm a
            // new debt for this press below.
            self.menu_release = None;
        }
        if let DecodedKind::Mouse(event) = item.kind
            && event.action == super::MouseAction::Release
            && Self::projected_capture(view, port)
                != Some(CaptureOwner::Native(WorkbenchCaptureOwner::ActionMenu))
            && self.menu_release.is_some_and(|button| {
                event.button == button || event.button == super::MouseButton::None
            })
        {
            self.menu_release = None;
            return Ok(DispatchOutcome::Continue);
        }
        // A confirmation owns its complete decision packet, including keys
        // and paste, but an accepted painted press must still see its exact
        // matching release before that packet fence swallows the tail.
        if let DecodedKind::Mouse(event) = item.kind
            && event.action == super::MouseAction::Release
            && self.modal_release.is_some_and(|button| {
                event.button == button || event.button == super::MouseButton::None
            })
            && self.pointer.modal_release_ownership() == ReleaseOwnership::Active
            && let Some(
                owner @ CaptureOwner::Native(
                    WorkbenchCaptureOwner::PanelClose
                    | WorkbenchCaptureOwner::TabClose
                    | WorkbenchCaptureOwner::WorkspaceClose
                    | WorkbenchCaptureOwner::LinkBox
                    | WorkbenchCaptureOwner::EndQuestion,
                ),
            ) = Self::projected_capture(view, port)
        {
            self.flush_pending(view, port);
            return self.handle_projected_capture(
                view,
                port,
                ProjectedCaptureItem { owner, item, now },
                after_layout,
                mode,
            );
        }
        if self.capture_navigator_release(&item) {
            return Ok(DispatchOutcome::Continue);
        }
        if item.owned {
            // The item completes a frame that began inside a captured
            // packet: consumed by that capture, never forwarded or decided.
            self.flush_pending(view, port);
            self.fence_chord(view, &item);
            return Ok(DispatchOutcome::Continue);
        }
        let exclusive_packet = self.confirm_packet || self.settings_packet;
        let exclusive_packet = exclusive_packet
            || self.machine_packet
            || self.popup_packet
            || self.copy_packet
            || self.menu_packet;
        if exclusive_packet {
            self.flush_pending(view, port);
            self.fence_chord(view, &item);
            return Ok(DispatchOutcome::Continue);
        }
        let projected = Self::projected_capture(view, port);
        if projected == Some(CaptureOwner::Native(WorkbenchCaptureOwner::AgentBoard))
            && matches!(
                &item.kind,
                DecodedKind::Key(event)
                    if event.kind != KeyKind::Release
                        && (view.prefix_active() || view.bindings().prefix.matches(*event))
            )
        {
            self.flush_pending(view, port);
            let DecodedKind::Key(event) = item.kind else {
                unreachable!("the Start Agent picker prefix route accepts only keys")
            };
            let transition = view.decide_agent_board_prefix(PrefixInput::Key(event));
            return self.apply_transition(
                view,
                port,
                now,
                transition,
                Some(&item),
                after_layout,
                mode,
            );
        }
        // The open Find bar owns only its own cells and its Panel's content; other reports keep
        // their ordinary route, and the bar closes when its Panel loses focus.
        let find_passes = projected == Some(CaptureOwner::Copy)
            && port.find_bar_active()
            && matches!(&item.kind, DecodedKind::Mouse(event) if !self.pointer.find_owns(*event));
        if let Some(owner) = projected.filter(|_| !find_passes) {
            self.flush_pending(view, port);
            return self.handle_projected_capture(
                view,
                port,
                ProjectedCaptureItem { owner, item, now },
                after_layout,
                mode,
            );
        }
        if view.machines.direct_selection_pending()
            && let DecodedKind::Key(event) = item.kind
            && crate::client_view::Binding::new(KeyCode::Esc, Modifiers::NONE).matches(event)
            && event.kind != KeyKind::Release
        {
            self.flush_pending(view, port);
            view.machines.cancel_selection();
            self.machine_packet = true;
            self.keys.capture_pending();
            self.pointer.invalidate_map_with_port(port);
            return Ok(DispatchOutcome::Continue);
        }
        if match &item.kind {
            DecodedKind::Key(event) => event.kind != KeyKind::Release,
            DecodedKind::Paste { .. } | DecodedKind::RejectedPaste => true,
            DecodedKind::Mouse(event) => {
                event.action != super::mouse::MouseAction::Release
                    && event.button != super::mouse::MouseButton::None
            }
            _ => false,
        } {
            port.observe_terminal(TerminalObservation::InputIntent);
        }
        if let DecodedKind::Mouse(event) = item.kind
            && presses_button(event)
        {
            // Observed before routing, so the press's own probe already sees the claim.
            port.observe_terminal(TerminalObservation::PointerPress);
        }
        if self.navigator.packet || view.navigator_active() {
            self.flush_pending(view, port);
            if self.navigator.packet {
                self.fence_chord(view, &item);
            } else {
                if let Some(transition) = self.navigator_item(view, port, &item, now) {
                    return self.apply_transition(
                        view,
                        port,
                        now,
                        transition,
                        Some(&item),
                        after_layout,
                        mode,
                    );
                }
                self.reconcile(view, port, now);
                after_layout(view, port)?;
            }
            return Ok(DispatchOutcome::Continue);
        }
        if (self.pointer.tab_drag_captured()
            || self.pointer.content_drag_captured()
            || self.pointer.sidebar_reorder_captured())
            && !matches!(item.kind, DecodedKind::Mouse(_))
        {
            self.flush_pending(view, port);
            if matches!(item.kind, DecodedKind::Key(event) if event.kind != KeyKind::Release
                && event.code == crate::client_view::KeyCode::Esc && event.mods == crate::client_view::Modifiers::NONE)
            {
                self.pointer.cancel_tab_drag();
                self.pointer.cancel_content_drag();
                self.pointer.escape_sidebar_reorder();
                self.menu_packet = true;
            }
            self.keys.capture_pending();
            return Ok(DispatchOutcome::Continue);
        }
        if matches!(item.kind, DecodedKind::Key(event) if event.kind != KeyKind::Release
            && event.code == crate::client_view::KeyCode::Esc && event.mods == crate::client_view::Modifiers::NONE)
        {
            let sidebar_ended = self.pointer.cancel_sidebar_width();
            let divider_ended = self.pointer.cancel_divider();
            let drawer_ended = self.pointer.cancel_child_drawer();
            let box_ended = self.pointer.cancel_floating_box();
            if sidebar_ended || divider_ended || drawer_ended || box_ended {
                self.flush_pending(view, port);
                if sidebar_ended {
                    self.capture_sidebar_redraw(port);
                } else {
                    self.pointer_packet = true;
                    self.keys.capture_pending();
                }
                return Ok(DispatchOutcome::Continue);
            }
        }
        if Self::tab_list_owns(view, &item) {
            return self.tab_list_item(view, port, now, item, after_layout, mode);
        }
        // The mobile list and the narrow overlay cover the terminal, so a key or paste reaching
        // them returns to the sidebar's navigation instead of reaching the terminal hidden beneath,
        // after a pointer press or a closed dialog left that navigation. The prefix and its binding
        // never reach the terminal, so they decide from where the keyboard is: focusing the
        // sidebar then enters its navigation instead of leaving navigation this key re-entered.
        let binding_key = matches!(item.kind, DecodedKind::Key(key)
            if view.prefix_active() || view.bindings().prefix.matches(key));
        if !self.sidebar_packet
            && !matches!(item.kind, DecodedKind::Mouse(_))
            && !binding_key
            && view.sidebar_covers_terminal()
            && !view.machines.sidebar_navigation_active()
        {
            view.machines.enter_sidebar_navigation();
        }
        if self.sidebar_packet
            || (view.machines.sidebar_navigation_active()
                && !matches!(item.kind, DecodedKind::Mouse(_)))
        {
            self.flush_pending(view, port);
            if self.sidebar_packet {
                self.fence_chord(view, &item);
            } else {
                self.pointer.cancel_sidebar_width();
                // Sidebar navigation keeps ordinary keys and paste, but the configured
                // prefix still opens the shell binding layer. Exclusive captures above
                // this branch retain first refusal, including their packet tails.
                if let DecodedKind::Key(key) = item.kind
                    && (view.prefix_active() || view.bindings().prefix.matches(key))
                {
                    if key.kind == KeyKind::Release {
                        return Ok(DispatchOutcome::Continue);
                    }
                    return self.decide(view, port, now, item, after_layout, mode);
                }
                let intent = match item.kind {
                    // A stopped Session's sidebar lists nothing a key could act on.
                    DecodedKind::Key(key) if !view.sessions.stopped() => {
                        view.machines.sidebar_key(key)
                    }
                    DecodedKind::Key(key) => {
                        view.machines.sidebar_key(key);
                        crate::machine_picker::SidebarIntent::None
                    }
                    _ => crate::machine_picker::SidebarIntent::None,
                };
                // Leaving a covering sidebar's navigation, as Esc does, closes it and returns the
                // keyboard to the Panel it covered.
                if !view.machines.sidebar_navigation_active() && view.sidebar_covers_terminal() {
                    view.dismiss_overlay();
                    after_layout(view, port)?;
                }
                match intent {
                    crate::machine_picker::SidebarIntent::NewWorkspace => {
                        self.sidebar_packet = true;
                        self.keys.capture_pending();
                        self.pointer.invalidate_map_with_port(port);
                        let transition = view.decide_action(ClientAction::RequestQuickWorkspace);
                        return self.apply_transition(
                            view,
                            port,
                            now,
                            transition,
                            None,
                            after_layout,
                            mode,
                        );
                    }
                    // Search opens over the sidebar, which has the keys again once it closes.
                    crate::machine_picker::SidebarIntent::Search => {
                        if port.open_search(
                            crate::localization::SearchFilter::All,
                            view.pointer_released(),
                        ) {
                            self.search_over_sidebar = true;
                            self.menu_packet = true;
                            self.keys.capture_pending();
                            self.pointer.invalidate_map_with_port(port);
                        }
                    }
                    crate::machine_picker::SidebarIntent::None => {
                        // Focus/window changes invalidate the row geometry until repaint.
                        self.pointer.invalidate_map_with_port(port);
                    }
                    crate::machine_picker::SidebarIntent::Activate(selected) => {
                        view.machines.activate_sidebar_selection(&selected);
                        view.machines.leave_sidebar_navigation();
                        view.dismiss_overlay();
                        self.machine_packet = true;
                        self.keys.capture_pending();
                        self.pointer.invalidate_map_with_port(port);
                        after_layout(view, port)?;
                    }
                    crate::machine_picker::SidebarIntent::Reorder { target, up } => {
                        if target.machine() == &view.machines.current
                            && let Some(crate::action_menu::MenuTarget::Drawn {
                                source: painted,
                                ..
                            }) = self.pointer.sidebar_menu_target(view, &target)
                            && let Some(source) = port.sidebar_reorder_source()
                            && source.matches_menu_source(&painted)
                            && source.matches_sidebar(
                                &view.machines.sidebar_source(),
                                &view.machines.current,
                            )
                            && let Some(operation) = source.step(&target, up)
                        {
                            port.surface_action(SurfaceAction::Layout(
                                LayoutAction::SidebarReorder {
                                    source: &source,
                                    operation,
                                },
                            ));
                        }
                    }
                    crate::machine_picker::SidebarIntent::OpenMenu(target) => {
                        // A keyboard row menu opens beside the row that holds the focus.
                        let anchor =
                            self.pointer
                                .sidebar_menu_anchor(&target)
                                .map(|(column, row)| crate::action_menu::MenuAnchor::Row {
                                    column,
                                    row,
                                });
                        if let Some(target) = self.pointer.sidebar_menu_target(view, &target) {
                            port.observe_sidebar_git(view.machines.sidebar_git_directory(&target));
                            if port.open_action_menu(target, anchor, view.pointer_released()) {
                                self.menu_packet = true;
                                self.keys.capture_pending();
                                self.pointer.invalidate_map_with_port(port);
                            }
                        }
                    }
                }
            }
            self.reconcile(view, port, now);
            return Ok(DispatchOutcome::Continue);
        }
        let hover = matches!(&item.kind, DecodedKind::Mouse(event)
            if fenced_chord::button_free_motion(event.action, event.button));
        if view.prefix_active() && !hover {
            self.flush_pending(view, port);
            match item.kind {
                DecodedKind::Key(event) if event.kind != KeyKind::Release => {}
                DecodedKind::Key(_) => {
                    // A release under an armed prefix is consumed without a
                    // decision; the prefix stays armed for the next press.
                    return Ok(DispatchOutcome::Continue);
                }
                DecodedKind::Paste { text } => {
                    // Paste is exclusive-capture data, never a binding key;
                    // the pane owns it in original order. The interrupted
                    // chord retires before later typed input reaches the pane.
                    view.cancel_prefix();
                    paste_or_report(view, &text, port);
                    return Ok(DispatchOutcome::Continue);
                }
                DecodedKind::RejectedPaste => {
                    // A refusal is not a prefix decision; the next real key still owns it.
                    return Ok(DispatchOutcome::Continue);
                }
                DecodedKind::ImagePaste(event) => {
                    // An image pasted alone interrupts the chord as a text paste does.
                    view.cancel_prefix();
                    self.paste_image(view, port, now, &event);
                    return Ok(DispatchOutcome::Continue);
                }
                DecodedKind::Mouse(_) => {}
                DecodedKind::Ignored | DecodedKind::Focus(_) | DecodedKind::HostReply(_) => {}
                DecodedKind::Nondecision => {}
            }
            return self.decide(view, port, now, item, after_layout, mode);
        }
        match item.kind {
            DecodedKind::Key(event)
                if event.kind != KeyKind::Release && view.bindings().prefix.matches(event) =>
            {
                self.flush_pending(view, port);
                return self.decide(view, port, now, item, after_layout, mode);
            }
            DecodedKind::Key(event) if event.kind == KeyKind::Release => {
                // Releases are consumed, never dispatched or forwarded.
            }
            // The stopped Session's page holds no terminal: `Enter` starts the Session and no
            // other key or paste reaches one, while the prefix and bound keys still act.
            DecodedKind::Key(event)
                if view.sessions.stopped() && view.bindings().find(event, false).is_none() =>
            {
                self.flush_pending(view, port);
                if crate::client_view::Binding::new(KeyCode::Enter, Modifiers::NONE).matches(event)
                {
                    view.sessions.start();
                }
            }
            DecodedKind::Paste { .. } if view.sessions.stopped() => self.flush_pending(view, port),
            DecodedKind::Mouse(event) => {
                // Pointer reports are semantic input, never raw-forwarded:
                // pending bytes flush first so pane-bound reports preserve
                // packet order, then the pointer state resolves the event
                // against the last drawn frame's hit map. A handled event
                // syncs the viewport like a keypress; a region-changing one
                // also stales the map while dedicated gesture owners retain
                // their cleanup path.
                self.flush_pending(view, port);
                let capture_changed = self.settle_capture_edge(view, port);
                match self.pointer.event(view, port, now, event) {
                    PointerOutcome::Ignored => {}
                    PointerOutcome::IdleMotion { changed } => {
                        let layout_changed = after_layout(view, port)?;
                        if layout_changed {
                            self.pointer.invalidate_map_with_port(port);
                        }
                        self.item_idle_motion = Some(changed || layout_changed || capture_changed);
                    }
                    PointerOutcome::Interaction { target, contract } => {
                        self.pointer_packet = true;
                        self.keys.capture_pending();
                        self.pointer.invalidate_map_with_port(port);
                        if contract == PrimaryContract::ActivateOnRelease {
                            match target {
                                InteractionTarget::Presentation(target) => {
                                    let disposition = port
                                        .surface_action(SurfaceAction::Presentation(&target))
                                        .unwrap_or(ClientActionDisposition::KeepNavigator);
                                    view.commit_pointer(disposition);
                                    self.reconcile(view, port, now);
                                    if disposition.changes_layout() {
                                        after_layout(view, port)?;
                                    }
                                }
                                InteractionTarget::ContentCard(action, target) => {
                                    let disposition = port
                                        .surface_action(SurfaceAction::ContentCard(action, &target))
                                        .unwrap_or(ClientActionDisposition::KeepNavigator);
                                    view.commit_pointer(disposition);
                                    self.reconcile(view, port, now);
                                }
                                InteractionTarget::FloatingArea(control) => {
                                    let disposition = port
                                        .surface_action(SurfaceAction::FloatingArea(&control))
                                        .unwrap_or(ClientActionDisposition::KeepNavigator);
                                    view.commit_pointer(disposition);
                                    self.reconcile(view, port, now);
                                }
                                InteractionTarget::ProcessesPage(target) => {
                                    let disposition = port
                                        .surface_action(SurfaceAction::ProcessesPage {
                                            target: &target,
                                            gesture: PageGesture::Press,
                                        })
                                        .unwrap_or(ClientActionDisposition::KeepNavigator);
                                    view.commit_pointer(disposition);
                                    self.reconcile(view, port, now);
                                    if disposition.changes_layout() {
                                        after_layout(view, port)?;
                                    }
                                }
                                InteractionTarget::UsagePage(target) => {
                                    let disposition = port
                                        .surface_action(SurfaceAction::UsagePage {
                                            target: &target,
                                            gesture: PageGesture::Press,
                                        })
                                        .unwrap_or(ClientActionDisposition::KeepNavigator);
                                    view.commit_pointer(disposition);
                                    self.reconcile(view, port, now);
                                    if disposition.changes_layout() {
                                        after_layout(view, port)?;
                                    }
                                }
                                InteractionTarget::HeldRestore(target)
                                    if Self::projected_capture(view, port).is_none() =>
                                {
                                    let disposition = port
                                        .surface_action(SurfaceAction::HeldRestore(&target))
                                        .unwrap_or(ClientActionDisposition::KeepNavigator);
                                    view.commit_pointer(disposition);
                                    self.reconcile(view, port, now);
                                    if disposition.changes_layout() {
                                        after_layout(view, port)?;
                                    }
                                }
                                InteractionTarget::GlobalChrome(action) => {
                                    if Self::projected_capture(view, port).is_none() {
                                        let action = match action {
                                            crate::tui_hit_map::GlobalChromeAction::RestoreSidebar
                                                if view.machines.available
                                                    && view.sidebar_surface()
                                                        == crate::client_view::SidebarSurface::Hidden =>
                                            {
                                                Some(ClientAction::ToggleBusinessSidebar)
                                            }
                                            crate::tui_hit_map::GlobalChromeAction::RestoreSidebar => {
                                                None
                                            }
                                            crate::tui_hit_map::GlobalChromeAction::HideSidebar => {
                                                (view.machines.available
                                                    && view.sidebar_surface()
                                                        != crate::client_view::SidebarSurface::Hidden)
                                                    .then_some(ClientAction::ToggleBusinessSidebar)
                                            }
                                            crate::tui_hit_map::GlobalChromeAction::Shortcuts => {
                                                Some(ClientAction::OpenActionMenu)
                                            }
                                            // The control and the menu row switch alike.
                                            crate::tui_hit_map::GlobalChromeAction::Update => {
                                                Some(ClientAction::Update)
                                            }
                                            crate::tui_hit_map::GlobalChromeAction::OpenHintPage(
                                                hint,
                                            ) => Some(ClientAction::OpenHintPage(hint)),
                                            crate::tui_hit_map::GlobalChromeAction::CloseHint => {
                                                view.one_time_hints.close();
                                                None
                                            }
                                            crate::tui_hit_map::GlobalChromeAction::QuotaResume(
                                                choice,
                                            ) => Some(ClientAction::QuotaResume(choice)),
                                            crate::tui_hit_map::GlobalChromeAction::SidebarRowEnd(
                                                part,
                                            ) => Some(ClientAction::ToggleSidebarRowEnd(part)),
                                            crate::tui_hit_map::GlobalChromeAction::Sessions => {
                                                Some(ClientAction::OpenSessions)
                                            }
                                            crate::tui_hit_map::GlobalChromeAction::StartSession => {
                                                view.sessions.start();
                                                None
                                            }
                                            // The Tab list is the strip's own presentation; opening
                                            // or leaving it changes no Workbench state.
                                            crate::tui_hit_map::GlobalChromeAction::OpenTabList => {
                                                view.open_tab_list();
                                                None
                                            }
                                            crate::tui_hit_map::GlobalChromeAction::CloseTabList => {
                                                view.close_tab_list();
                                                None
                                            }
                                        };
                                        if let Some(action) = action {
                                            let transition = view.decide_action(action);
                                            return self.apply_transition(
                                                view,
                                                port,
                                                now,
                                                transition,
                                                None,
                                                after_layout,
                                                mode,
                                            );
                                        }
                                    }
                                }

                                // Only the card the press armed opens; a newer card waits for its own.
                                InteractionTarget::NotificationCard(token)
                                    if Self::projected_capture(view, port).is_none()
                                        && view
                                            .notifications
                                            .agent_card()
                                            .is_some_and(|(current, _)| current == token) =>
                                {
                                    let transition =
                                        view.decide_action(ClientAction::OpenNotificationTarget);
                                    return self.apply_transition(
                                        view,
                                        port,
                                        now,
                                        transition,
                                        None,
                                        after_layout,
                                        mode,
                                    );
                                }
                                InteractionTarget::TabCloseRequest { source, tab } => {
                                    self.menu_packet = true;
                                    port.surface_action(SurfaceAction::Tabs(
                                        TabAction::RequestClose {
                                            source: &source,
                                            tab: &tab,
                                        },
                                    ));
                                }
                                InteractionTarget::TabStripPage { source, start } => {
                                    self.menu_packet = true;
                                    port.surface_input(SurfaceInput::TabStripPage {
                                        source: &source,
                                        start: &start,
                                    });
                                }
                                InteractionTarget::TabCreate(target) => {
                                    // Creation can replace the input target. A stale
                                    // exact witness still owns this physical packet.
                                    self.menu_packet = true;
                                    if let Some(action) = port.tab_create_action(&target) {
                                        let transition = view.decide_action(action);
                                        return self.apply_transition(
                                            view,
                                            port,
                                            now,
                                            transition,
                                            None,
                                            after_layout,
                                            mode,
                                        );
                                    }
                                }
                                InteractionTarget::Sidebar(drawn) => {
                                    use crate::machine_picker::SidebarActivation;

                                    self.acknowledge_on_double_click(view, port, &drawn, now);
                                    let activation = view.machines.sidebar_activation(&drawn);
                                    if let Some(SidebarActivation::CloseWorkspace(workspace)) =
                                        activation
                                    {
                                        // The close owner opens its confirmation; this packet ends here.
                                        self.menu_packet = true;
                                        let transition = view.decide_action(
                                            ClientAction::RequestWorkspaceCloseAt(workspace),
                                        );
                                        return self.apply_transition(
                                            view,
                                            port,
                                            now,
                                            transition,
                                            None,
                                            after_layout,
                                            mode,
                                        );
                                    }
                                    let changed = match activation {
                                        Some(SidebarActivation::ToggleGroup(target)) => {
                                            view.machines.toggle_sidebar_group(&target)
                                        }
                                        Some(SidebarActivation::ToggleContext(target)) => {
                                            view.machines.toggle_sidebar_context_agents(&target)
                                        }
                                        Some(SidebarActivation::ToggleMain(target)) => {
                                            view.machines.toggle_sidebar_main(&target)
                                        }
                                        Some(SidebarActivation::Activate(selection)) => {
                                            let changed = view
                                                .machines
                                                .activate_sidebar_selection(&selection);
                                            // Choosing a row closes the mobile list even when it
                                            // is already the current one.
                                            let closes = changed || view.sidebar_screen();
                                            if closes {
                                                view.machines.leave_sidebar_navigation();
                                                view.dismiss_overlay();
                                                self.machine_packet = true;
                                            }
                                            closes
                                        }
                                        Some(SidebarActivation::CloseWorkspace(_)) | None => false,
                                    };
                                    if changed {
                                        self.reconcile(view, port, now);
                                        after_layout(view, port)?;
                                    }
                                }
                                InteractionTarget::SidebarFixed(drawn) => {
                                    use crate::machine_picker::SidebarFixedActivation;

                                    match view.machines.sidebar_fixed_activation(&drawn) {
                                        Some(SidebarFixedActivation::NewWorkspace) => {
                                            let transition = view
                                                .decide_action(ClientAction::RequestQuickWorkspace);
                                            return self.apply_transition(
                                                view,
                                                port,
                                                now,
                                                transition,
                                                None,
                                                after_layout,
                                                mode,
                                            );
                                        }
                                        // Search opens over the sidebar and gives the keys back
                                        // to what had them once it closes.
                                        Some(SidebarFixedActivation::Search) => {
                                            if port.open_search(
                                                crate::localization::SearchFilter::All,
                                                view.pointer_released(),
                                            ) {
                                                self.search_over_sidebar = true;
                                                self.menu_packet = true;
                                                self.keys.capture_pending();
                                                self.pointer.invalidate_map_with_port(port);
                                            }
                                            self.reconcile(view, port, now);
                                            after_layout(view, port)?;
                                        }
                                        Some(SidebarFixedActivation::Settings) => {
                                            let transition =
                                                view.decide_action(ClientAction::OpenSettings);
                                            return self.apply_transition(
                                                view,
                                                port,
                                                now,
                                                transition,
                                                None,
                                                after_layout,
                                                mode,
                                            );
                                        }
                                        None => {}
                                    }
                                }
                                _ => {}
                            }
                        }
                    }
                    PointerOutcome::InteractionEnded => {
                        self.pointer_packet = true;
                        self.keys.capture_pending();
                    }
                    outcome => {
                        if after_layout(view, port)? {
                            // A host sample can change dimensions inside this read,
                            // even when the Client viewport class stays unchanged.
                            self.pointer.invalidate_map_with_port(port);
                        }
                        if matches!(
                            outcome,
                            PointerOutcome::TabGestureEnded | PointerOutcome::SidebarReorderEnded
                        ) {
                            self.menu_packet = true;
                            self.keys.capture_pending();
                            self.pointer.invalidate_map_with_port(port);
                        }
                        if outcome == PointerOutcome::ChromeGestureEnded {
                            self.pointer_packet = true;
                            self.keys.capture_pending();
                        }
                        if let PointerOutcome::MenuRequested {
                            target,
                            anchor,
                            button,
                        } = &outcome
                        {
                            port.observe_sidebar_git(view.machines.sidebar_git_directory(target));
                            if port.open_action_menu(
                                target.clone(),
                                Some(crate::action_menu::MenuAnchor::from(*anchor)),
                                view.pointer_released(),
                            ) {
                                self.menu_packet = true;
                                self.menu_release = Some(*button);
                                self.keys.capture_pending();
                                self.pointer.invalidate_map_with_port(port);
                            }
                        }
                        if outcome == PointerOutcome::RegionsChanged {
                            self.pointer.stale_map();
                        }
                        if outcome == PointerOutcome::SidebarWidthEnded {
                            self.capture_sidebar_redraw(port);
                        }
                    }
                }
            }
            DecodedKind::Ignored | DecodedKind::RejectedPaste => {
                // Rejected protocol input never becomes keys or pending pane bytes.
            }
            // A non-Live focus pane owns its history navigation keys
            // locally: the port scrolls or exits without encoding
            // anything, then pending pane bytes flush in order — a stale
            // read outcome the flush's recovery turn produces is
            // discarded by the core. Live panes always report `false`, so
            // their keys keep the ordinary byte path untouched. The history
            // search key opens copy mode there, which then owns input as
            // its command entry does: the rest of this packet is captured.
            DecodedKind::Key(event)
                if event.kind != KeyKind::Release
                    && port.pane_input(PaneInput::HistoryKey(&event))
                        == PaneAdmission::Admitted =>
            {
                self.flush_pending(view, port);
                if port.copy_mode_active() {
                    self.cancel_pointer(port);
                    self.copy_packet = true;
                    self.keys.capture_pending();
                    self.reconcile(view, port, now);
                }
            }
            DecodedKind::Key(event) if view.bindings().find(event, false).is_some() => {
                self.flush_pending(view, port);
                return self.decide(view, port, now, item, after_layout, mode);
            }
            // A page stands in a terminal's place: it has the keys no binding took.
            DecodedKind::Key(event)
                if port.pane_input(PaneInput::Page(TextEntry::Key(event)))
                    == PaneAdmission::Admitted =>
            {
                self.flush_pending(view, port);
                self.settle_page_key(view, port, now);
            }
            DecodedKind::Paste { ref text }
                if port.pane_input(PaneInput::Page(TextEntry::Paste(Some(text))))
                    == PaneAdmission::Admitted =>
            {
                self.flush_pending(view, port);
            }
            DecodedKind::ImagePaste(_)
                if port.pane_input(PaneInput::Page(TextEntry::Paste(None)))
                    == PaneAdmission::Admitted =>
            {
                self.flush_pending(view, port);
            }
            // A copy sends the program nothing, so the surrounding typed bytes stay one forward;
            // without a selection the key joins them and interrupts the program.
            DecodedKind::Key(event)
                if event.kind != KeyKind::Release
                    && SELECTION_COPY_KEY.is_some_and(|binding| binding.matches(event)) =>
            {
                if port.pane_input(PaneInput::CopySelection) != PaneAdmission::Admitted {
                    self.queue_pending(view, port, &item.raw);
                }
            }
            // An Agent's image key first asks the outer terminal for an image when the clipboard
            // is not the terminal's own; typed bytes before it go first.
            DecodedKind::Key(event) if self.intercepts_image_key(view, port, event) => {
                self.flush_pending(view, port);
                self.read_image_key(port, now, item.raw);
            }
            // A paste reaches the focused terminal as one paste, which its terminal writes in the
            // mode its program asked for; typed bytes before it go first.
            DecodedKind::Paste { text } => {
                self.flush_pending(view, port);
                paste_or_report(view, &text, port);
            }
            DecodedKind::ImagePaste(event) => {
                self.flush_pending(view, port);
                self.paste_image(view, port, now, &event);
            }
            _ => {
                self.queue_pending(view, port, &item.raw);
            }
        }
        Ok(DispatchOutcome::Continue)
    }

    /// Hands what follows a page's key in the same read to the menu that key opened, if it did.
    fn settle_page_key<Port: TerminalInputPort + ?Sized>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
    ) {
        self.reconcile(view, port, now);
        if Self::projected_capture(view, port)
            == Some(CaptureOwner::Native(WorkbenchCaptureOwner::ActionMenu))
        {
            self.menu_packet = true;
            self.keys.capture_pending();
            self.pointer.invalidate_map_with_port(port);
        }
    }

    /// Applies one `ClientView` decision plus the action shell effects that
    /// used to be inlined in the byte loop.
    fn decide<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        item: DecodedItem,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<DispatchOutcome, Error> {
        let input = match item.kind {
            DecodedKind::Key(event) if event.kind != KeyKind::Release => PrefixInput::Key(event),
            _ => PrefixInput::NonKey,
        };
        let transition = view.decide(input);
        self.apply_transition(view, port, now, transition, Some(&item), after_layout, mode)
    }

    #[allow(clippy::too_many_arguments)]
    fn apply_transition<Port: TerminalInputPort + ?Sized, Error>(
        &mut self,
        view: &mut ClientView,
        port: &mut Port,
        now: Instant,
        decision: impl Into<ActionDecision>,
        item: Option<&DecodedItem>,
        after_layout: &mut impl FnMut(&mut ClientView, &mut Port) -> Result<bool, Error>,
        mode: &mut impl FnMut(ModeRequest) -> Result<(), Error>,
    ) -> Result<DispatchOutcome, Error> {
        let ActionDecision {
            transition,
            captured,
        } = decision.into();
        let action = transition.action();
        // Search's own key, while Search takes keys, shows All or closes Search on All.
        if action == Some(ClientAction::OpenSearch) && port.search_takes_keys() {
            let _answered = port.open_search(
                crate::localization::SearchFilter::All,
                view.pointer_released(),
            );
            view.commit(transition, ClientActionDisposition::KeepNavigator);
            self.menu_packet = true;
            self.keys.capture_pending();
            self.pointer.invalidate_map_with_port(port);
            if Self::projected_capture(view, port)
                != Some(CaptureOwner::Native(WorkbenchCaptureOwner::ActionMenu))
            {
                self.settle_action_menu_closed(port);
            }
            return Ok(DispatchOutcome::Continue);
        }
        if !matches!(
            action,
            Some(ClientAction::OpenActionMenu | ClientAction::OpenSearch)
        ) && !transition.prefix_active()
        {
            // A prefix has not chosen an action yet. Preserve the active drag
            // until the decision, so menu admission can observe its owner.
            self.pointer.cancel_divider();
            self.pointer.cancel_sidebar_width();
            self.pointer.cancel_child_drawer();
        }
        let requests_copy = matches!(
            action,
            Some(ClientAction::EnterCopyMode | ClientAction::FindInTerminal)
        );

        let requests_navigator = action == Some(ClientAction::OpenWorkbenchNavigator);

        let board_action_handoff = matches!(
            action.as_ref(),
            Some(
                ClientAction::OpenActionMenu
                    | ClientAction::OpenSearch
                    | ClientAction::FocusBusinessSidebar
            )
        ) && Self::projected_capture(view, port)
            == Some(CaptureOwner::Native(WorkbenchCaptureOwner::AgentBoard));
        if requests_copy {
            self.cancel_pointer(port);
            self.copy_packet = true;
            self.keys.capture_pending();
        }
        let layout_changed = transition.layout_changed();
        let shell = transition.shell();
        if requests_navigator {
            self.cancel_pointer(port);
        }
        let applied = action.clone().and_then(|action| {
            // The switch is this dispatcher's exit, not a Workbench change.
            if action == ClientAction::Update {
                return Some(ClientActionDisposition::KeepNavigator);
            }
            // Without an Agent card the action has nothing to open and leaves every surface as is.
            if action == ClientAction::OpenNotificationTarget
                && view.notifications.agent_card().is_none()
            {
                return Some(ClientActionDisposition::KeepNavigator);
            }
            if action == ClientAction::FocusBusinessSidebar {
                return if board_action_handoff {
                    port.apply_client_action(action.into())
                } else {
                    Some(ClientActionDisposition::KeepNavigator)
                };
            }
            if matches!(
                action,
                ClientAction::OpenActionMenu | ClientAction::OpenSearch
            ) {
                let disposition = if board_action_handoff {
                    port.apply_client_action(action.clone().into())?
                } else {
                    ClientActionDisposition::KeepNavigator
                };
                let admitted = self.pointer.can_open_action_menu()
                    && !port.copy_mode_active()
                    && Self::projected_capture(view, port).is_none();
                let opened = admitted
                    && match action {
                        ClientAction::OpenSearch => port.open_search(
                            crate::localization::SearchFilter::All,
                            view.pointer_released(),
                        ),
                        _ => port.open_action_menu(
                            crate::action_menu::MenuTarget::Global,
                            None,
                            view.pointer_released(),
                        ),
                    };
                if opened {
                    self.menu_packet = true;
                    self.keys.capture_pending();
                    self.pointer.invalidate_map_with_port(port);
                }
                return Some(disposition);
            }
            // The Workbench owner names the Agent, and says so when there is none to answer for.
            if action == ClientAction::AgentConfirmations {
                if self.pointer.can_open_action_menu()
                    && !port.copy_mode_active()
                    && Self::projected_capture(view, port).is_none()
                    && port.open_action_menu(
                        crate::action_menu::MenuTarget::AgentConfirmations {
                            presentation: None,
                            offer: false,
                        },
                        None,
                        view.pointer_released(),
                    )
                {
                    self.menu_packet = true;
                    self.keys.capture_pending();
                    self.pointer.invalidate_map_with_port(port);
                }
                return Some(ClientActionDisposition::KeepNavigator);
            }
            port.apply_client_action(crate::workbench_client::InputAction::for_decision(
                action, captured,
            ))
        });
        view.commit(
            transition,
            applied.unwrap_or(ClientActionDisposition::KeepNavigator),
        );
        let opened = action == Some(ClientAction::OpenNotificationTarget)
            && self.open_notification_target(view, port);
        if action == Some(ClientAction::Update) {
            let switch = port.switch_to_update();
            if switch == crate::update_status::UpdateSwitch::Leave {
                // The port kept the version; the TUI restores the console and exits for it.
                self.cancel_pointer(port);
                return Ok(DispatchOutcome::Exit);
            }
            view.update_refused(switch);
        }
        if action == Some(ClientAction::FocusBusinessSidebar) {
            self.sidebar_packet = true;
            self.keys.capture_pending();
            self.cancel_pointer(port);
            self.pointer.invalidate_map_with_port(port);
        }
        // Opening the mobile list gives it the keyboard, as focusing the sidebar does.
        if action == Some(ClientAction::ToggleBusinessSidebar)
            && view.machines.sidebar_navigation_active()
        {
            self.sidebar_packet = true;
            self.keys.capture_pending();
            self.pointer.invalidate_map_with_port(port);
        }
        if view.machines.available {
            match action {
                // The picker opens on the saved machines and takes the rest of the packet.
                Some(ClientAction::BrowseMachines)
                    if view
                        .capabilities()
                        .supports(crate::tui_capabilities::Capability::SavedMachines) =>
                {
                    view.machines.show();
                    if view.machines.open {
                        self.machine_packet = true;
                        self.pointer.invalidate_map_with_port(port);
                    }
                }
                Some(ClientAction::PreviousAgent | ClientAction::NextAgent) => view
                    .machines
                    .navigate_agent(action == Some(ClientAction::PreviousAgent), now),
                Some(ClientAction::FocusAgent(index)) => view.machines.focus_agent(index, now),
                _ => {}
            }
        }
        if action == Some(ClientAction::TogglePointerCapture) {
            // The client-local release entry: the mode write must succeed
            // before the settled flag mirrors it, exactly like the modal
            // leases above.
            let next = if self.pointer.capture_enabled() {
                PointerCaptureRequest::Release
            } else {
                self.admitted_pointer_capture()
            };
            mode(ModeRequest::PointerCapture(next))?;
            self.settle_pointer_capture(view, port, next);
            self.begin_pointer_admission(now, mode)?;
        }
        if applied.is_none()
            && let Some(action) = action.as_ref().and_then(ClientAction::backend_action)
        {
            view.report_backend_unavailable(action);
        }
        self.reconcile(view, port, now);
        if layout_changed || opened || applied.is_some_and(ClientActionDisposition::changes_layout)
        {
            after_layout(view, port)?;
            // Keyboard-driven layout changes stale the map the same way a
            // pointer navigation does.
            self.pointer.invalidate_map_with_port(port);
        }
        match shell {
            ShellCommand::Exit => {
                self.cancel_pointer(port);
                return Ok(DispatchOutcome::Exit);
            }
            ShellCommand::ForwardTerminal => {
                // The literal chord forwards its canonical C0 encoding, so a
                // future kitty-encoded Ctrl+B still emits the byte a pane
                // without keyboard negotiation understands.
                if let Some(item) = item
                    && let Some(byte) = literal_chord_byte(item)
                {
                    forward_or_report(view, std::slice::from_ref(&byte), port);
                } else if let Some(item) = item {
                    forward_or_report(view, &item.raw, port);
                }
            }
            ShellCommand::None => {}
        }
        Ok(DispatchOutcome::Continue)
    }

    /// Opens the visible Agent card's target through the revalidating port entry, which reports
    /// a held, busy, or unavailable outcome itself. Returns whether the navigation was admitted,
    /// which may change the painted layout.
    fn open_notification_target(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
    ) -> bool {
        use crate::client_view::notifications::{CardTarget, TargetOpening};

        let Some((token, target)) = view.notifications.agent_card() else {
            return false;
        };
        let target = match target.clone() {
            CardTarget::Agent(target) => target,
            // An Agent of a Session in the background opens once the switch to its Session lands;
            // a Session no longer listed leaves the card as it is.
            CardTarget::Session(opening) => {
                if !view.sessions.open_agent(&opening) {
                    return false;
                }
                view.notifications.dismiss(token);
                self.pointer.invalidate_map_with_port(port);
                return true;
            }
        };
        let opening = port.open_notification_target(&target);
        if opening == TargetOpening::Busy {
            // The busy notice answers; the card stays for the next attempt.
            return false;
        }
        // Opened, held, or refused as stale, the request no longer needs the card. A stale target
        // never falls through to another Panel.
        view.notifications.dismiss(token);
        // The card's cells leave the painted map with it.
        self.pointer.invalidate_map_with_port(port);
        opening == TargetOpening::Opened
    }

    fn flush_pending(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
    ) {
        if self.pending.is_empty() {
            return;
        }
        let bytes = std::mem::take(&mut self.pending);
        forward_or_report(view, &bytes, port);
    }

    /// Typed bytes for the focused terminal join one forward in order. An item that would carry
    /// the forward past one input record's bound sends the bytes before it first, so a long
    /// unbracketed paste goes in whole items and is never refused as one oversized forward.
    fn queue_pending(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        raw: &[u8],
    ) {
        if self.pending.len().saturating_add(raw.len())
            > orchbee_client_server_protocol::MAXIMUM_CONTROL_INPUT_BYTES
        {
            self.flush_pending(view, port);
        }
        self.pending.extend_from_slice(raw);
    }

    fn capture_sidebar_redraw(&mut self, port: &mut (impl TerminalInputPort + ?Sized)) {
        self.sidebar_packet = true;
        self.sidebar_cancel_capture = true;
        self.keys.capture_pending();
        self.pointer.invalidate_map_with_port(port);
    }

    /// A second click soon after the first on the same Agent row is a double-click: on a finished
    /// Agent it also tells the Session the person saw it finish, as the GUI's double-click does.
    /// The row still opens the Agent as any click does.
    fn acknowledge_on_double_click(
        &mut self,
        view: &ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        drawn: &crate::machine_picker::DrawnSidebarTarget,
        now: Instant,
    ) {
        use crate::machine_picker::{Choice, SidebarPart, SidebarTarget};

        let previous = self.last_agent_click.take();
        let target = drawn.target();
        if drawn.part() != SidebarPart::Primary || !matches!(target, SidebarTarget::Agent { .. }) {
            return;
        }
        let double = previous.is_some_and(|(previous, at)| {
            &previous == target
                && now.saturating_duration_since(at) <= crate::tui_pointer::DOUBLE_CLICK_INTERVAL
        });
        if !double {
            self.last_agent_click = Some((target.clone(), now));
            return;
        }
        // Only this computer's Session answers through this Client's connection.
        if let Some((Choice::Local, agent)) = view.machines.sidebar_agent(target)
            && agent.display_state() == orchbee_workbench_protocol::MetadataState::Done
        {
            port.acknowledge_agent_completion(&agent.target.member, &agent.target.terminal);
        }
    }

    fn reconcile(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        now: Instant,
    ) -> bool {
        use crate::workbench_client::CaptureContext;

        let capture_changed = self.settle_capture_edge(view, port);
        let projected = Self::projected_capture(view, port);
        let native_owner = match projected {
            Some(CaptureOwner::Native(owner)) => Some(owner),
            Some(CaptureOwner::Machine | CaptureOwner::Sessions | CaptureOwner::Copy) => None,
            None => None,
        };
        let higher_exclusive = matches!(
            projected,
            Some(CaptureOwner::Machine | CaptureOwner::Sessions | CaptureOwner::Native(_))
        );
        let context = native_owner.and_then(|owner| port.native_capture_context(owner));
        let setup = match context.as_ref() {
            Some(CaptureContext::Setup(context)) => Some(*context),
            _ => None,
        };
        let worktree = match context.as_ref() {
            Some(CaptureContext::Worktree(context)) => Some(*context),
            _ => None,
        };
        let current = match context.as_ref() {
            Some(CaptureContext::Setup(context)) => Some(ModalEpoch::Setup(context.token)),
            Some(CaptureContext::Rename(context)) => Some(ModalEpoch::Rename(context.token)),
            Some(CaptureContext::Worktree(context)) => Some(ModalEpoch::Worktree(context.token)),
            _ => None,
        };
        if higher_exclusive {
            port.surface_action(SurfaceAction::CopyMode(CopyAction::Exit));
        }
        let capture_retains_sidebar =
            projected == Some(CaptureOwner::Native(WorkbenchCaptureOwner::ActionMenu));
        let capture_blocks_sidebar = projected.is_some() && !capture_retains_sidebar;
        if capture_blocks_sidebar {
            view.machines.leave_sidebar_navigation();
        }
        let navigator_changed = self.reconcile_navigator(view, port, projected.is_some());

        let sidebar_changed = {
            let owned = view.machines.sidebar_navigation_active();
            let changed = owned != self.sidebar_owned;
            if changed {
                self.sidebar_owned = owned;
                self.keys.capture_pending();
                self.pointer.invalidate_map_with_port(port);
                if !owned {
                    self.sidebar_packet = true;
                    self.sidebar_cancel_capture = true;
                }
            }
            changed
        };

        let choice_keys = setup.is_some_and(|context| {
            matches!(
                context.stage,
                SetupStage::QuickProject
                    | SetupStage::ChooseWorkspaceProject
                    | SetupStage::QuickDirectory
                    | SetupStage::QuickName
            )
        });
        let choice_keys = choice_keys
            || worktree.is_some_and(|context| {
                context.stage == crate::workbench_state::worktree_launch::WorktreeStage::Checkout
            });
        self.decoder.choice_keys(choice_keys);
        {
            if higher_exclusive {
                port.surface_action(SurfaceAction::CopyMode(CopyAction::Exit));
            }
            let owned = port.copy_mode_active();
            if self.copy_owned != owned {
                self.copy_owned = owned;
                self.keys.capture_pending();
                self.pointer.invalidate_map_with_port(port);
                if !owned {
                    self.copy_packet = true;
                }
            }
            view.settle_copy_mode(owned);
            view.settle_find_bar(port.find_bar_active());
        }
        if current == self.epoch {
            return capture_changed || sidebar_changed || navigator_changed;
        }
        if self.epoch.take().is_some() {
            let events = self.decoder.cancel(now);
            self.apply_events(view, port, events, now);
        }
        let capacity = if setup.is_some_and(|context| context.stage == SetupStage::QuickDirectory) {
            ModalCapacity::Bytes4096
        } else {
            ModalCapacity::Scalars512
        };
        let capacity = if matches!(current, Some(ModalEpoch::Worktree(_))) {
            ModalCapacity::Bytes1024
        } else {
            capacity
        };
        if let Some(token) = current
            && self.decoder.start_with_capacity(capacity)
        {
            self.epoch = Some(token);
        }
        true
    }

    fn apply_events(
        &mut self,
        view: &mut ClientView,
        port: &mut (impl TerminalInputPort + ?Sized),
        events: Vec<ModalInputEvent>,
        now: Instant,
    ) {
        for event in events {
            if let ModalInputEvent::HostReply(reply) = event {
                if let Some(appearance) = self.host_reply(reply, now) {
                    view.configure_host_terminal(appearance, self.host_appearance.colors());
                }
                continue;
            }
            if let ModalInputEvent::Focus(focused) = event {
                self.pointer.set_host_focus(focused);
                if !focused {
                    view.cancel_prefix();
                    self.pointer.cancel_list_scroll();
                    self.pointer.cancel_modal_press();
                    self.pointer.cancel_scrollbar();
                }
                port.observe_terminal(TerminalObservation::Focus(focused));
                continue;
            }
            if event == ModalInputEvent::InputFailure {
                view.report_terminal_input_unavailable();
                continue;
            }
            if !matches!(
                event,
                ModalInputEvent::Mouse(_) | ModalInputEvent::Completeness(_)
            ) {
                if self.pointer.flush_list_scroll(view, port) {
                    self.epoch = match self.epoch {
                        Some(ModalEpoch::Setup(_)) => {
                            match port.native_capture_context(WorkbenchCaptureOwner::Setup) {
                                Some(crate::workbench_client::CaptureContext::Setup(context)) => {
                                    Some(ModalEpoch::Setup(context.token))
                                }
                                _ => None,
                            }
                        }
                        Some(ModalEpoch::Worktree(_)) => {
                            match port.native_capture_context(WorkbenchCaptureOwner::Worktree) {
                                Some(crate::workbench_client::CaptureContext::Worktree(
                                    context,
                                )) => Some(ModalEpoch::Worktree(context.token)),
                                _ => None,
                            }
                        }
                        other => other,
                    };
                }
                self.pointer.cancel_list_scroll();
            }
            let Some(epoch) = self.epoch else {
                continue;
            };
            if let ModalInputEvent::Mouse(event) = event {
                self.observe_button_press(event);
                self.pointer.external_capture_event(event);
                let decision = self.pointer.modal_event(port, event);
                self.capture_modal_release(event);
                if presses_button(event) {
                    self.modal_release = Some(event.button);
                }
                if decision {
                    self.epoch = None;
                    let _events = self.decoder.cancel(now);
                    self.pointer.stale_map();
                } else {
                    // A wheel edit replaces selection authority but retains the
                    // same input owner. It never acknowledges the new token.
                    self.epoch = match epoch {
                        ModalEpoch::Setup(_) => {
                            match port.native_capture_context(WorkbenchCaptureOwner::Setup) {
                                Some(crate::workbench_client::CaptureContext::Setup(context)) => {
                                    Some(ModalEpoch::Setup(context.token))
                                }
                                _ => None,
                            }
                        }
                        ModalEpoch::Worktree(_) => {
                            match port.native_capture_context(WorkbenchCaptureOwner::Worktree) {
                                Some(crate::workbench_client::CaptureContext::Worktree(
                                    context,
                                )) => Some(ModalEpoch::Worktree(context.token)),
                                _ => None,
                            }
                        }
                        ModalEpoch::Rename(_) => Some(epoch),
                    };
                }
                continue;
            }
            if !matches!(event, ModalInputEvent::Completeness(_)) {
                self.pointer.cancel_modal_press();
            }
            let token = match epoch {
                ModalEpoch::Worktree(token) => {
                    self.apply_worktree_event(port, token, event);
                    continue;
                }
                ModalEpoch::Rename(token) => token,
                ModalEpoch::Setup(token) => {
                    self.apply_setup_event(port, token, event);
                    continue;
                }
            };
            let edit = match event {
                ModalInputEvent::Append(ref text) => RenameEdit::Append(text),
                ModalInputEvent::Paste(ref text) => RenameEdit::Paste(text),
                ModalInputEvent::Backspace => RenameEdit::Backspace,
                ModalInputEvent::Left => RenameEdit::Left,
                ModalInputEvent::Right => RenameEdit::Right,
                ModalInputEvent::Home => RenameEdit::Home,
                ModalInputEvent::End => RenameEdit::End,
                ModalInputEvent::Delete => RenameEdit::Delete,
                ModalInputEvent::Line(key) => RenameEdit::Line(key),
                ModalInputEvent::Fault => RenameEdit::Fault,
                ModalInputEvent::Completeness(complete) => RenameEdit::Completeness(complete),
                ModalInputEvent::Submit => {
                    let _disposition =
                        port.surface_action(SurfaceAction::Rename(RenameAction::Submit(token)));
                    continue;
                }
                ModalInputEvent::Cancel => {
                    port.surface_action(SurfaceAction::Rename(RenameAction::Cancel(token)));
                    continue;
                }
                ModalInputEvent::NextField
                | ModalInputEvent::PreviousChoice
                | ModalInputEvent::NextChoice
                | ModalInputEvent::InputFailure
                | ModalInputEvent::Mouse(_)
                | ModalInputEvent::Focus(_)
                | ModalInputEvent::HostReply(_) => continue,
            };
            let _accepted = port.surface_input(SurfaceInput::Rename { token, edit });
        }
    }

    fn apply_worktree_event(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        token: crate::workbench_state::worktree_launch::WorktreeToken,
        event: ModalInputEvent,
    ) {
        use crate::workbench_client::{CaptureContext, CaptureReadiness};
        use crate::workbench_state::worktree_launch::{WorktreeEdit as E, WorktreeStage as S};
        let Some(CaptureContext::Worktree(context)) =
            port.native_capture_context(WorkbenchCaptureOwner::Worktree)
        else {
            return;
        };
        if context.token != token {
            return;
        }
        if context.readiness == CaptureReadiness::Recovery {
            if event == ModalInputEvent::Cancel {
                port.surface_action(SurfaceAction::Worktree(WorktreeAction::Dismiss(token)));
            }
            return;
        }
        // The removal decision's keys move among its box and buttons, Space turns the box over,
        // and Enter takes the action of the control holding them.
        if context.stage == S::Remove {
            let edit = match event {
                ModalInputEvent::Submit => {
                    port.surface_action(SurfaceAction::Worktree(WorktreeAction::Activate(token)));
                    return;
                }
                ModalInputEvent::Cancel => {
                    port.surface_action(SurfaceAction::Worktree(WorktreeAction::Dismiss(token)));
                    return;
                }
                ModalInputEvent::NextField => E::NextField,
                ModalInputEvent::Left => E::Left,
                ModalInputEvent::Right => E::Right,
                ModalInputEvent::Append(ref text) if text == " " => E::Append(" "),
                _ => return,
            };
            if port.surface_input(SurfaceInput::Worktree { token, edit })
                && let Some(CaptureContext::Worktree(context)) =
                    port.native_capture_context(WorkbenchCaptureOwner::Worktree)
            {
                self.epoch = Some(ModalEpoch::Worktree(context.token));
            }
            return;
        }
        if matches!(context.stage, S::ResumeRemove | S::AbandonRemove) {
            match event {
                ModalInputEvent::Submit => {
                    port.surface_action(SurfaceAction::Worktree(WorktreeAction::Submit(token)));
                }
                ModalInputEvent::Cancel => {
                    port.surface_action(SurfaceAction::Worktree(WorktreeAction::Dismiss(token)));
                }
                _ => {}
            }
            return;
        }
        let selecting = matches!(context.stage, S::Checkout);
        // Choice lists own framed reports in the decoder and have no partial
        // text to submit. A mouse/focus CSI must not revoke its own painted token.
        if selecting && matches!(event, ModalInputEvent::Completeness(_)) {
            return;
        }
        let edit = match event {
            ModalInputEvent::NextField => E::NextField,
            ModalInputEvent::PreviousChoice => E::Previous,
            ModalInputEvent::NextChoice => E::Next,
            ModalInputEvent::Append(ref text) if selecting => match text.as_str() {
                "[" => E::Previous,
                "]" => E::Next,
                _ => return,
            },
            ModalInputEvent::Append(ref text) => E::Append(text),
            ModalInputEvent::Paste(ref text) => E::Paste(text),
            ModalInputEvent::Backspace => E::Backspace,
            ModalInputEvent::Left => E::Left,
            ModalInputEvent::Right => E::Right,
            ModalInputEvent::Home => E::Home,
            ModalInputEvent::End => E::End,
            ModalInputEvent::Delete => E::Delete,
            ModalInputEvent::Line(key) => E::Line(key),
            ModalInputEvent::Fault => E::Fault,
            ModalInputEvent::Completeness(complete) => E::Completeness(complete),
            ModalInputEvent::Submit => {
                port.surface_action(SurfaceAction::Worktree(WorktreeAction::Submit(token)));
                return;
            }
            ModalInputEvent::Cancel => {
                port.surface_action(SurfaceAction::Worktree(WorktreeAction::Dismiss(token)));
                return;
            }
            ModalInputEvent::InputFailure
            | ModalInputEvent::Mouse(_)
            | ModalInputEvent::Focus(_)
            | ModalInputEvent::HostReply(_) => return,
        };
        if port.surface_input(SurfaceInput::Worktree { token, edit })
            && let Some(CaptureContext::Worktree(context)) =
                port.native_capture_context(WorkbenchCaptureOwner::Worktree)
        {
            self.epoch = Some(ModalEpoch::Worktree(context.token));
        }
    }

    fn apply_setup_event(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        token: SetupToken,
        event: ModalInputEvent,
    ) {
        use crate::workbench_client::{CaptureContext, CaptureReadiness};

        let Some(CaptureContext::Setup(context)) =
            port.native_capture_context(WorkbenchCaptureOwner::Setup)
        else {
            return;
        };
        if context.token != token {
            return;
        }
        if context.readiness == CaptureReadiness::Recovery {
            if event == ModalInputEvent::Cancel {
                port.surface_action(SurfaceAction::Setup(SetupAction::Cancel(token)));
            }
            return;
        }
        let edit = match event {
            ModalInputEvent::NextField => SetupEdit::NextField,
            ModalInputEvent::PreviousChoice => SetupEdit::SelectPreviousProject,
            ModalInputEvent::NextChoice => SetupEdit::SelectNextProject,
            ModalInputEvent::Append(ref text)
                if matches!(
                    context.stage,
                    SetupStage::QuickProject | SetupStage::ChooseWorkspaceProject
                ) =>
            {
                match text.as_str() {
                    "[" => SetupEdit::SelectPreviousProject,
                    "]" => SetupEdit::SelectNextProject,
                    _ => return,
                }
            }
            ModalInputEvent::Append(ref text) => SetupEdit::Append(text),
            ModalInputEvent::Paste(ref text) => SetupEdit::Paste(text),
            ModalInputEvent::Backspace => SetupEdit::Backspace,
            ModalInputEvent::Left => SetupEdit::Left,
            ModalInputEvent::Right => SetupEdit::Right,
            ModalInputEvent::Home => SetupEdit::Home,
            ModalInputEvent::End => SetupEdit::End,
            ModalInputEvent::Delete => SetupEdit::Delete,
            ModalInputEvent::Line(key) => SetupEdit::Line(key),
            ModalInputEvent::Fault => SetupEdit::Fault,
            ModalInputEvent::Completeness(complete) => SetupEdit::Completeness(complete),
            ModalInputEvent::Submit => {
                let _disposition =
                    port.surface_action(SurfaceAction::Setup(SetupAction::Submit(token)));
                return;
            }
            ModalInputEvent::Cancel => {
                port.surface_action(SurfaceAction::Setup(SetupAction::Cancel(token)));
                return;
            }
            ModalInputEvent::InputFailure
            | ModalInputEvent::Mouse(_)
            | ModalInputEvent::Focus(_)
            | ModalInputEvent::HostReply(_) => return,
        };
        let selecting = matches!(
            edit,
            SetupEdit::SelectPreviousProject | SetupEdit::SelectNextProject | SetupEdit::NextField
        );
        if port.surface_input(SurfaceInput::Setup { token, edit })
            && selecting
            && let Some(CaptureContext::Setup(context)) =
                port.native_capture_context(WorkbenchCaptureOwner::Setup)
            && matches!(
                context.stage,
                SetupStage::ChooseWorkspaceProject
                    | SetupStage::QuickProject
                    | SetupStage::QuickName
                    | SetupStage::QuickDirectory
            )
        {
            // Selection changes draw authority, while this decoder still owns the same picker.
            self.epoch = Some(ModalEpoch::Setup(context.token));
            self.decoder
                .set_capacity(if context.stage == SetupStage::QuickDirectory {
                    ModalCapacity::Bytes4096
                } else {
                    ModalCapacity::Scalars512
                });
        }
    }

    /// A button press reaches this Client only while its window is in front, so the pointer acts on
    /// it even when the host's focus-in report is late or went missing.
    fn observe_button_press(&mut self, event: super::MouseEvent) {
        if presses_button(event) {
            self.pointer.set_host_focus(true);
        }
    }

    fn capture_modal_release(&mut self, event: super::MouseEvent) -> bool {
        if event.action == super::MouseAction::Release
            && self.modal_release.is_some_and(|button| {
                event.button == button || event.button == super::MouseButton::None
            })
        {
            match self.pointer.modal_release_ownership() {
                ReleaseOwnership::Active | ReleaseOwnership::Cleanup => {
                    // Active controls run first. Cleanup tombstones are
                    // settled by the earlier cancelled-owner passes without
                    // consulting the current surface.
                    return false;
                }
                ReleaseOwnership::None => {}
            }
            self.modal_release = None;
            self.pointer_packet = true;
            self.keys.capture_pending();
            return true;
        }
        if event.action == super::MouseAction::Press
            && !matches!(
                event.button,
                super::MouseButton::WheelUp
                    | super::MouseButton::WheelDown
                    | super::MouseButton::WheelLeft
                    | super::MouseButton::WheelRight
            )
        {
            self.modal_release = None;
        }
        false
    }

    /// A key that may decide the close question `owner` keeps the rest of its packet from every
    /// other owner. One that only moves among the question's controls or turns its box over leaves
    /// the rest to the question, while that still has the keys.
    fn fence_close_question<Port: TerminalInputPort + ?Sized>(
        &mut self,
        view: &ClientView,
        port: &Port,
        owner: WorkbenchCaptureOwner,
        key: ClientKey,
    ) {
        let decides = !matches!(
            key,
            ClientKey::Tab | ClientKey::Left | ClientKey::Right | ClientKey::Plain(' ')
        );
        if decides || Self::projected_capture(view, port) != Some(CaptureOwner::Native(owner)) {
            self.confirm_packet = true;
            self.keys.capture_pending();
        }
    }

    fn capture_confirmation_mouse<Port: TerminalInputPort + ?Sized>(
        &mut self,
        port: &mut Port,
        event: super::MouseEvent,
    ) {
        let decision = self.pointer.confirmation_event(port, event);
        self.capture_modal_release(event);
        if decision == Some(false)
            && event.action == super::MouseAction::Press
            && matches!(
                event.button,
                super::MouseButton::Left | super::MouseButton::Right | super::MouseButton::Middle
            )
        {
            self.modal_release = Some(event.button);
        }
        self.confirm_packet = true;
        self.keys.capture_pending();
    }
}
