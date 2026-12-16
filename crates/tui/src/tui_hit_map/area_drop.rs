//! Where a Tab dragged off its Tab row may land, as the frame painted it: each Area of Tabs of the
//! layout with its name, beneath the boxes painted after them.

use super::{FrameHitMap, HitMapBuilder};
use orchbee_workbench_protocol::WorkbenchTerminalContextId;
use ratatui::layout::Rect;

/// One Area of Tabs of the layout as the frame painted it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AreaDrop {
    pub(crate) area: WorkbenchTerminalContextId,
    /// Its cells: its Tab row on top and its Panel below.
    pub(crate) frame: Rect,
    /// The label of the Tab it shows, which a drop into it names; empty while it holds none.
    pub(crate) name: String,
}

/// The Areas of Tabs of the layout a Tab drag may land on.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct AreaDrops {
    pub(crate) areas: Vec<AreaDrop>,
    /// The Area this window focuses, unless that is a floating window.
    pub(crate) own: Option<WorkbenchTerminalContextId>,
    /// The stratum the Areas were recorded at: a box painted over them takes the pointer instead.
    pub(crate) stratum: u32,
}

impl HitMapBuilder {
    /// Records the Areas of the layout a Tab drag may land on, beneath the boxes painted after.
    pub(crate) fn record_area_drops(&mut self, drops: AreaDrops) {
        self.map.area_drops = Some(AreaDrops {
            stratum: self.map.stratum,
            ..drops
        });
    }
}

impl AreaDrops {
    /// Whether `other` paints the same Areas in the same cells, whatever their names say now.
    pub(crate) fn same_places(&self, other: &Self) -> bool {
        self.own == other.own
            && self.areas.len() == other.areas.len()
            && self
                .areas
                .iter()
                .zip(&other.areas)
                .all(|(one, other)| one.area == other.area && one.frame == other.frame)
    }
}

impl FrameHitMap {
    /// Where a Tab drag may land in this frame, unless an overlay covers it.
    pub(crate) fn area_drops(&self) -> Option<&AreaDrops> {
        self.area_drops.as_ref().filter(|_| !self.overlay_active)
    }
}
