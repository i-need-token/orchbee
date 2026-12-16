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
}

impl TerminalInputPort for Port {
    fn surface_action(
        &mut self,
        action: crate::terminal_input::SurfaceAction<'_>,
    ) -> Option<crate::client_view::ClientActionDisposition> {
        if matches!(
            action,
            crate::terminal_input::SurfaceAction::FloatingArea(FloatingAreaControl::Resize(_))
        ) {
            self.resizes += 1;
        }
        None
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

/// The Area menu a secondary press on a box's title opens is the menu of the Area this window
/// focuses, so only the title of the box that holds the focus opens it.
#[test]
fn only_the_title_of_the_focused_box_opens_the_area_menu() {
    for unfocused in [false, true] {
        let mut hits = HitMapBuilder::new();
        hits.record_action_menu_source(Some(crate::action_menu::DrawnMenuSource {
            session: orchbee_workbench_protocol::SessionId::parse(&format!("{:032x}", 1)).unwrap(),
            revision: orchbee_workbench_protocol::WorkbenchRevision::new(1),
        }));
        hits.record_floating_box_grip(drawn_box(unfocused), BoxGrip::Title);
        let mut dispatcher = InputDispatcher::default();
        let mut view = ClientView::new(120);
        let mut port = Port::default();
        dispatcher.set_pointer_capture(&mut view, &mut port, true);
        dispatcher.publish_hit_map(hits.finish());
        dispatch_all(
            &mut dispatcher,
            &mut view,
            &mut port,
            b"\x1b[<2;31;6M\x1b[<2;31;6m",
        );
        assert_eq!(
            port.menus.iter().any(|target| matches!(
                target,
                crate::action_menu::MenuTarget::Drawn { target, .. }
                    if matches!(**target, crate::action_menu::MenuTarget::AreaMenu(None))
            )),
            !unfocused,
            "unfocused: {unfocused}"
        );
        assert!(port.bytes.is_empty());
    }
}
