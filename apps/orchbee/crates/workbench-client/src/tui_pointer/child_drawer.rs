//! Local drawer edge gestures admit only a successfully painted drawer edge; the release keeps where
//! the edge settled as every drawer's start.
use super::{
    CancelledChromeRelease, Gesture, LayoutAction, MouseAction, MouseButton, MouseEvent,
    PointerOutcome, PointerState, SurfaceAction, TerminalInputPort,
};
use crate::{
    client_view::Modifiers,
    tui_layout::{DrawerEdgeDrag, DrawnDrawerEdge},
};

impl PointerState {
    pub(crate) fn child_drawer_preview(&self) -> Option<&DrawerEdgeDrag> {
        match &self.gesture {
            Gesture::ChildDrawer(drag) => Some(drag),
            _ => None,
        }
    }

    /// Cancels an unreleased drag; the drawers keep the start they had.
    pub(crate) fn cancel_child_drawer(&mut self) -> bool {
        if matches!(self.gesture, Gesture::ChildDrawer(_)) {
            self.gesture = Gesture::Idle;
            self.cancelled_chrome_release
                .get_or_insert(CancelledChromeRelease::ChildDrawer);
            true
        } else {
            false
        }
    }

    pub(super) fn begin_child_drawer(
        &mut self,
        target: DrawnDrawerEdge,
        event: MouseEvent,
    ) -> PointerOutcome {
        if event.action != MouseAction::Press
            || event.button != MouseButton::Left
            || event.mods != Modifiers::NONE
        {
            return PointerOutcome::Ignored;
        }
        if let Some(drag) = DrawerEdgeDrag::begin(target, event.column, event.row) {
            self.click = None;
            self.wheel.clear();
            self.gesture = Gesture::ChildDrawer(drag);
        }
        PointerOutcome::Handled
    }

    pub(super) fn child_drawer_event<Port: TerminalInputPort + ?Sized>(
        &mut self,
        port: &mut Port,
        event: MouseEvent,
    ) -> PointerOutcome {
        let Gesture::ChildDrawer(drag) = &mut self.gesture else {
            return PointerOutcome::Ignored;
        };
        if event.mods.shift {
            self.cancel_child_drawer();
            return self
                .cancelled_chrome_event(event)
                .unwrap_or(PointerOutcome::Ignored);
        }
        if self
            .map
            .as_ref()
            .is_none_or(|map| !map.exposes_child_drawer_edge(&drag.painted))
        {
            self.cancel_child_drawer();
            return self
                .cancelled_chrome_event(event)
                .unwrap_or(PointerOutcome::Handled);
        }
        match event.action {
            MouseAction::Motion if event.button == MouseButton::Left => {
                drag.update(event.row);
            }
            MouseAction::Release
                if matches!(event.button, MouseButton::Left | MouseButton::None) =>
            {
                let Gesture::ChildDrawer(mut drag) = std::mem::take(&mut self.gesture) else {
                    unreachable!()
                };
                drag.update(event.row);
                if drag.moved() {
                    port.surface_action(SurfaceAction::Layout(LayoutAction::ChildDrawer {
                        start: drag.start,
                    }));
                }
                return PointerOutcome::ChromeGestureEnded;
            }
            _ => {}
        }
        PointerOutcome::Handled
    }
}
