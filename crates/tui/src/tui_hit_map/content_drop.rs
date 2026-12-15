//! What a drag of a content tab or a Panel's title may land on, as the frame painted it: the Panels
//! of the shown Tab with their title lines or content rows and tabs, the Area's Tab row, and the
//! place a release makes a floating window; and what such a drag shows over the frame meanwhile.

use super::{DrawnContentTarget, FrameHitMap, HitLayer, HitMapBuilder, HitTarget};
use crate::client_view::PanelDirection;
use crate::localization::ContentDropHint;
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId, WorkbenchTabInsertIndex};
use ratatui::layout::Rect;

/// A Panel's title cells that drag the whole Panel: its name, and the cells beside its name or
/// tabs that no divider takes.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnPanelTitle {
    pub(crate) tab: WorkbenchTabId,
    pub(crate) panel: WorkbenchPanelId,
}

/// What a drag carries: one content of a Panel, from its tab, or a whole Panel, from its title.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DragSubject {
    Content(DrawnContentTarget),
    Panel(DrawnPanelTitle),
}

impl DragSubject {
    pub(crate) const fn panel(&self) -> &WorkbenchPanelId {
        match self {
            Self::Content(content) => &content.panel,
            Self::Panel(title) => &title.panel,
        }
    }

    pub(crate) const fn tab(&self) -> &WorkbenchTabId {
        match self {
            Self::Content(content) => &content.tab,
            Self::Panel(title) => &title.tab,
        }
    }

    fn painted_as(&self, target: &HitTarget) -> bool {
        match (self, target) {
            (Self::Content(content), HitTarget::PanelContent(painted)) => content == painted,
            (Self::Panel(title), HitTarget::PanelTitle(painted)) => title == painted,
            _ => false,
        }
    }
}

/// Where a released drag puts what it carries.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DropDestination {
    /// Into `panel`, at the content boundary `index`, else after its last content.
    Join {
        panel: WorkbenchPanelId,
        index: Option<usize>,
    },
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
}

/// One Panel of the shown Tab as the frame painted it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PanelDrop {
    pub(crate) panel: WorkbenchPanelId,
    /// Its title line or content row, where a drop joins it at the tab boundary nearest the pointer.
    pub(crate) header: Option<Rect>,
    /// Its cells below the header: the quarter at each edge splits it, the rest joins it.
    pub(crate) body: Rect,
    /// The cells whose border is its frame, which a drop that joins it outlines.
    pub(crate) frame: Rect,
    /// Its contents' identities in order.
    pub(crate) contents: Vec<String>,
    /// The title of the content it shows, which names it where a drop joins it.
    pub(crate) name: String,
    /// The tabs painted for its contents: each one's position among them and its cells, in order.
    pub(crate) tabs: Vec<(usize, Rect)>,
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
    /// The place at the layout's top right a release floats what a drag carries.
    pub(crate) float: Option<Rect>,
    /// The stratum the zones were recorded at: a surface over them takes the pointer instead.
    pub(crate) stratum: u32,
}

/// What a running drag shows over the frame.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ContentDragPreview {
    /// The cells of the tab or title the drag carries, tinted as a dragged Tab's.
    pub(crate) grabbed: Vec<Rect>,
    /// The place that floats what the drag carries, lit while a release there lands.
    pub(crate) float: Option<(Rect, bool)>,
    /// The cells what the drag carries would take or join, outlined in the focus color.
    pub(crate) outline: Option<Rect>,
    /// The cells inside a Panel where a split's new divider would run.
    pub(crate) divide: Option<Rect>,
    /// A boundary among tabs a release inserts at, marked as a dragged Tab's drop.
    pub(crate) marker: Option<(u16, u16)>,
    /// What a release does where the pointer is, which the outline and the status line say.
    pub(crate) hint: ContentDropHint,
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

    /// The cells this frame painted for `subject`'s tab or title, while it painted them uncovered.
    pub(crate) fn drag_subject_cells(&self, subject: &DragSubject) -> Vec<Rect> {
        if self.overlay_active {
            return Vec::new();
        }
        self.regions
            .iter()
            .filter(|region| {
                region.layer == HitLayer::Foreground && subject.painted_as(&region.target)
            })
            .map(|region| region.rect)
            .collect()
    }
}
