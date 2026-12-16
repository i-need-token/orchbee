//! Moving a separator between Areas of Tabs admits only its painted line; the release sets the
//! share of the split it divides, and Shift, an overlay or a repaint without the line cancels it.
use super::{
    CancelledChromeRelease, Gesture, LayoutAction, MouseAction, MouseButton, MouseEvent,
    PointerOutcome, PointerState, SurfaceAction, TerminalInputPort,
};
use crate::{
    client_view::Modifiers,
    tui_layout::{AreaSeparator, AreaSeparatorDrag},
};

impl PointerState {
    pub(crate) fn area_separator_preview(&self) -> Option<&AreaSeparatorDrag> {
        match &self.gesture {
            Gesture::AreaSeparator(drag) => Some(drag),
            _ => None,
        }
    }

    /// Cancels an unreleased drag; the separator stays where it was.
    pub(crate) fn cancel_area_separator(&mut self) -> bool {
        if matches!(self.gesture, Gesture::AreaSeparator(_)) {
            self.gesture = Gesture::Idle;
            self.cancelled_chrome_release
                .get_or_insert(CancelledChromeRelease::AreaSeparator);
            true
        } else {
            false
        }
    }

    pub(super) fn begin_area_separator(
        &mut self,
        target: AreaSeparator,
        event: MouseEvent,
    ) -> PointerOutcome {
        if event.action != MouseAction::Press
            || event.button != MouseButton::Left
            || event.mods != Modifiers::NONE
        {
            return PointerOutcome::Ignored;
        }
        if let Some(drag) = AreaSeparatorDrag::begin(target, event.column, event.row) {
            self.click = None;
            self.wheel.clear();
            self.gesture = Gesture::AreaSeparator(drag);
        }
        PointerOutcome::Handled
    }

    pub(super) fn area_separator_event<Port: TerminalInputPort + ?Sized>(
        &mut self,
        port: &mut Port,
        event: MouseEvent,
    ) -> PointerOutcome {
        let Gesture::AreaSeparator(drag) = &mut self.gesture else {
            return PointerOutcome::Ignored;
        };
        if event.mods.shift {
            self.cancel_area_separator();
            return self
                .cancelled_chrome_event(event)
                .unwrap_or(PointerOutcome::Ignored);
        }
        if self
            .map
            .as_ref()
            .is_none_or(|map| !map.exposes_area_separator(&drag.target))
        {
            self.cancel_area_separator();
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
                let Gesture::AreaSeparator(mut drag) = std::mem::take(&mut self.gesture) else {
                    unreachable!()
                };
                drag.update(event.column, event.row);
                if !drag.moved() {
                    return PointerOutcome::Handled;
                }
                port.surface_action(SurfaceAction::Layout(LayoutAction::AreaSeparator {
                    target: &drag.target,
                    ratio: drag.ratio,
                }));
                return PointerOutcome::ChromeGestureEnded;
            }
            _ => {}
        }
        PointerOutcome::Handled
    }
}
