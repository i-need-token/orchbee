//! A control that names an Area of Tabs this window draws beside the one it focuses.
use super::super::test_support::{command, completion, controller};
use crate::workbench_client::client_control::Delivery;
use crate::workbench_state::test_support::{context_id, two_docked_areas};
use orchbee_workbench_protocol::{ClientViewCompletionOutcome, ClientViewIntent};

/// The Area a control names takes the keys and shows its Panel, and the control reports that
/// it applied, though the focus moved without a selection to wait for.
#[test]
fn a_panel_in_another_drawn_area_takes_the_focus_and_applies() {
    let (mut ui, _mailbox, clock, _elapsed) =
        crate::workbench_client::ui::tests::ready::ready_ui_with_snapshot(two_docked_areas());
    let shell = crate::client_view::ClientView::new(220);
    ui.observe_layout_focus(&crate::tui_layout::project_shell_areas(
        ratatui::layout::Rect::new(0, 0, 220, 36),
        ui.view().sidebar_surface(shell.sidebar_surface()),
    ));
    let drawn = ui.view().companion_geometries(
        crate::host_graphics::WindowDimensions {
            columns: 220,
            rows: 36,
            pixel_width: 1760,
            pixel_height: 576,
        },
        &shell,
    );
    ui.observe_companion_panes(&drawn);
    let tab = &ui
        .state
        .as_ref()
        .unwrap()
        .cache()
        .area_tabs(&context_id(30))
        .unwrap()[0];
    let (tab_id, panel_id) = (
        tab.tab_id().clone(),
        tab.panel(1).unwrap().panel_id().clone(),
    );
    let mut control = controller(clock);
    control.tick(&mut ui, false);
    let mut command = command(&control, None);
    command.intent = ClientViewIntent::Panel {
        terminal_context_id: context_id(30),
        tab_id,
        panel_id: panel_id.clone(),
    };
    control
        .lane
        .as_ref()
        .unwrap()
        .inject_delivery_for_test(Delivery {
            command,
            workbench_snapshot: Some(two_docked_areas()),
        });
    for _ in 0..8 {
        control.tick(&mut ui, false);
        ui.tick();
        control.after_draw(&mut ui);
    }
    assert_eq!(
        completion(&control).unwrap().1.outcome,
        ClientViewCompletionOutcome::Applied {}
    );
    let state = ui.state.as_ref().unwrap();
    assert_eq!(state.cache().terminal_context_id(), Some(&context_id(30)));
    assert_eq!(state.focus_panel_id(), Some(&panel_id));

    // A window too small for both draws that Area alone, with nothing of the first beneath it.
    let small = crate::host_graphics::WindowDimensions {
        columns: 58,
        rows: 24,
        pixel_width: 464,
        pixel_height: 384,
    };
    assert!(
        ui.view()
            .companion_geometries(small, &crate::client_view::ClientView::new(58))
            .is_empty()
    );
}
