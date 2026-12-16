//! Moving and sizing a floating window's box admit only its painted title row or corner; the
//! release keeps where the box settled and focuses a box drawn without the focus, and two clicks on
//! its title row expand or restore it.
use super::{
    CancelledChromeRelease, Gesture, Instant, LayoutAction, MouseAction, MouseButton, MouseEvent,
    PointerOutcome, PointerState, SurfaceAction, TerminalInputPort,
};
use crate::{
    client_view::Modifiers,
    tui_hit_map::FloatingAreaControl,
    tui_layout::{BoxGrip, DrawnFloatingBox, FloatingBoxDrag},
};

impl PointerState {
    pub(crate) fn floating_box_preview(&self) -> Option<&FloatingBoxDrag> {
        match &self.gesture {
            Gesture::FloatingBox(drag) => Some(drag),
            _ => None,
        }
    }

    /// Cancels an unreleased drag; the box stays where it was.
    pub(crate) fn cancel_floating_box(&mut self) -> bool {
        if matches!(self.gesture, Gesture::FloatingBox(_)) {
            self.gesture = Gesture::Idle;
            self.cancelled_chrome_release
                .get_or_insert(CancelledChromeRelease::FloatingBox);
            true
        } else {
            false
        }
    }

    pub(super) fn begin_floating_box(
        &mut self,
        target: DrawnFloatingBox,
        grip: BoxGrip,
        event: MouseEvent,
    ) -> PointerOutcome {
        if event.action != MouseAction::Press
            || event.button != MouseButton::Left
            || event.mods != Modifiers::NONE
        {
            return PointerOutcome::Ignored;
        }
        if let Some(drag) = FloatingBoxDrag::begin(target, grip, event.column, event.row) {
            self.click = None;
            self.wheel.clear();
            self.gesture = Gesture::FloatingBox(drag);
        }
        PointerOutcome::Handled
    }

    pub(super) fn floating_box_event<Port: TerminalInputPort + ?Sized>(
        &mut self,
        port: &mut Port,
        now: Instant,
        event: MouseEvent,
    ) -> PointerOutcome {
        let Gesture::FloatingBox(drag) = &mut self.gesture else {
            return PointerOutcome::Ignored;
        };
        if event.mods.shift {
            self.cancel_floating_box();
            return self
                .cancelled_chrome_event(event)
                .unwrap_or(PointerOutcome::Ignored);
        }
        if self
            .map
            .as_ref()
            .is_none_or(|map| !map.exposes_floating_box(&drag.target))
        {
            self.cancel_floating_box();
            return self
                .cancelled_chrome_event(event)
                .unwrap_or(PointerOutcome::Handled);
        }
        match event.action {
            MouseAction::Motion if event.button == MouseButton::Left => {
                drag.update(event.column, event.row);
            }
            MouseAction::Release
                if matches!(event.button, MouseButton::Left | MouseButton::None) =>
            {
                let Gesture::FloatingBox(mut drag) = std::mem::take(&mut self.gesture) else {
                    unreachable!()
                };
                drag.update(event.column, event.row);
                let window = &drag.target.terminal_context_id;
                // A press on a box drawn without the focus focuses it, as a press anywhere on it
                // does, whatever else its release decides.
                let focus = drag
                    .target
                    .unfocused
                    .then(|| FloatingAreaControl::Restore(window.clone()));
                if drag.moved() {
                    self.box_clicks.clear();
                    port.surface_action(SurfaceAction::Layout(LayoutAction::FloatingBox {
                        terminal_context_id: window,
                        frame: drag.frame(),
                    }));
                    if let Some(focus) = &focus {
                        port.surface_action(SurfaceAction::FloatingArea(focus));
                    }
                } else if drag.grips_title()
                    && self
                        .box_clicks
                        .click(window.clone(), (event.column, event.row), now)
                {
                    port.surface_action(SurfaceAction::FloatingArea(&FloatingAreaControl::Resize(
                        window.clone(),
                    )));
                } else {
                    if let Some(focus) = &focus {
                        port.surface_action(SurfaceAction::FloatingArea(focus));
                    }
                    // A click that left the box where it was decides nothing more, so it raises no
                    // packet fence: a host can deliver the second click of a double-click in the
                    // same read.
                    return PointerOutcome::Handled;
                }
                return PointerOutcome::ChromeGestureEnded;
            }
            _ => {}
        }
        PointerOutcome::Handled
    }
}
