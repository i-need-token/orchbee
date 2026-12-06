//! Reversible child terminal drawer edge geometry pinned to one painted drawer; no input or
//! terminal effects.
use crate::child_drawer::{Drawer, DrawerStart};
use orchbee_workbench_protocol::WorkbenchPanelId;
use ratatui::layout::Rect;

/// One painted drawer's top edge: the Panel it covers, its pane and where it was painted to start.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnDrawerEdge {
    pub viewport: Rect,
    pub(crate) panel: WorkbenchPanelId,
    pub(crate) pane: Rect,
    pub(crate) start: DrawerStart,
    pub(crate) edge: Rect,
}

impl DrawnDrawerEdge {
    /// The top edge of the drawer `start` places over `panel`'s `pane`; `None` where the pane is
    /// too small to frame one.
    pub(crate) fn new(
        viewport: Rect,
        panel: WorkbenchPanelId,
        pane: Rect,
        start: DrawerStart,
    ) -> Option<Self> {
        let edge = Drawer::within(pane, start)?.edge();
        Some(Self {
            viewport,
            panel,
            pane,
            start,
            edge,
        })
    }

    /// The same drawer's top edge where `start` places it.
    pub(crate) fn with_start(&self, start: DrawerStart) -> Self {
        Self {
            start,
            edge: Drawer::within(self.pane, start).map_or(self.edge, |drawer| drawer.edge()),
            ..self.clone()
        }
    }
}

/// Local preview; the painted source stays immutable until the pointer owner drops it.
#[derive(Clone, Debug)]
pub struct DrawerEdgeDrag {
    pub(crate) target: DrawnDrawerEdge,
    /// Last successfully painted geometry of this same local draft, never a new origin.
    pub(crate) painted: DrawnDrawerEdge,
    pressed_row: u16,
    pub(crate) start: DrawerStart,
}

impl DrawerEdgeDrag {
    /// Begins only on the exact painted edge.
    pub(crate) fn begin(target: DrawnDrawerEdge, column: u16, row: u16) -> Option<Self> {
        target.edge.contains((column, row).into()).then(|| Self {
            painted: target.clone(),
            pressed_row: row,
            start: target.start,
            target,
        })
    }

    /// Replaces the projection from absolute displacement, never incremental motion.
    pub(crate) fn update(&mut self, row: u16) {
        let height = self.target.pane.height;
        let delta = i32::from(row) - i32::from(self.pressed_row);
        self.start = if delta == 0 {
            self.target.start
        } else {
            let gap = i32::from(self.target.start.gap(height)) + delta;
            DrawerStart::at(height, u16::try_from(gap.max(0)).unwrap_or(u16::MAX))
        };
    }

    /// Whether the edge would settle anywhere else than where it was pressed: a press that stays
    /// in place changes nothing.
    pub(crate) fn moved(&self) -> bool {
        let height = self.target.pane.height;
        self.start.gap(height) != self.target.start.gap(height)
    }

    pub(crate) fn projected_target(&self) -> DrawnDrawerEdge {
        self.target.with_start(self.start)
    }
}
