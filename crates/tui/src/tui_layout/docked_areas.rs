//! Where the Areas of Tabs a Workspace's layout splits stand in this window: each takes its share
//! of the layout by the shared split tree, with a separator line between neighbors, so every window
//! shows the layout as it is. A window too small for that gives each Area its smallest size, or,
//! where even those do not fit, divides its cells by them. Paint and PTY geometry both consume the
//! result; nothing here is stored.

use orchbee_workbench_protocol::{
    PanelOrientation, WorkbenchAreaSplitId, WorkbenchSplitRatio, WorkbenchTerminalContextId,
};
use ratatui::layout::Rect;

use super::{MINIMUM_PANE_ROWS, ShellAreas};
use crate::workbench_projection::DockedNode;

/// The size a separator leaves an Area of Tabs beside others: its Tab row above a framed pane, and
/// about as wide as the GUI leaves one.
const MINIMUM_DOCKED_AREA: (u16, u16) = (24, 1 + MINIMUM_PANE_ROWS);

/// A line between two Areas of Tabs: a column between Areas side by side, a row between Areas one
/// above the other. A drag moves it within `region`, the cells of the split it divides, short of
/// `least`, the cells each side needs for its Areas to keep their smallest size.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AreaSeparator {
    pub(crate) area: Rect,
    pub(crate) orientation: PanelOrientation,
    pub(crate) split: WorkbenchAreaSplitId,
    pub(crate) ratio: WorkbenchSplitRatio,
    pub(crate) region: Rect,
    least: (u16, u16),
}

/// A drag of a separator between Areas of Tabs: the share its split would give the first side,
/// and the line where the separator would then stand.
#[derive(Clone, Debug)]
pub struct AreaSeparatorDrag {
    pub(crate) target: AreaSeparator,
    pressed: (u16, u16),
    pub(crate) ratio: WorkbenchSplitRatio,
    pub(crate) preview: Rect,
}

impl AreaSeparatorDrag {
    /// Begins only on the painted separator.
    pub(crate) fn begin(target: AreaSeparator, column: u16, row: u16) -> Option<Self> {
        if !target.area.contains((column, row).into()) {
            return None;
        }
        Some(Self {
            ratio: target.ratio,
            preview: target.area,
            pressed: (column, row),
            target,
        })
    }

    /// Follows the pointer by its whole displacement since the press, short of where a side would
    /// have too few cells for its Areas, and within the shares a split admits. It stays put while
    /// the split has too few for both.
    // Cell extents are u16 and the shares stay between a tenth and nine tenths of one.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    pub(crate) fn update(&mut self, column: u16, row: u16) {
        let target = &self.target;
        let (position, pressed, start, line, share) = match target.orientation {
            PanelOrientation::Horizontal => (
                column,
                self.pressed.0,
                target.region.x,
                target.area.x,
                target.region.width.saturating_sub(1),
            ),
            PanelOrientation::Vertical => (
                row,
                self.pressed.1,
                target.region.y,
                target.area.y,
                target.region.height.saturating_sub(1),
            ),
        };
        let (first_least, second_least) = target.least;
        let lowest = ((f64::from(share) * 0.1).ceil() as u16).max(first_least);
        let highest =
            ((f64::from(share) * 0.9).floor() as u16).min(share.saturating_sub(second_least));
        if share == 0 || lowest > highest {
            return;
        }
        let first =
            i32::from(line.saturating_sub(start)) + i32::from(position) - i32::from(pressed);
        let first = first.clamp(i32::from(lowest), i32::from(highest)) as u16;
        let Ok(ratio) = WorkbenchSplitRatio::new(f64::from(first) / f64::from(share)) else {
            return;
        };
        self.ratio = ratio;
        self.preview = match target.orientation {
            PanelOrientation::Horizontal => {
                Rect::new(start + first, target.area.y, 1, target.area.height)
            }
            PanelOrientation::Vertical => {
                Rect::new(target.area.x, start + first, target.area.width, 1)
            }
        };
    }

    /// Whether the separator would stand anywhere else.
    pub(crate) fn moved(&self) -> bool {
        self.preview != self.target.area
    }
}

/// The Areas of Tabs of a Workspace's layout as this window lays them out.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct DockedLayout {
    /// Each Area in its place, left to right and top to bottom.
    pub(crate) places: Vec<(WorkbenchTerminalContextId, Rect)>,
    pub(crate) separators: Vec<AreaSeparator>,
}

impl DockedLayout {
    /// The cells the Area `area` takes, while it stands in its place.
    pub(crate) fn place(&self, area: &WorkbenchTerminalContextId) -> Option<Rect> {
        self.places
            .iter()
            .find(|(placed, _)| placed == area)
            .map(|(_, rect)| *rect)
    }
}

