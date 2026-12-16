//! Where a visible Area of Tabs this window does not focus draws its shown Tab: the strip row and
//! the leaves of the Tab's Panel tree, framed as the focused Area frames them at Full. The renderer
//! paints these rects and pane geometry sizes each of the Area's viewers to them, so a drawn pane
//! and a resized one never diverge, and the Area keeps its sizes when the focus moves to it.

use orchbee_client_server_protocol::Geometry;
use orchbee_workbench_protocol::{
    ClientSplitRatio, WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchSplitId,
};
use ratatui::layout::Rect;

use super::floating_box::box_frame_inner;
use super::pane_geometry::{cell_pixels, to_area};
use super::{
    CompanionPlace, LeafArea, PaneArrangement, PaneFrame, PanelTreeProjection, TabPanes,
    ViewportTier, content_row, native_terminal_area, project_panel_tree, project_shell_areas,
    shown_terminal_area, split_content_row,
};
use crate::client_view::ClientView;
use crate::host_graphics::WindowDimensions;
use crate::workbench_client::ClientPanelTree;
use crate::workbench_state::{CompanionArea, CompanionLeaves};

/// The rects one Area of Tabs draws its shown Tab in.
pub(crate) struct CompanionLayout<'a> {
    pub(crate) strip: Rect,
    /// The Panel area, inside the frame a box draws around a bare pane.
    pub(crate) panel: Rect,
    /// The rows of a box below its strip, which a bare pane's frame takes.
    pub(crate) body: Option<Rect>,
    pub(crate) frame: PaneFrame,
    /// Every leaf the Tab draws, with the dividers between them.
    pub(crate) projection: PanelTreeProjection<'a>,
}

/// Lays out the Tab `tab` at `place`, as the focused Area lays out its active Tab at Full.
pub(crate) fn companion_layout(place: CompanionPlace, tab: &impl TabPanes) -> CompanionLayout<'_> {
    let frame = PaneFrame::of(true, tab.drawn_panel_count(), false);
    let (strip, panel, body) = match place {
        CompanionPlace::Layout { strip, panel } => (strip, panel, None),
        CompanionPlace::Box(area) => {
            let body = Rect::new(
                area.x,
                area.y.saturating_add(1),
                area.width,
                area.height.saturating_sub(1),
            );
            let panel = if frame == PaneFrame::Bare {
                box_frame_inner(body)
            } else {
                body
            };
            (
                Rect::new(area.x, area.y, area.width, area.height.min(1)),
                panel,
                Some(body),
            )
        }
    };
    let projection = if frame == PaneFrame::Bare {
        let index = tab.active_panel().unwrap_or(0);
        let pane = if content_row(ViewportTier::Full, tab.content_count(index)) {
            split_content_row(panel).1
        } else {
            panel
        };
        PanelTreeProjection {
            leaves: vec![LeafArea {
                panel_index: index,
                leaf: pane,
                content: native_terminal_area(pane, PaneFrame::Bare),
            }],
            ..Default::default()
        }
    } else {
        project_panel_tree(
            native_terminal_area(panel, frame),
            tab.panel_tree(),
            tab.active_panel(),
            &|split, first, second| tab.split_ratio(split, first, second),
        )
    };
    CompanionLayout {
        strip,
        panel,
        body,
        frame,
        projection,
    }
}

impl CompanionLayout<'_> {
    /// Each leaf's cells its terminal takes: the geometry its viewer is sized to.
    pub(crate) fn terminal_rects(&self) -> impl Iterator<Item = (usize, Rect)> + '_ {
        self.projection
            .leaves
            .iter()
            .map(|leaf| (leaf.panel_index, shown_terminal_area(leaf.leaf, None)))
    }
}

/// Each visible Area of Tabs the Client draws without the focus, with every leaf of its shown
/// Tab: the observation that gives each of those panes its own viewer. A leaf too small for a
/// terminal is left out.
pub(crate) fn companion_geometries(
    dimensions: WindowDimensions,
    view: &ClientView,
    arrangement: &impl PaneArrangement,
) -> Vec<CompanionLeaves> {
    let areas = project_shell_areas(
        to_area(dimensions),
        arrangement.sidebar_surface(view.sidebar_surface()),
    );
    let (cell_width, cell_height) = cell_pixels(dimensions);
    arrangement
        .companion_areas(&areas, view.sessions.stopped())
        .into_iter()
        .map(|(area, place)| {
            let tab = area.tab();
            let leaves = companion_layout(place, &area)
                .terminal_rects()
                .filter_map(|(index, rect)| {
                    let panel = tab.panel(index)?;
                    let geometry =
                        Geometry::new(rect.width, rect.height, cell_width, cell_height).ok()?;
                    Some((panel.panel_id().clone(), index, geometry))
                })
                .collect();
            CompanionLeaves {
                location: area.location.clone(),
                tab: tab.tab_id().clone(),
                leaves,
            }
        })
        .collect()
}

impl TabPanes for CompanionArea {
    fn drawn_panel_count(&self) -> usize {
        self.tab().panel_tree().leaf_count()
    }

    fn panel_tree(&self) -> &ClientPanelTree {
        self.tab().panel_tree()
    }

    fn active_panel(&self) -> Option<usize> {
        self.active_panel
    }

    fn split_ratio(
        &self,
        split: &WorkbenchSplitId,
        first: &WorkbenchPanelSlotId,
        second: &WorkbenchPanelSlotId,
    ) -> ClientSplitRatio {
        self.tab()
            .panel_tree()
            .split_ratio(split, first, second)
            .unwrap_or_default()
    }

    fn panel_id(&self, index: usize) -> Option<&WorkbenchPanelId> {
        Some(self.tab().panel(index)?.panel_id())
    }

    fn content_count(&self, index: usize) -> usize {
        self.tab()
            .panel(index)
            .map_or(0, |panel| panel.contents().len())
    }
}
