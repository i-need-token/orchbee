//! Where a Tab dragged off its Tab row may land, as the frame painted it: each Area of Tabs of the
//! layout with its name and Tab row, beneath the boxes painted after them.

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
    /// Its Tab row as painted beside the Area this window focuses; absent for that Area's own.
    pub(crate) row: Option<AreaRow>,
}

/// A stretch of an Area's Tab row a dropped Tab lands before or after: a Tab, or a Tab Group's
/// name and Tabs together, which a drop never splits.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AreaRowSlot {
    /// Its first and last column.
    pub(crate) first: u16,
    pub(crate) last: u16,
    /// The boundaries among the Area's Tabs before and after it.
    pub(crate) before: usize,
    pub(crate) after: usize,
}

/// An Area's Tab row as a Tab dropped on it finds its place.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct AreaRow {
    /// Its stretches, left to right.
    pub(crate) slots: Vec<AreaRowSlot>,
    /// How many pinned Tabs lead it.
    pub(crate) pinned: usize,
    /// The boundary right after the Tab the Area shows, past the rest of its group.
    pub(crate) shown_end: Option<usize>,
}

impl AreaRow {
    /// The boundary a Tab dropped on the Area's Panel lands at: right after the Tab the Area
    /// shows, past the rest of its group, as a drop on the middle of a VS Code editor group opens
    /// there. A pinned Tab stays among the pinned Tabs and any other after them, as the Server
    /// keeps them.
    pub(crate) fn after_shown(&self, pinned: bool) -> Option<usize> {
        let end = self.shown_end?;
        Some(if pinned {
            end.min(self.pinned)
        } else {
            end.max(self.pinned)
        })
    }

    /// The boundary a Tab dropped at `column` lands at, absent at the end of its segment, and the
    /// column that marks it. Over a Tab or a group it goes before or after the whole stretch by
    /// the pointer's half, past the last at the end. A pinned Tab stays among the pinned Tabs and
    /// any other after them, as the Server keeps them.
    pub(crate) fn place(&self, column: u16, pinned: bool) -> (Option<usize>, Option<u16>) {
        let segment = self.pinned;
        // The edge right after the pinned Tabs, where a Tab kept on their side of it lands.
        let segment_edge = self
            .slots
            .iter()
            .find(|slot| slot.after == segment)
            .map(|slot| slot.last)
            .or_else(|| self.slots.first().map(|slot| slot.first));
        let Some(slot) = self.slots.iter().find(|slot| slot.last >= column) else {
            let end = if pinned {
                segment_edge
            } else {
                self.slots.last().map(|slot| slot.last)
            };
            return (None, end);
        };
        let before = column < slot.first + (slot.last - slot.first).div_ceil(2);
        let boundary = if before { slot.before } else { slot.after };
        if (pinned && boundary > segment) || (!pinned && boundary < segment) {
            return (Some(segment), segment_edge);
        }
        (
            Some(boundary),
            Some(if before { slot.first } else { slot.last }),
        )
    }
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

impl HitMapBuilder {
    /// Records the Tab row of `area`, one of the Areas recorded for a Tab drag, as painted.
    pub(crate) fn record_area_row(&mut self, area: &WorkbenchTerminalContextId, row: AreaRow) {
        if let Some(drop) = self
            .map
            .area_drops
            .as_mut()
            .and_then(|drops| drops.areas.iter_mut().find(|drop| &drop.area == area))
        {
            drop.row = Some(row);
        }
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
