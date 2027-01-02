//! Painted modal controls retain their press authority until matching release.
//! The state owner then validates that exact token before any shared effect.
use super::{
    BoardAction, CloseDecision, CopyAction, FindAction, FrameHitMap, Gesture, HitResolution,
    InteractionTarget, ModalControl, Modifiers, MotionObservability, MouseAction, MouseButton,
    MouseEvent, PointerOutcome, PointerState, ReleaseOwnership, RenameAction, SetupAction,
    SurfaceAction, SurfaceInput, TerminalInputPort, WorktreeAction,
};
use crate::tui_hit_map::modal::{
    ControlTarget, Fingerprint, Projection, accepts_confirmation, accepts_copy, accepts_find,
    accepts_login, accepts_modal, accepts_sessions,
};
use orchbee_client_exchange::time::Instant;

/// Live pointer position and hover for specialized modal controls. Press
/// authority stays in `PaintedPress`; snapshots combine both without moving
/// any semantic effect into the renderer.
#[derive(Default)]
pub(super) struct ProjectionState {
    position: Option<(u16, u16)>,
    hovered: Option<Fingerprint>,
    redraw_after_publish: bool,
}

impl ProjectionState {
    fn replace_hover(&mut self, next: Option<Fingerprint>) -> bool {
        if self.hovered == next {
            return false;
        }
        self.hovered = next;
        true
    }

    fn observe_motion(
        &mut self,
        map: Option<&FrameHitMap>,
        observability: MotionObservability,
        event: MouseEvent,
        accepts: impl Fn(&ControlTarget) -> bool,
    ) -> bool {
        if observability != MotionObservability::AnyMotion
            || event.mods.shift
            || (event.action != MouseAction::Motion && self.position.is_none())
        {
            return false;
        }
        self.position = Some((event.column, event.row));
        let next = map
            .and_then(|map| map.modal_fingerprint_at(event.column, event.row))
            .filter(|fingerprint| accepts(&fingerprint.target))
            .filter(Fingerprint::enabled);
        self.replace_hover(next)
    }

    fn snapshot(&self, pressed: Option<Fingerprint>, suppress_hover: bool) -> Projection {
        Projection {
            hovered: if suppress_hover {
                None
            } else {
                self.hovered.clone()
            },
            pressed,
        }
    }

    fn publish(
        &mut self,
        map: &FrameHitMap,
        pressed: Option<Fingerprint>,
        suppress_hover: bool,
    ) -> bool {
        if pressed.is_none() {
            let next = self
                .position
                .and_then(|(column, row)| map.modal_fingerprint_at(column, row))
                .filter(Fingerprint::enabled);
            self.replace_hover(next);
        }
        self.redraw_after_publish = map.modal_projection != self.snapshot(pressed, suppress_hover);
        self.redraw_after_publish
    }

    fn invalidate_map(&mut self) {
        self.hovered = None;
        self.redraw_after_publish = false;
    }

    fn clear_transport(&mut self) {
        self.position = None;
        self.hovered = None;
        self.redraw_after_publish = false;
    }

    fn take_redraw_after_publish(&mut self) -> bool {
        std::mem::take(&mut self.redraw_after_publish)
    }
}

pub(super) struct PaintedPress {
    fingerprint: Fingerprint,
    backdrop: bool,
    column: u16,
    row: u16,
    cancelled: bool,
}

/// Cleanup-only disposition for a painted press whose semantic effect was
/// already revoked. It never consults current geometry or replays the target.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum CancelledModalEvent {
    Ignored,
    Captured,
    Retired,
    Ended,
}

impl PaintedPress {
    pub(super) fn active(&self) -> bool {
        !self.cancelled
    }
    fn active_fingerprint(&self) -> Option<Fingerprint> {
        if self.active() && !self.backdrop {
            Some(self.fingerprint.clone())
        } else {
            None
        }
    }
    fn release_ownership(&self) -> ReleaseOwnership {
        if self.active() {
            ReleaseOwnership::Active
        } else {
            ReleaseOwnership::Cleanup
        }
    }
    pub(super) fn cancel(&mut self) {
        self.cancelled = true;
    }

    pub(super) fn exposed_in(&self, map: &FrameHitMap) -> bool {
        self.matches_map(map, self.column, self.row)
    }

    fn matches_map(&self, map: &FrameHitMap, column: u16, row: u16) -> bool {
        let current = if self.backdrop {
            map.modal_backdrop_fingerprint_at(column, row)
        } else {
            map.modal_fingerprint_at(column, row)
        };
        current.as_ref() == Some(&self.fingerprint)
    }
}

