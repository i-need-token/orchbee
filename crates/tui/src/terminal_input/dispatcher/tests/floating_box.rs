//! Native decoder timelines for a floating window box's title clicks.
use super::*;
use crate::tui_hit_map::{FloatingAreaControl, HitMapBuilder};
use crate::tui_layout::{BoxGrip, DrawnFloatingBox};
use orchbee_workbench_protocol::WorkbenchTerminalContextId;
use ratatui::layout::Rect;

#[derive(Default)]
struct Port {
    bytes: Vec<u8>,
    resizes: usize,
    menus: Vec<crate::action_menu::MenuTarget>,
    /// The Area this window focuses, which a restore moves unless the focus waits.
    focused: Option<WorkbenchTerminalContextId>,
    focus_waits: bool,
    restores: Vec<WorkbenchTerminalContextId>,
}

impl TerminalInputPort for Port {
    fn surface_action(
        &mut self,
        action: crate::terminal_input::SurfaceAction<'_>,
    ) -> Option<crate::client_view::ClientActionDisposition> {
        match action {
            crate::terminal_input::SurfaceAction::FloatingArea(FloatingAreaControl::Resize(_)) => {
                self.resizes += 1;
            }
            crate::terminal_input::SurfaceAction::FloatingArea(FloatingAreaControl::Restore(
                area,
            )) => {
                self.restores.push(area.clone());
                if !self.focus_waits {
                    self.focused = Some(area.clone());
                }
            }
            _ => {}
        }
        None
    }

    fn focuses_area(&self, area: &WorkbenchTerminalContextId) -> bool {
        self.focused.as_ref() == Some(area)
    }

    fn forward(&mut self, bytes: &[u8]) -> Result<(), TerminalInputUnavailable> {
        self.bytes.extend_from_slice(bytes);
        Ok(())
    }

    fn open_action_menu(
        &mut self,
        target: crate::action_menu::MenuTarget,
        _anchor: Option<crate::action_menu::MenuAnchor>,
        _pointer_released: bool,
    ) -> bool {
        self.menus.push(target);
        true
    }
}

/// A box over a 120 by 40 window, as the window with the focus there or another draws it.
fn drawn_box(unfocused: bool) -> DrawnFloatingBox {
    let drawn = DrawnFloatingBox::new(
        Rect::new(0, 0, 120, 40),
        WorkbenchTerminalContextId::parse(&format!("{:032x}", 1)).unwrap(),
        Rect::new(0, 1, 120, 38),
        Rect::new(20, 5, 60, 20),
        false,
    );
    if unfocused { drawn.unfocused() } else { drawn }
}

/// A console can deliver both clicks of a double-click in one read. The first click on a box's
/// title cells leaves the box where it was and decides nothing, so it must not fence the second.
#[test]
fn title_double_click_in_one_packet_toggles_the_box_once() {
    let mut hits = HitMapBuilder::new();
    hits.record_floating_box_grip(drawn_box(false), BoxGrip::Title);
    let mut dispatcher = InputDispatcher::default();
    let mut view = ClientView::new(120);
    let mut port = Port::default();
    dispatcher.set_pointer_capture(&mut view, &mut port, true);
    dispatcher.publish_hit_map(hits.finish());
    dispatch_all(
        &mut dispatcher,
        &mut view,
        &mut port,
        b"\x1b[<0;31;6M\x1b[<0;31;6m\x1b[<0;31;6M\x1b[<0;31;6m",
    );
    assert_eq!(port.resizes, 1);
    assert!(port.bytes.is_empty());
}

/// A secondary press on a box's title, on the blank cells of the Tab row of a docked Area this
/// window draws without the focus, or on a Tab of such an Area, opens that Area's or that Tab's
/// menu once the press has given the Area the focus; a focus that waits for its selection leaves
/// the press at that.
#[test]
fn a_secondary_press_opens_another_areas_menu_once_it_holds_the_focus() {
    use crate::action_menu::MenuTarget;
    let tab = orchbee_workbench_protocol::WorkbenchTabId::parse(&format!("{:032x}", 3)).unwrap();
    // The box's title row, or the docked Area's Tab row, at column 31 holds a Tab at column 23.
    for (column, unfocused, focus_waits, docked) in [
        (31, false, false, false),
        (31, true, false, false),
        (31, true, true, false),
        (23, true, false, false),
        (23, true, true, false),
        (31, true, false, true),
        (31, true, true, true),
        (23, true, false, true),
    ] {
        let drawn = drawn_box(unfocused);
        let area = drawn.terminal_context_id.clone();
        let mut hits = HitMapBuilder::new();
        hits.record_action_menu_source(Some(crate::action_menu::DrawnMenuSource {
            session: orchbee_workbench_protocol::SessionId::parse(&format!("{:032x}", 1)).unwrap(),
            revision: orchbee_workbench_protocol::WorkbenchRevision::new(1),
        }));
        let cells = Rect::new(21, 5, 8, 1);
        hits.record_interaction(
            crate::tui_hit_map::HitLayer::Foreground,
            cells,
            cells,
            crate::tui_hit_map::InteractionTarget::FloatingArea(FloatingAreaControl::SelectTab {
                area: area.clone(),
                tab: tab.clone(),
            }),
            crate::tui_hit_map::InteractionSpec::enabled(
                crate::tui_hit_map::PrimaryContract::ActivateOnRelease,
            ),
        );
        if docked {
            let row = Rect::new(20, 5, 60, 1);
            hits.record_interaction(
                crate::tui_hit_map::HitLayer::Foreground,
                row,
                row,
                crate::tui_hit_map::InteractionTarget::FloatingArea(FloatingAreaControl::Row(
                    area.clone(),
                )),
                crate::tui_hit_map::InteractionSpec::enabled(
                    crate::tui_hit_map::PrimaryContract::ActivateOnRelease,
                ),
            );
        } else {
            hits.record_floating_box_grip(drawn, BoxGrip::Title);
        }
        let mut dispatcher = InputDispatcher::default();
        let mut view = ClientView::new(120);
        let mut port = Port {
            focused: (!unfocused).then(|| area.clone()),
            focus_waits,
            ..Port::default()
        };
        dispatcher.set_pointer_capture(&mut view, &mut port, true);
        dispatcher.publish_hit_map(hits.finish());
        dispatch_all(
            &mut dispatcher,
            &mut view,
            &mut port,
            format!("\x1b[<2;{column};6M\x1b[<2;{column};6m").as_bytes(),
        );
        let opened = port.menus.iter().find_map(|target| match target {
            MenuTarget::Drawn { target, .. } => Some(target.as_ref()),
            _ => None,
        });
        let expected = (!focus_waits).then(|| {
            if column == 31 {
                MenuTarget::AreaMenu(None)
            } else {
                MenuTarget::Tab(tab.clone())
            }
        });
        let case = format!(
            "column {column}, unfocused {unfocused}, focus waits {focus_waits}, docked {docked}"
        );
        assert_eq!(opened, expected.as_ref(), "{case}");
        assert_eq!(port.restores.len(), usize::from(unfocused), "{case}");
        assert!(port.bytes.is_empty(), "{case}");
    }
}
