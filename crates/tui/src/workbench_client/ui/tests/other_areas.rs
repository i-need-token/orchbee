//! Areas of Tabs a Workspace's layout splits that a maximized one covers.
use crate::client_actions::ClientAction;
use crate::client_view::{ClientView, PanelDirection};
use crate::workbench_state::test_support::{context_id, two_docked_areas};

/// A `Ctrl+b` arrow at the edge of a maximized Area heads for the Area the maximize covers on
/// that side, whose focus restores the layout.
#[test]
fn an_arrow_reaches_the_area_a_maximized_one_covers() {
    let (mut ui, _mailbox, _clock, _elapsed) =
        super::ready::ready_ui_with_snapshot(two_docked_areas());
    let shell = ClientView::new(220);
    ui.observe_layout_focus(&crate::tui_layout::project_shell_areas(
        ratatui::layout::Rect::new(0, 0, 220, 36),
        ui.view().sidebar_surface(shell.sidebar_surface()),
    ));
    let state = ui.state.as_mut().unwrap();
    state.inherit_floating_memory(crate::workbench_state::FloatingMemory::default());
    assert!(state.toggle_area_maximize());
    ui.apply_client_action(ClientAction::MovePanelFocus(PanelDirection::Right));
    assert_eq!(
        ui.state
            .as_ref()
            .unwrap()
            .landing_destination()
            .and_then(|location| location.terminal_context_id()),
        Some(&context_id(30))
    );
}