enum ControlEvent {
    Ignored,
    Captured,
    Released(Option<ControlTarget>),
}

fn cancelled_press_event(
    press: &mut Option<PaintedPress>,
    event: MouseEvent,
) -> CancelledModalEvent {
    let Some(pending) = press.as_ref() else {
        return CancelledModalEvent::Ignored;
    };
    if pending.active() {
        return CancelledModalEvent::Ignored;
    }
    let fresh_press = event.action == MouseAction::Press
        && !matches!(
            event.button,
            MouseButton::WheelUp
                | MouseButton::WheelDown
                | MouseButton::WheelLeft
                | MouseButton::WheelRight
        );
    if fresh_press {
        *press = None;
        return CancelledModalEvent::Retired;
    }
    if event.action == MouseAction::Release
        && matches!(event.button, MouseButton::Left | MouseButton::None)
    {
        *press = None;
        return CancelledModalEvent::Ended;
    }
    CancelledModalEvent::Captured
}

fn control_event(
    map: Option<&FrameHitMap>,
    capture: bool,
    admit_new: bool,
    press: &mut Option<PaintedPress>,
    event: MouseEvent,
    accepts: impl Fn(&ControlTarget) -> bool,
) -> ControlEvent {
    if !capture {
        if let Some(press) = press {
            press.cancel();
        }
        return ControlEvent::Ignored;
    }
    if let Some(pending) = press {
        if event.mods != Modifiers::NONE {
            pending.cancel();
        }
        if event.action == MouseAction::Motion {
            pending.column = event.column;
            pending.row = event.row;
            if !map.is_some_and(|map| pending.matches_map(map, event.column, event.row)) {
                // Leaving this exact painted target ends the click intent.
                // Moving back cannot re-arm it without a new press.
                pending.cancel();
            }
        }
        if matches!(event.button, MouseButton::Left | MouseButton::None) {
            if event.action == MouseAction::Motion {
                return ControlEvent::Captured;
            }
            if event.action == MouseAction::Release {
                let Some(pending) = press.take() else {
                    return ControlEvent::Ignored;
                };
                let current =
                    map.is_some_and(|map| pending.matches_map(map, event.column, event.row));
                let admitted = !pending.cancelled && current;
                return ControlEvent::Released(admitted.then_some(pending.fingerprint.target));
            }
        }
        if event.action == MouseAction::Press {
            *press = None;
        }
    }
    if event.action != MouseAction::Press
        || event.button != MouseButton::Left
        || event.mods != Modifiers::NONE
        || !admit_new
    {
        return ControlEvent::Ignored;
    }
    let Some(map) = map else {
        return ControlEvent::Ignored;
    };
    let backdrop = matches!(
        map.hit(event.column, event.row),
        HitResolution::OverlayBackdrop
    );
    let Some(fingerprint) = map
        .modal_fingerprint_at(event.column, event.row)
        .or_else(|| map.modal_backdrop_fingerprint_at(event.column, event.row))
        .filter(Fingerprint::enabled)
        .filter(|fingerprint| accepts(&fingerprint.target))
    else {
        return ControlEvent::Ignored;
    };
    *press = Some(PaintedPress {
        fingerprint,
        backdrop,
        column: event.column,
        row: event.row,
        cancelled: false,
    });
    ControlEvent::Captured
}

impl PointerState {
    pub(super) fn modal_projection(&self) -> Projection {
        let close = self
            .close_press
            .as_ref()
            .and_then(PaintedPress::active_fingerprint);
        let modal = self
            .modal_press
            .as_ref()
            .and_then(PaintedPress::active_fingerprint);
        let pressed = match (close, modal) {
            (Some(fingerprint), None) | (None, Some(fingerprint)) => Some(fingerprint),
            (None, None) | (Some(_), Some(_)) => None,
        };
        let suppress_hover = self.close_press.is_some()
            || self.modal_press.is_some()
            || self.interactions.release_ownership() != ReleaseOwnership::None;
        self.modal_projection.snapshot(pressed, suppress_hover)
    }

    fn observe_modal_motion(
        &mut self,
        event: MouseEvent,
        accepts: impl Fn(&ControlTarget) -> bool,
    ) -> bool {
        if !self.capture || self.host_unfocused {
            return false;
        }
        self.modal_projection.observe_motion(
            self.map.as_ref(),
            self.motion_observability,
            event,
            accepts,
        )
    }