/// An Area's Tab row, its first row, and its Panel below.
pub(crate) fn area_rows(area: Rect) -> (Rect, Rect) {
    (
        Rect::new(area.x, area.y, area.width, area.height.min(1)),
        Rect::new(
            area.x,
            area.y.saturating_add(1),
            area.width,
            area.height.saturating_sub(1),
        ),
    )
}

/// Lays out `tree` in `region`.
pub(crate) fn dock_areas(tree: &DockedNode, region: Rect) -> DockedLayout {
    let mut layout = DockedLayout::default();
    place(tree, region, &mut layout);
    layout
}

/// An Area's Tab row `strip` as the shell's Tab row `tabs` leaves it: on the shell's first row the
/// hidden sidebar's controls keep the columns before `tabs`, and the Tab row starts after them.
pub(crate) fn inset_strip(strip: Rect, tabs: Rect) -> Rect {
    if strip.y == tabs.y && strip.x < tabs.x {
        Rect::new(
            tabs.x,
            strip.y,
            strip.right().saturating_sub(tabs.x),
            strip.height,
        )
    } else {
        strip
    }
}

/// The shell areas the Area of Tabs at `area` takes: its Tab row and its Panel.
pub(crate) fn docked_shell_areas(areas: &ShellAreas, area: Rect) -> ShellAreas {
    let (tabs, panel) = area_rows(area);
    ShellAreas {
        tabs: inset_strip(tabs, areas.tabs),
        panel,
        workbench: area,
        body: area,
        ..*areas
    }
}

/// Places each Area of `node` in `area`, and the separators between them.
fn place(node: &DockedNode, area: Rect, layout: &mut DockedLayout) {
    match node {
        DockedNode::Area(terminal_context_id) => {
            layout.places.push((terminal_context_id.clone(), area));
        }
        DockedNode::Split {
            split_id,
            orientation,
            ratio,
            children,
        } => {
            let [first, second] = &**children;
            let least = (least(first, *orientation), least(second, *orientation));
            let (first_area, separator, second_area) =
                divide(area, *orientation, ratio.value(), least);
            place(first, first_area, layout);
            layout.separators.push(AreaSeparator {
                area: separator,
                orientation: *orientation,
                split: split_id.clone(),
                ratio: *ratio,
                region: area,
                least,
            });
            place(second, second_area, layout);
        }
    }
}

/// The fewest cells along `axis` that `node` needs for each of its Areas to keep
/// [`MINIMUM_DOCKED_AREA`].
fn least(node: &DockedNode, axis: PanelOrientation) -> u16 {
    match node {
        DockedNode::Area(_) => match axis {
            PanelOrientation::Horizontal => MINIMUM_DOCKED_AREA.0,
            PanelOrientation::Vertical => MINIMUM_DOCKED_AREA.1,
        },
        DockedNode::Split {
            orientation,
            children,
            ..
        } => {
            let [first, second] = &**children;
            let (first, second) = (least(first, axis), least(second, axis));
            if *orientation == axis {
                first.saturating_add(second).saturating_add(1)
            } else {
                first.max(second)
            }
        }
    }
}

/// How many of the `share` cells a split's two sides have go to the first: `ratio` of them, but at
/// least what each side needs, or, with too few for both, in proportion to those needs.
// The ratio lies strictly between 0 and 1 and the share is a u16, so rounding stays in range.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn first_extent(share: u16, ratio: f64, (first, second): (u16, u16)) -> u16 {
    if first.saturating_add(second) <= share {
        ((f64::from(share) * ratio).round() as u16).clamp(first, share - second)
    } else {
        let (first, second) = (f64::from(first), f64::from(second));
        (f64::from(share) * first / (first + second)).round() as u16
    }
}

/// `area` divided at `ratio` of the cells both sides share, less the separator's one, each side
/// keeping the cells of `least` it needs along `orientation`.
fn divide(
    area: Rect,
    orientation: PanelOrientation,
    ratio: f64,
    least: (u16, u16),
) -> (Rect, Rect, Rect) {
    match orientation {
        PanelOrientation::Horizontal => {
            let share = area.width.saturating_sub(1);
            let first = first_extent(share, ratio, least);
            (
                Rect::new(area.x, area.y, first, area.height),
                Rect::new(area.x + first, area.y, area.width.min(1), area.height),
                Rect::new(
                    area.x + first + area.width.min(1),
                    area.y,
                    share - first,
                    area.height,
                ),
            )
        }
        PanelOrientation::Vertical => {
            let share = area.height.saturating_sub(1);
            let first = first_extent(share, ratio, least);
            (
                Rect::new(area.x, area.y, area.width, first),
                Rect::new(area.x, area.y + first, area.width, area.height.min(1)),
                Rect::new(
                    area.x,
                    area.y + first + area.height.min(1),
                    area.width,
                    share - first,
                ),
            )
        }
    }
}
