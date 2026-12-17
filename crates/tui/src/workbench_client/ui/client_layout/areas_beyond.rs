//! The Areas of Tabs a layout read names beyond its source's Area: on each side, the one this
//! window's keys move the focus into past that edge, with the Panel the focus lands on there.
use super::super::WorkbenchClientUi;
use crate::tui_layout::ShellAreas;
use crate::workbench_projection::{
    ClientContextLocation, ClientContextTabs, project_native_context_tabs,
};
use orchbee_workbench_protocol::{
    ClientAreaBeyond, ClientAreasBeyond, ClientPanelDirection, ClientPanelLayout, Snapshot,
};

impl WorkbenchClientUi {
    /// The Areas of Tabs beyond `layout`'s source at `location`, as this window lays out `areas`
    /// over `snapshot`, read through its `navigation`. None while the window shows another
    /// Workspace, whose Areas it does not lay out.
    pub(super) fn areas_beyond(
        &self,
        snapshot: &Snapshot,
        navigation: &ClientContextTabs,
        location: &ClientContextLocation,
        areas: &ShellAreas,
        layout: &ClientPanelLayout,
    ) -> Option<ClientAreasBeyond> {
        let state = self.state.as_ref()?;
        if !state.cache().area_locations().contains(location) {
            return None;
        }
        // Areas a maximized one covers still lie beside it, as the keys find them.
        let docked = self.view().restored_layout(areas);
        let from = docked
            .as_ref()
            .and_then(|docked| docked.place(&layout.terminal_context_id));
        let side = |direction| {
            if layout.at_edge(direction) != Some(true) {
                return None;
            }
            let area =
                super::super::companion_areas::area_beyond(docked.as_ref()?, from?, direction)?;
            let target = navigation
                .location_of(area)
                .filter(|target| state.selectable_location(target))?;
            // The focus lands where this window last left it in that Area.
            let tabs = project_native_context_tabs(snapshot, &target).ok()?;
            let tab_id = state.query_active_tab_id(&tabs).ok()??;
            let tab = tabs
                .tab_index(&tab_id)
                .and_then(|index| tabs.tabs().get(index))?;
            let panel_id = if &target == state.cache().location() {
                state.focus_panel_id().cloned()
            } else {
                state.layout_focus_panel_id(&target, tab)
            }?;
            Some(ClientAreaBeyond {
                terminal_context_id: area.clone(),
                tab_id,
                panel_id,
            })
        };
        Some(ClientAreasBeyond {
            left: side(ClientPanelDirection::Left),
            right: side(ClientPanelDirection::Right),
            up: side(ClientPanelDirection::Up),
            down: side(ClientPanelDirection::Down),
        })
    }
}