    pub(super) fn publish_modal_projection(&mut self, map: &FrameHitMap) -> bool {
        let projection = self.modal_projection();
        let suppress_hover = self.close_press.is_some()
            || self.modal_press.is_some()
            || self.interactions.release_ownership() != ReleaseOwnership::None;
        self.modal_projection
            .publish(map, projection.pressed, suppress_hover)
    }

    pub(super) fn invalidate_modal_projection(&mut self) {
        self.modal_projection.invalidate_map();
    }

    pub(super) fn clear_modal_transport(&mut self) {
        self.modal_projection.clear_transport();
    }

    pub(super) fn take_modal_projection_redraw(&mut self) -> bool {
        self.modal_projection.take_redraw_after_publish()
    }

    fn can_admit_modal_press(&self) -> bool {
        self.close_press.is_none()
            && self.modal_press.is_none()
            && self.interactions.release_ownership() == ReleaseOwnership::None
            && matches!(self.gesture, Gesture::Idle)
    }

    /// Settles only already-cancelled painted presses. Active controls keep
    /// their normal owner so an exact release can still run its declared
    /// effect. A late cancelled release is taken once without a hit lookup.
    pub(crate) fn cancelled_modal_event(&mut self, event: MouseEvent) -> CancelledModalEvent {
        let close = cancelled_press_event(&mut self.close_press, event);
        let modal = cancelled_press_event(&mut self.modal_press, event);
        let outcome = if close == CancelledModalEvent::Ended || modal == CancelledModalEvent::Ended
        {
            CancelledModalEvent::Ended
        } else if close == CancelledModalEvent::Retired || modal == CancelledModalEvent::Retired {
            CancelledModalEvent::Retired
        } else if close == CancelledModalEvent::Captured || modal == CancelledModalEvent::Captured {
            CancelledModalEvent::Captured
        } else {
            CancelledModalEvent::Ignored
        };
        if matches!(
            outcome,
            CancelledModalEvent::Ended | CancelledModalEvent::Retired
        ) {
            self.modal_projection.clear_transport();
        }
        outcome
    }

    /// Exact pointer-side owner of the dispatcher's matching release latch.
    ///
    /// Active generic, confirmation and legacy modal controls must process
    /// their release before the packet latch fences its tail. Cancelled arms
    /// retain cleanup ownership without retaining semantic authority.
    pub(crate) fn modal_release_ownership(&self) -> ReleaseOwnership {
        let mut ownership = self.interactions.release_ownership();
        for press in [&self.close_press, &self.modal_press].into_iter().flatten() {
            ownership = ownership.merge(press.release_ownership());
        }
        if self.copy_drag.is_some() {
            ownership = ownership.merge(ReleaseOwnership::Active);
        }
        ownership
    }

    pub(super) fn copy_control_event(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        event: MouseEvent,
    ) -> bool {
        self.observe_modal_motion(event, accepts_copy);
        let admit_new = self.can_admit_modal_press();
        let ControlEvent::Released(target) = control_event(
            self.map.as_ref(),
            self.capture,
            admit_new,
            &mut self.modal_press,
            event,
            accepts_copy,
        ) else {
            return false;
        };
        if target.is_none() {
            self.modal_projection.clear_transport();
        }
        if let Some(ControlTarget::Copy(token, control)) = target {
            port.surface_action(SurfaceAction::CopyMode(CopyAction::Control {
                token,
                control,
            }));
        }
        self.stale_map();
        true
    }
    /// Settles hover over the Find bar's controls for any report while the bar is open.
    pub(super) fn observe_find_motion(&mut self, event: MouseEvent) {
        self.observe_modal_motion(event, accepts_find);
    }

    /// A press and its plain left release on one Find bar control; the bar checks its token
    /// before it acts. `None` when the report belongs to no control press, otherwise whether a
    /// release settled.
    pub(super) fn find_control_event(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        event: MouseEvent,
    ) -> Option<bool> {
        self.observe_modal_motion(event, accepts_find);
        let admit_new = self.can_admit_modal_press();
        match control_event(
            self.map.as_ref(),
            self.capture,
            admit_new,
            &mut self.modal_press,
            event,
            accepts_find,
        ) {
            ControlEvent::Ignored => None,
            ControlEvent::Captured => Some(false),
            ControlEvent::Released(target) => {
                if target.is_none() {
                    self.modal_projection.clear_transport();
                }
                if let Some(ControlTarget::Find(token, control)) = target {
                    port.surface_action(SurfaceAction::Find(FindAction::Control {
                        token,
                        control,
                    }));
                }
                self.stale_map();
                Some(true)
            }
        }
    }

