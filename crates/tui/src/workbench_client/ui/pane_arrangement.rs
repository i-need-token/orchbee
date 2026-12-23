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
    workbench_projection::DockedNode,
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

    /// The shell areas the active Tab's strip and Panels take: those inside the box this window
    /// shows the floating Area it shows in, those of the Area of Tabs it focuses in its place in
    /// the layout, or else those of `areas`, as for one Area alone or a floating Area expanded over
    /// the layout.
    pub(crate) fn located(&self, areas: ShellAreas) -> ShellAreas {
        if let Some(area) = self.shown_box_area(&areas) {
            return tui_layout::box_areas(&areas, area, self.box_pane_frame());
        }
        match self
            .docked_layout(&areas)
            .zip(self.state.as_ref().and_then(|state| state.shown_area_id()))
            .and_then(|(layout, focused)| layout.place(focused))
        {
            Some(place) => tui_layout::docked_shell_areas(&areas, place),
            None => areas,
        }
    }

    /// How the current Workspace's layout divides among its Areas of Tabs in `areas`, while it
    /// splits more than one and their Tab rows have room, at Full and Compact. A smaller window
    /// shows one Area at a time.
    pub(crate) fn docked_layout(&self, areas: &ShellAreas) -> Option<tui_layout::DockedLayout> {
        self.layout_in(areas, true)
    }

    /// [`Self::docked_layout`] as it stands once the Area this window maximized restores it: the
    /// Areas a move of the focus from the maximized one reaches.
    pub(crate) fn restored_layout(&self, areas: &ShellAreas) -> Option<tui_layout::DockedLayout> {
        self.layout_in(areas, false)
    }

    fn layout_in(&self, areas: &ShellAreas, maximized: bool) -> Option<tui_layout::DockedLayout> {
        let region = self.layout_region(areas)?;
        let state = self.state.as_ref()?;
        let tree = state.docked_tree()?;
        let held = tree.areas();
        if held.len() < 2 {
            return None;
        }
        // An Area this window maximized covers the others.
        if let Some(maximized) = state
            .maximized_area()
            .filter(|area| maximized && held.contains(area))
        {
            return Some(tui_layout::DockedLayout {
                places: vec![(maximized.clone(), region)],
                ..tui_layout::DockedLayout::default()
            });
        }
        Some(tui_layout::dock_areas(&tree, region))
    }

    /// The cells the current Workspace's layout takes in `areas`, its Tab row included, while each
    /// of its Areas of Tabs may stand in its own place there: at Full and Compact, where their Tab
    /// rows have room.
    fn layout_region(&self, areas: &ShellAreas) -> Option<Rect> {
        // The Tab row may give its first columns to the hidden sidebar's controls: the layout
        // takes the Panel's columns, and the Tab rows on its first row start after them.
        if !matches!(areas.tier, ViewportTier::Full | ViewportTier::Compact)
            || self
                .workspace_creation_preview()
                .is_some_and(|preview| preview.replaces_content())
            || areas.tabs.height != 1
            || areas.tabs.x < areas.panel.x
            || areas.tabs.right() != areas.panel.right()
            || areas.tabs.bottom() != areas.panel.y
        {
            return None;
        }
        Some(Rect::new(
            areas.panel.x,
            areas.tabs.y,
            areas.panel.width,
            areas.tabs.height + areas.panel.height,
        ))
    }

    /// The cells of each Area of Tabs of the current Workspace's layout in `areas`, its Tab row
    /// included, where a dragged Tab or Panel may land: one Area alone takes the whole layout.
    pub(crate) fn docked_frames(
        &self,
        areas: &ShellAreas,
    ) -> Vec<(orchbee_workbench_protocol::WorkbenchTerminalContextId, Rect)> {
        if let Some(layout) = self.docked_layout(areas) {
            return layout.places;
        }
        let alone = self
            .state
            .as_ref()
            .and_then(|state| state.docked_tree())
            .and_then(|tree| match tree {
                DockedNode::Area(area) => Some(area),
                DockedNode::Split { .. } => None,
            });
        alone.zip(self.layout_region(areas)).into_iter().collect()
    }

    /// The Areas of Tabs of the current Workspace's layout that stand in their place in `areas`,
    /// with their Tab row and Panel: its one Area alone takes the whole layout, and so does the
    /// focused one of several in a smaller window.
    pub(crate) fn docked_places(
        &self,
        areas: &ShellAreas,
    ) -> Vec<(
        orchbee_workbench_protocol::WorkbenchTerminalContextId,
        Rect,
        Rect,
    )> {
        if let Some(layout) = self.docked_layout(areas) {
            return layout
                .places
                .into_iter()
                .map(|(area, place)| {
                    let (strip, panel) = tui_layout::area_rows(place);
                    (area, tui_layout::inset_strip(strip, areas.tabs), panel)
                })
                .collect();
        }
        self.state
            .as_ref()
            .and_then(|state| {
                if state.shows_floating_area() {
                    state.docked_location().terminal_context_id()
                } else {
                    state.shown_area_id()
                }
            })
            .map(|shown| vec![(shown.clone(), areas.tabs, areas.panel)])
            .unwrap_or_default()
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
        tier == ViewportTier::Full && self.content_shown(sessions_stopped)
    }

    /// Whether the window shows the current Workspace's Areas at all, rather than a stopped Session
    /// or a new Workspace's setup in their place.
    fn content_shown(&self, sessions_stopped: bool) -> bool {
        !sessions_stopped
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
            .filter(|_| self.content_shown(sessions_stopped))
        else {
            return Vec::new();
        };
        let live_box = self.shown_box_area(areas);
        if live_box.is_none() && state.shows_floating_area() {
            return Vec::new();
        }
        let focused = state.shown_area_id();
        let mut places = Vec::new();
        for (area, strip, panel) in self.docked_places(areas) {
            if live_box.is_none() && Some(&area) == focused {
                continue;
            }
            if let Some(companion) = state
                .area_location(&area)
                .and_then(|location| state.companion_area(&location))
            {
                places.push((companion, CompanionPlace::Layout { strip, panel }));
            }
        }
        if !self.floats_shown(areas.tier, sessions_stopped) {
            return places;
        }
        for floating in state.floating_boxes() {
            if Some(&floating.terminal_context_id) == focused {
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
}
