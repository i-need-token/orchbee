//! Pane graphics placed through the real fixed-viewport backend inside one native frame.

use std::sync::Arc;

use crate::shell_step::ResizableBackend;
use crate::tui_backend::FixedViewportBackend;
use orchbee_workbench_client::test_support::terminal_lifecycle::synchronized_update_lease;
use orchbee_workbench_client::test_support::workbench_client as test_support;

#[test]
fn actual_native_shell_places_confirmed_pixels_inside_one_frame_and_clears_under_a_board() {
    test_support::actual_native_shell_places_confirmed_pixels_inside_one_frame_and_clears_under_a_board(
        |wire, dimensions, probe| {
            let mut backend =
                FixedViewportBackend::new(wire, dimensions, Arc::new(synchronized_update_lease()));
            backend.enable_graphics_probe(probe);
            let graphics = backend
                .graphics_surface()
                .expect("an enabled probe owns a graphics surface");
            (backend, graphics)
        },
    );
}