    /// A press and its release on a control of the login overlay; the picker checks the
    /// question's token before it acts. True when the event belonged to a control.
    pub(crate) fn machine_login_event(
        &mut self,
        view: &mut crate::client_view::ClientView,
        event: MouseEvent,
    ) -> bool {
        // The wheel over a list that scrolls moves it at the next packet boundary.
        if self.queue_list_scroll(event) {
            return false;
        }
        self.observe_modal_motion(event, accepts_login);
        let admit_new = self.can_admit_modal_press();
        let ControlEvent::Released(target) = control_event(
            self.map.as_ref(),
            self.capture,
            admit_new,
            &mut self.modal_press,
            event,
            accepts_login,
        ) else {
            return false;
        };
        match target {
            Some(ControlTarget::Login(token, control)) => {
                view.machines.login_control(token, control);
            }
            Some(ControlTarget::Waiting(login, control)) => {
                view.machines.waiting_control(login, control);
            }
            Some(ControlTarget::Move(token, control)) => {
                view.machines.move_control(token, control);
            }
            Some(ControlTarget::HostReplacement(token, confirm)) => {
                view.machines.host_replacement_control(token, confirm);
            }
            Some(ControlTarget::Refusal(token)) => {
                view.machines.refusal_control(token);
            }
            Some(ControlTarget::LeftTerminals(token, control)) => {
                view.machines.left_terminals_control(token, control);
            }
            Some(_) => {}
            None => self.modal_projection.clear_transport(),
        }
        self.stale_map();
        true
    }
    /// A press and release on the Session switcher's painted page; true when it decided.
    pub(crate) fn sessions_event(
        &mut self,
        view: &mut crate::client_view::ClientView,
        event: MouseEvent,
    ) -> bool {
        self.observe_modal_motion(event, accepts_sessions);
        let admit_new = self.can_admit_modal_press();
        let ControlEvent::Released(target) = control_event(
            self.map.as_ref(),
            self.capture,
            admit_new,
            &mut self.modal_press,
            event,
            accepts_sessions,
        ) else {
            return false;
        };
        match target {
            Some(ControlTarget::Sessions(token, control)) => {
                view.sessions.control(token, control);
            }
            Some(_) => {}
            None => self.modal_projection.clear_transport(),
        }
        self.stale_map();
        true
    }
    pub(crate) fn board_event(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        event: MouseEvent,
        now: Instant,
    ) -> PointerOutcome {
        if super::plain_primary_press(event) {
            self.cancel_list_scroll();
        }
        let interaction =
            self.modal_interaction_event(event, now, InteractionTarget::is_agent_board);
        if interaction != PointerOutcome::Ignored {
            return interaction;
        }
        if self.queue_list_scroll(event) {
            return PointerOutcome::Handled;
        }
        if !self.capture || event.mods != Modifiers::NONE || event.action != MouseAction::Press {
            return PointerOutcome::Ignored;
        }
        let Some(map) = &self.map else {
            return PointerOutcome::Ignored;
        };
        match map.hit(event.column, event.row) {
            HitResolution::OverlayBackdrop
                if matches!(
                    event.button,
                    MouseButton::Left | MouseButton::Right | MouseButton::Middle
                ) =>
            {
                port.surface_action(SurfaceAction::AgentBoard(BoardAction::Dismiss));
                PointerOutcome::RegionsChanged
            }
            _ => PointerOutcome::Ignored,
        }
    }

    /// Revokes pending effects while retaining ownership of their late releases.
    pub(crate) fn cancel_modal_press(&mut self) {
        self.cancel_copy_drag();
        for press in [&mut self.close_press, &mut self.modal_press]
            .into_iter()
            .flatten()
        {
            press.cancel();
        }
        self.modal_projection.clear_transport();
    }

