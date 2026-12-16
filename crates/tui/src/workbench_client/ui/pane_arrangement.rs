//! The Client view's side of the layout port: pane geometry reads the sidebar, the active Tab's
//! Panels, zoom, and focus through it.

use std::io;

use orchbee_client_server_protocol::Geometry;
use orchbee_workbench_protocol::{
    ClientSplitRatio, WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchSplitId,
};

use super::{ClientTabView, WorkbenchClientView};
use crate::{
    client_view::{ClientView, SidebarSurface},
    host_graphics::WindowDimensions,
    tui_layout::{
        self, CompanionPlace, PaneArrangement, PaneFrame, ShellAreas, TabPanes, ViewportTier,
    },
    workbench_client::{ClientPanel, ClientPanelTree},
    workbench_state::{CompanionArea, CompanionLeaves},
};
use ratatui::layout::Rect;

impl WorkbenchClientView<'_> {
    /// The cells of the box this window shows the floating Area it shows in, over the layout of
    /// `areas`: at Full, while it shows that Area as a box.
    pub(crate) fn shown_box_area(&self, areas: &ShellAreas) -> Option<Rect> {
        if areas.tier != ViewportTier::Full {
            return None;
        }
        let shown = self.state.as_ref()?.shown_box()?;
        // A drag that moves or sizes the box shows it where the drag has it.
        let dragged = self
            .resize
            .and_then(|resize| resize.floating_box(&shown.terminal_context_id));
        Some(
            dragged
                .unwrap_or_else(|| tui_layout::floating_box(areas.panel, shown.frame, shown.slot)),
        )
    }

    /// How a box frames the active Tab's Panels: as the layout frames them at Full.
    pub(crate) fn box_pane_frame(&self) -> PaneFrame {
        PaneFrame::of(
            true,
            self.active_tab().map_or(0, |tab| tab.drawn_panel_count()),
            self.zoom_active(),
        )
    }

    /// The shell areas the active Tab's strip and Panels take: those of `areas`, or those inside
    /// the box this window shows the floating Area it shows in.
    pub(crate) fn located(&self, areas: ShellAreas) -> ShellAreas {
        match self.shown_box_area(&areas) {
            Some(area) => tui_layout::box_areas(&areas, area, self.box_pane_frame()),
            None => areas,
        }
    }

    /// Every visible leaf's `(panel_id, panel_index, geometry)` under this Client, projected by
    /// the shared pane layout: the membership observation that gives each pane its own viewer.
    pub fn pane_geometries(
        &self,
        dimensions: WindowDimensions,
        view: &ClientView,
    ) -> io::Result<Vec<(WorkbenchPanelId, usize, Geometry)>> {
        tui_layout::pane_geometries(dimensions, view, self)
    }

    /// Every visible Area of Tabs this window draws without the focus, with each leaf of the Tab
    /// it shows: the observation that keeps those panes live.
    pub fn companion_geometries(
        &self,
        dimensions: WindowDimensions,
        view: &ClientView,
    ) -> Vec<CompanionLeaves> {
        tui_layout::companion_geometries(dimensions, view, self)
    }

    /// Whether the current Workspace's floating windows and picture-in-picture show at `tier`:
    /// at Full alone, while the Session runs and no new Workspace's setup replaces the content.
    pub(crate) fn floats_shown(&self, tier: ViewportTier, sessions_stopped: bool) -> bool {
        tier == ViewportTier::Full
            && !sessions_stopped
            && self.state.is_some()
            && self
                .workspace_creation_preview()
                .is_none_or(|preview| !preview.replaces_content())
    }

    /// The visible Areas of Tabs this window draws in `areas` without the focus, in the order
    /// they paint: the layout beneath the box of the floating window it focuses, then the boxes
    /// of the other floating windows, the bottom of the stack first. None shows while it shows
    /// a floating window expanded over the layout.
    pub(crate) fn companion_places(
        &self,
        areas: &ShellAreas,
        sessions_stopped: bool,
    ) -> Vec<(CompanionArea, CompanionPlace)> {
        let Some(state) = self
            .state
            .as_ref()
            .filter(|_| self.floats_shown(areas.tier, sessions_stopped))
        else {
            return Vec::new();
        };
        let live_box = self.shown_box_area(areas);
        if live_box.is_none() && state.shows_floating_area() {
            return Vec::new();
        }
        let mut places = Vec::new();
        if live_box.is_some()
            && let Some(docked) = state.companion_area(state.docked_location())
        {
            places.push((
                docked,
                CompanionPlace::Layout {
                    strip: areas.tabs,
                    panel: areas.panel,
                },
            ));
        }
        let shown = state.shown_area_id();
        for floating in state.floating_boxes() {
            if Some(&floating.terminal_context_id) == shown {
                continue;
            }
            if let Some(area) = state
                .area_location(&floating.terminal_context_id)
                .and_then(|location| state.companion_area(&location))
            {
                let area_box = tui_layout::floating_box(areas.panel, floating.frame, floating.slot);
                places.push((area, CompanionPlace::Box(area_box)));
            }
        }
        places
    }
}

impl<'a> PaneArrangement for WorkbenchClientView<'a> {
    type Tab = ClientTabView<'a>;

    fn sidebar_surface(&self, surface: SidebarSurface) -> SidebarSurface {
        Self::sidebar_surface(self, surface)
    }

    fn active_tab(&self) -> Option<ClientTabView<'a>> {
        self.tab(self.active_position()?.checked_sub(1)?)
    }

    fn located(&self, areas: ShellAreas) -> ShellAreas {
        Self::located(self, areas)
    }

    fn zoom_active(&self) -> bool {
        Self::zoom_active(self)
    }

    fn focus_panel_id(&self) -> Option<&WorkbenchPanelId> {
        Self::focus_panel_id(self)
    }

    fn child_drawer(&self, panel: &WorkbenchPanelId) -> Option<crate::child_drawer::DrawerStart> {
        Self::shows_child(self, panel).then(|| self.child_drawer_start(panel))
    }

    fn companion_areas(
        &self,
        areas: &ShellAreas,
        sessions_stopped: bool,
    ) -> Vec<(CompanionArea, CompanionPlace)> {
        Self::companion_places(self, areas, sessions_stopped)
    }
}

impl TabPanes for ClientTabView<'_> {
    fn drawn_panel_count(&self) -> usize {
        Self::drawn_panel_count(self)
    }

    fn panel_tree(&self) -> &ClientPanelTree {
        Self::panel_tree(self)
    }

    fn active_panel(&self) -> Option<usize> {
        Self::active_panel(self)
    }

    fn split_ratio(
        &self,
        split: &WorkbenchSplitId,
        first: &WorkbenchPanelSlotId,
        second: &WorkbenchPanelSlotId,
    ) -> ClientSplitRatio {
        Self::split_ratio(self, split, first, second)
    }

    fn panel_id(&self, index: usize) -> Option<&WorkbenchPanelId> {
        self.panel(index).map(ClientPanel::panel_id)
    }

    fn content_count(&self, index: usize) -> usize {
        self.panel(index).map_or(0, |panel| panel.contents().len())
    }
}
