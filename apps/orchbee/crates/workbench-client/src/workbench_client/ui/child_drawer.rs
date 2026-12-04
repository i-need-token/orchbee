//! Where this Client's child terminal drawers start. The Panel-divider keys' Up and Down move the
//! focused Panel's drawer's top edge one step, a released drag on a drawer's top edge leaves it
//! where it settled, and every drawer then starts there until the Client exits.

use super::WorkbenchClientUi;
use crate::{
    child_drawer::DrawerStart,
    client_view::{PanelDirection, SidebarSurface},
};
use ratatui::layout::Rect;

impl WorkbenchClientUi {
    /// Moves the focused Panel's drawer's top edge one step `direction` while that Panel shows a
    /// child terminal and the key is Up or Down, as the Panel's own `viewport` beside the sidebar
    /// draws it; at the drawer's limit the edge stays. `false` leaves the key to the Panel's
    /// dividers.
    pub(in crate::workbench_client) fn move_child_drawer_edge(
        &mut self,
        direction: PanelDirection,
        viewport: Option<(Rect, SidebarSurface)>,
    ) -> bool {
        let up = match direction {
            PanelDirection::Up => true,
            PanelDirection::Down => false,
            PanelDirection::Left | PanelDirection::Right => return false,
        };
        let view = self.view();
        let Some(focus) = view
            .focus_panel_id()
            .filter(|panel| view.shows_child(panel))
        else {
            return false;
        };
        let moved = viewport
            .and_then(|(viewport, sidebar)| {
                crate::tui_layout::focused_pane(viewport, sidebar, &view)
            })
            .filter(|(panel, _)| panel == focus)
            .and_then(|(_, pane)| self.child_drawer_start.stepped(pane.height, up));
        if let Some(start) = moved {
            self.child_drawer_start = start;
        }
        true
    }

    /// Starts every drawer where a released drag left one's top edge.
    pub(super) const fn start_child_drawers(&mut self, start: DrawerStart) {
        self.child_drawer_start = start;
    }
}