    /// Some consumes a close-control gesture; true also consumes the decision
    /// packet tail. Shared close effects wait for the matching release.
    pub(crate) fn confirmation_event(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        event: MouseEvent,
    ) -> Option<bool> {
        self.observe_modal_motion(event, accepts_confirmation);
        let admit_new = !self.host_unfocused && self.can_admit_modal_press();
        match control_event(
            self.map.as_ref(),
            self.capture,
            admit_new,
            &mut self.close_press,
            event,
            accepts_confirmation,
        ) {
            ControlEvent::Ignored => None,
            ControlEvent::Captured => Some(false),
            ControlEvent::Released(target) => {
                if target.is_none() {
                    self.modal_projection.clear_transport();
                }
                match target {
                    Some(ControlTarget::Close(token, confirm)) => {
                        port.surface_action(SurfaceAction::Close(CloseDecision::Workspace {
                            token,
                            confirm,
                        }));
                    }
                    Some(ControlTarget::TabClose(token, control)) => {
                        port.surface_action(SurfaceAction::Close(CloseDecision::Tab {
                            token,
                            control,
                        }));
                    }
                    Some(ControlTarget::PanelClose(token, control)) => {
                        port.surface_action(SurfaceAction::Close(CloseDecision::Panel {
                            token,
                            control,
                        }));
                    }
                    Some(ControlTarget::EndQuestion(token, confirm)) => {
                        port.surface_action(SurfaceAction::Close(CloseDecision::Program {
                            token,
                            confirm,
                        }));
                    }
                    Some(ControlTarget::LinkBox(token)) => {
                        port.surface_input(SurfaceInput::LinkBox {
                            token,
                            key: crate::client_view::ClientKey::Escape,
                        });
                    }
                    _ => {}
                }
                Some(true)
            }
        }
    }

    /// Returns true on an owned release, whose entire remaining packet must be
    /// captured even if current state refuses its stale painted authority.
    pub(crate) fn modal_event(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        event: MouseEvent,
    ) -> bool {
        if self.queue_list_scroll(event) {
            return false;
        }
        if super::plain_primary_press(event) {
            self.cancel_list_scroll();
        }
        self.observe_modal_motion(event, accepts_modal);
        let admit_new = !self.host_unfocused && self.can_admit_modal_press();
        let result = control_event(
            self.map.as_ref(),
            self.capture,
            admit_new,
            &mut self.modal_press,
            event,
            accepts_modal,
        );
        let ControlEvent::Released(target) = result else {
            return false;
        };
        if target.is_none() {
            self.modal_projection.clear_transport();
        }
        match target {
            Some(ControlTarget::Rename(token, submit)) => {
                port.surface_action(SurfaceAction::Rename(if submit {
                    RenameAction::Submit(token)
                } else {
                    RenameAction::Cancel(token)
                }));
            }
            Some(ControlTarget::Setup(token, control)) => match control {
                ModalControl::NextField => {
                    port.surface_input(SurfaceInput::Setup {
                        token,
                        edit: crate::workbench_state::workspace_setup::SetupEdit::NextField,
                    });
                }
                ModalControl::Choice(index) => {
                    port.surface_action(SurfaceAction::Setup(SetupAction::Choose { token, index }));
                }
                ModalControl::Submit => {
                    port.surface_action(SurfaceAction::Setup(SetupAction::Submit(token)));
                }
                ModalControl::Cancel => {
                    port.surface_action(SurfaceAction::Setup(SetupAction::Cancel(token)));
                }
                ModalControl::Close => {
                    port.surface_action(SurfaceAction::Setup(SetupAction::Close(token)));
                }
                ModalControl::Surface
                | ModalControl::Abandon
                | ModalControl::Field(_)
                | ModalControl::Toggle => {}
            },
            Some(ControlTarget::Worktree(token, control)) => match control {
                ModalControl::Field(index) => {
                    port.surface_input(SurfaceInput::Worktree {
                        token,
                        edit: crate::workbench_state::worktree_launch::WorktreeEdit::Field(index),
                    });
                }
                ModalControl::Abandon => {
                    port.surface_input(SurfaceInput::Worktree {
                        token,
                        edit: crate::workbench_state::worktree_launch::WorktreeEdit::Abandon,
                    });
                }
                ModalControl::Toggle => {
                    port.surface_input(SurfaceInput::Worktree {
                        token,
                        edit: crate::workbench_state::worktree_launch::WorktreeEdit::Toggle,
                    });
                }
                ModalControl::Choice(index) => {
                    port.surface_action(SurfaceAction::Worktree(WorktreeAction::Choose {
                        token,
                        index,
                    }));
                }
                ModalControl::Submit => {
                    port.surface_action(SurfaceAction::Worktree(WorktreeAction::Submit(token)));
                }
                ModalControl::Cancel | ModalControl::Close => {
                    port.surface_action(SurfaceAction::Worktree(WorktreeAction::Dismiss(token)));
                }
                ModalControl::Surface | ModalControl::NextField => {}
            },
            _ => {}
        }
        true
    }
}
