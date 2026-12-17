//! What a drag of a Panel's title may land on in the Area this window focuses, as the frame painted
//! it: the Panels of the shown Tab with their title lines, the Area's Tab row, and the place a
//! release makes a floating window; and what such a drag, or a Tab's, shows over the frame
//! meanwhile. The other Areas of the layout it may land on are recorded with a Tab drag's.

use super::{FrameHitMap, HitLayer, HitMapBuilder, HitTarget};
use crate::client_view::PanelDirection;
use crate::localization::ContentDropHint;
use orchbee_workbench_protocol::{
    WorkbenchPanelId, WorkbenchTabId, WorkbenchTabInsertIndex, WorkbenchTerminalContextId,
};
use ratatui::layout::Rect;

/// A Panel's title cells that drag the whole Panel: its name, and the cells beside it that no
/// divider takes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnPanelTitle {
    pub(crate) tab: WorkbenchTabId,
    pub(crate) panel: WorkbenchPanelId,
}

/// Where a released drag puts the Panel it carries.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DropDestination {
    /// A new Panel on the `direction` side of `panel`.
    Split {
        panel: WorkbenchPanelId,
        direction: PanelDirection,
    },
    /// A new Tab of the Area at the boundary `index` among its Tabs, else at their end.
    NewTab {
        index: Option<WorkbenchTabInsertIndex>,
    },
    /// A new floating window.
    Float,
    /// A new Tab of `area`, another Area of Tabs of the layout, at the boundary `index` among its
    /// Tabs, else at their end.
    AreaTab {
        area: WorkbenchTerminalContextId,
        index: Option<WorkbenchTabInsertIndex>,
    },
    /// A new Panel on the `direction` side of `panel`, a Panel of the Tab `tab` that `area`, another
    /// Area of Tabs of the layout, shows.
    AreaSplit {
        area: WorkbenchTerminalContextId,
        tab: WorkbenchTabId,
        panel: WorkbenchPanelId,
        direction: PanelDirection,
    },
}

/// One Panel of the shown Tab as the frame painted it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PanelDrop {
    pub(crate) panel: WorkbenchPanelId,
    /// Its title line, which takes a drop as its middle does.
    pub(crate) header: Option<Rect>,
    /// Its cells below the title: the quarter at each edge splits it, and the rest makes a new Tab
    /// right after the one this window shows.
    pub(crate) body: Rect,
    /// The cells whose border is its frame, which a drop on its middle outlines.
    pub(crate) frame: Rect,
}

/// What the frame painted for drops: the shown Tab's Panels, its Area's Tab row and the place a
/// release floats what a drag carries.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct DropZones {
    pub(crate) panels: Vec<PanelDrop>,
    /// How many Panels the shown Tab holds, painted or not.
    pub(crate) panel_count: usize,
    /// One of the Tab's Panels is maximized, so no Panel takes a drop.
    pub(crate) zoomed: bool,
    /// The Tab is all the floating window this window shows holds, and holds one Panel, which a
    /// new floating window would only move whole.
    pub(crate) lone_float: bool,
    /// The Area's Tab row.
    pub(crate) strip: Option<Rect>,
    /// The boundary among the Area's Tabs right after the Tab this window shows there, past the
    /// pinned Tabs, where a drop on a Panel's middle opens its new Tab.
    pub(crate) after_shown: Option<WorkbenchTabInsertIndex>,
    /// The place at the layout's top right a release floats what a drag carries.
    pub(crate) float: Option<Rect>,
    /// The stratum the zones were recorded at: a surface over them takes the pointer instead.
    pub(crate) stratum: u32,
}

/// What a running drag shows over the frame.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ContentDragPreview {
    /// The cells of the title the drag carries, tinted as a dragged Tab's.
    pub(crate) grabbed: Vec<Rect>,
    /// The place that floats what the drag carries, lit while a release there lands.
    pub(crate) float: Option<(Rect, bool)>,
    /// The cells what the drag carries would take or join, outlined in the focus color.
    pub(crate) outline: Option<Rect>,
    /// The cells inside a Panel where a split's new divider would run.
    pub(crate) divide: Option<Rect>,
    /// A boundary among the Tabs a release inserts at, marked as a dragged Tab's drop.
    pub(crate) marker: Option<(u16, u16)>,
    /// What a release does where the pointer is, which the outline and the status line say.
    pub(crate) hint: ContentDropHint,
    /// The sidebar row of the Workspace the drag rests on, painted in the focus color.
    pub(crate) row: Option<Rect>,
}

impl HitMapBuilder {
    /// Records title cells that drag the whole Panel `title`.
    pub(crate) fn record_panel_title(&mut self, rect: Rect, title: DrawnPanelTitle) {
        if rect.width > 0 && rect.height > 0 {
            self.record(HitLayer::Foreground, rect, HitTarget::PanelTitle(title));
        }
    }

    /// Records where a drag may land in this frame, beneath the surfaces painted after them.
    pub(crate) fn record_drop_zones(&mut self, zones: DropZones) {
        self.map.drop_zones = Some(DropZones {
            stratum: self.map.stratum,
            ..zones
        });
    }

    /// Records the place at the layout's top right that floats what a drag carries.
    pub(crate) fn record_drop_float(&mut self, area: Rect) {
        if let Some(zones) = &mut self.map.drop_zones {
            zones.float = Some(area);
        }
    }
}

impl FrameHitMap {
    /// Where a drag may land in this frame, unless an overlay covers it.
    pub(crate) fn drop_zones(&self) -> Option<&DropZones> {
        self.drop_zones.as_ref().filter(|_| !self.overlay_active)
    }

    /// The cells this frame painted for the title `subject`, while it painted them uncovered.
    pub(crate) fn drag_subject_cells(&self, subject: &DrawnPanelTitle) -> Vec<Rect> {
        if self.overlay_active {
            return Vec::new();
        }
        self.regions
            .iter()
            .filter(|region| {
                region.layer == HitLayer::Foreground
                    && matches!(&region.target, HitTarget::PanelTitle(painted) if painted == subject)
            })
            .map(|region| region.rect)
            .collect()
    }
}
