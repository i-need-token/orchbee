//! A press on the Tab row of an Area of Tabs this window draws without the focus. A release where it
//! pressed acts as a click on that row always did; a drag focuses that Area and carries what it
//! pressed as a drag from the focused Tab row does, from the first frame that paints the row with
//! the focus.
use super::TabDrag;
use crate::client_view::Modifiers;
use crate::terminal_events::{MouseAction, MouseButton, MouseEvent};
use crate::tui_hit_map::interaction::Fingerprint;
use crate::tui_hit_map::tabs::tab_regions;
use crate::tui_hit_map::{
    FloatingAreaControl, FrameHitMap, HitTarget, InteractionTarget, PrimaryContract, contains,
};
use crate::tui_pointer::{Gesture, PointerOutcome, PointerState, focus_area, plain_primary_press};
use crate::workbench_client::input::{TabDragSource, TerminalInputPort};
use orchbee_workbench_protocol::WorkbenchTerminalContextId;

pub(in crate::tui_pointer) struct AreaTabPress {
    area: WorkbenchTerminalContextId,
    /// The Tab's control, or the group name's, as the press found it painted.
    pressed: Fingerprint,
    origin: (u16, u16),
    phase: Phase,
}

enum Phase {
    /// A release acts on the pressed control unless the pointer left it.
    Pressed { activation_cancelled: bool },
    /// The Area holds the focus, and the drag waits for a frame that paints its row so.
    Focused {
        source: TabDragSource,
        position: (u16, u16),
    },
}

impl AreaTabPress {
    /// What the press holds on the row `map` paints for the focused Area.
    fn drag_target(&self, map: &FrameHitMap) -> Option<HitTarget> {
        match &self.pressed.target {
            InteractionTarget::FloatingArea(FloatingAreaControl::SelectTab { tab, .. }) => {
                Some(HitTarget::Tab(tab.clone()))
            }
            InteractionTarget::FloatingArea(FloatingAreaControl::ToggleGroup { group, .. }) => {
                tab_regions(map)
                    .into_iter()
                    .map(|(_, target)| target)
                    .find(|target| {
                        matches!(target, HitTarget::TabGroup { group: painted, .. } if painted == group)
                    })
            }
            _ => None,
        }
    }

    /// The drag from the focused row `map` paints, already where the pointer went.
    fn drag(self, map: &FrameHitMap) -> Option<TabDrag> {
        let target = self.drag_target(map)?;
        let Phase::Focused { source, position } = self.phase else {
            return None;
        };
        let press = MouseEvent {
            action: MouseAction::Press,
            button: MouseButton::Left,
            mods: Modifiers::NONE,
            column: self.origin.0,
            row: self.origin.1,
        };
        let mut drag = TabDrag::begin(source, map, target, press)?;
        drag.drag_to(Some(map), position.0, position.1);
        Some(drag)
    }
}

impl PointerState {
    /// Holds a plain press on a Tab, or a group's name, on the row of an Area this window draws
    /// without the focus.
    pub(in crate::tui_pointer) fn begin_area_tab(&mut self, event: MouseEvent) -> bool {
        if !self.can_admit_interaction() || !plain_primary_press(event) {
            return false;
        }
        let Some(pressed) = self
            .map
            .as_ref()
            .and_then(|map| map.interaction_at(event.column, event.row))
        else {
            return false;
        };
        let area = match &pressed.target {
            InteractionTarget::FloatingArea(
                FloatingAreaControl::SelectTab { area, .. }
                | FloatingAreaControl::ToggleGroup { area, .. },
            ) if pressed.enabled() => area.clone(),
            _ => return false,
        };
        self.click = None;
        self.wheel.clear();
        self.gesture = Gesture::AreaTab(AreaTabPress {
            area,
            pressed,
            origin: (event.column, event.row),
            phase: Phase::Pressed {
                activation_cancelled: false,
            },
        });
        true
    }

    /// One report while a press on another Area's Tab row is held. Past the Tab drag's threshold
    /// the Area takes the focus, and the press waits for the frame that paints it so; a focus that
    /// waits for its selection ends the press there.
    pub(in crate::tui_pointer) fn area_tab_event(
        &mut self,
        port: &mut (impl TerminalInputPort + ?Sized),
        event: MouseEvent,
    ) -> PointerOutcome {
        let Gesture::AreaTab(mut press) =
            std::mem::replace(&mut self.gesture, Gesture::TabCancelled)
        else {
            return PointerOutcome::Handled;
        };
        let over = contains(press.pressed.paint_rect, event.column, event.row);
        if event.action == MouseAction::Release
            && matches!(event.button, MouseButton::Left | MouseButton::None)
        {
            self.gesture = Gesture::Idle;
            return match press.phase {
                Phase::Pressed {
                    activation_cancelled: false,
                } if over && event.mods == Modifiers::NONE => PointerOutcome::Interaction {
                    target: press.pressed.target,
                    contract: PrimaryContract::ActivateOnRelease,
                },
                _ => PointerOutcome::TabGestureEnded,
            };
        }
        // As for a Tab drag, a modified report or another press ends the press, and its release
        // does nothing.
        if event.mods != Modifiers::NONE || event.action == MouseAction::Press {
            return PointerOutcome::TabGestureEnded;
        }
        if event.action == MouseAction::Motion && event.button == MouseButton::Left {
            let crossed = press.origin.0.abs_diff(event.column) >= 2 || press.origin.1 != event.row;
            match &mut press.phase {
                Phase::Focused { position, .. } => *position = (event.column, event.row),
                Phase::Pressed {
                    activation_cancelled,
                } if !crossed => *activation_cancelled |= !over,
                Phase::Pressed { .. } => {
                    let Some(source) = focus_area(port, &press.area)
                        .then(|| port.tab_drag_source())
                        .flatten()
                    else {
                        return PointerOutcome::TabGestureEnded;
                    };
                    press.phase = Phase::Focused {
                        source,
                        position: (event.column, event.row),
                    };
                    self.gesture = Gesture::AreaTab(press);
                    return PointerOutcome::RegionsChanged;
                }
            }
        }
        self.gesture = Gesture::AreaTab(press);
        PointerOutcome::Handled
    }

    /// Keeps a press on another Area's Tab row while `map` paints what it pressed, and starts the
    /// drag it began once `map` paints that Area with the focus.
    pub(in crate::tui_pointer) fn publish_area_tab(&mut self, map: &FrameHitMap) {
        let Gesture::AreaTab(press) = &self.gesture else {
            return;
        };
        if let Phase::Pressed { .. } = press.phase {
            let (column, row) = press.origin;
            if !map
                .interaction_at(column, row)
                .is_some_and(|painted| painted.same_interaction(&press.pressed))
            {
                self.gesture = Gesture::TabCancelled;
            }
            return;
        }
        let Gesture::AreaTab(press) = std::mem::replace(&mut self.gesture, Gesture::TabCancelled)
        else {
            return;
        };
        if let Some(drag) = press.drag(map) {
            self.gesture = Gesture::Tab(drag);
            self.tab_drag_redraw = true;
        }
    }
}
