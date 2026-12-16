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
}

/// A console can deliver both clicks of a double-click in one read. The first click on a box's
/// title cells leaves the box where it was and decides nothing, so it must not fence the second.
#[test]
fn title_double_click_in_one_packet_toggles_the_box_once() {
    let target = DrawnFloatingBox::new(
        Rect::new(0, 0, 120, 40),
        WorkbenchTerminalContextId::parse(&format!("{:032x}", 1)).unwrap(),
        Rect::new(0, 1, 120, 38),
        Rect::new(20, 5, 60, 20),
        false,
    );
    let mut hits = HitMapBuilder::new();
    hits.record_floating_box_grip(target, BoxGrip::Title);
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
