//! Where the Areas of Tabs a Workspace's layout splits stand in this window: each takes its share
//! of the layout by the shared split tree, with a separator line between neighbors. A window too
//! small for every Area folds the ones that do not fit, the farthest from the Area it keeps first;
//! it never folds that one, and the space a folded Area leaves goes to its neighbor. Paint and PTY
//! geometry both consume the result; nothing here is stored.

use orchbee_workbench_protocol::{
    PanelOrientation, WorkbenchAreaSplitId, WorkbenchSplitRatio, WorkbenchTerminalContextId,
};
use ratatui::layout::Rect;

use super::ShellAreas;
use crate::workbench_projection::DockedNode;

/// The smallest Area of Tabs a window lays out beside others, its Tab row included.
pub(crate) const MINIMUM_DOCKED_AREA: (u16, u16) = (60, 12);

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
    /// fold one of its Areas while the split has room for both, and within the shares a split
    /// admits.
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
        let (first_least, second_least) = if target.least.0.saturating_add(target.least.1) <= share
        {
            target.least
        } else {
            (1, 1)
        };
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
    /// The Areas folded away, in the layout's order.
    pub(crate) folded: Vec<WorkbenchTerminalContextId>,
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

/// Lays out `tree` in `region`, keeping the Area `keep`: an Area that does not fit
/// [`MINIMUM_DOCKED_AREA`] folds the one farthest from `keep`, by the splits between them and then
/// by the distance between their places, until the rest fit or `keep` stands alone. While
/// `fold_all`, every Area but `keep` folds.
pub(crate) fn dock_areas(
    tree: &DockedNode,
    region: Rect,
    keep: &WorkbenchTerminalContextId,
    fold_all: bool,
) -> DockedLayout {
    let order: Vec<WorkbenchTerminalContextId> = tree.areas().into_iter().cloned().collect();
    let mut tree = tree.clone();
    let keep = if tree.areas().contains(&keep) {
        keep.clone()
    } else {
        match tree.areas().first() {
            Some(first) => (*first).clone(),
            None => return DockedLayout::default(),
        }
    };
    let mut folded = Vec::new();
    loop {
        let mut layout = DockedLayout::default();
        place(&tree, region, &mut layout);
        let fits = !fold_all
            && layout.places.iter().all(|(_, rect)| {
                rect.width >= MINIMUM_DOCKED_AREA.0 && rect.height >= MINIMUM_DOCKED_AREA.1
            });
        let Some(farthest) = (!fits).then(|| farthest(&tree, &layout, &keep)).flatten() else {
            folded.sort_by_key(|area| order.iter().position(|held| held == area));
            layout.folded = folded;
            return layout;
        };
        let Some(rest) = tree.without(&farthest) else {
            return layout;
        };
        folded.push(farthest);
        tree = rest;
    }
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

/// The Area of `tree` other than `keep` farthest from it.
fn farthest(
    tree: &DockedNode,
    layout: &DockedLayout,
    keep: &WorkbenchTerminalContextId,
) -> Option<WorkbenchTerminalContextId> {
    let center = |area: &WorkbenchTerminalContextId| {
        layout.place(area).map(|rect| {
            (
                i32::from(rect.x) * 2 + i32::from(rect.width),
                i32::from(rect.y) * 2 + i32::from(rect.height),
            )
        })
    };
    let kept = center(keep)?;
    tree.areas()
        .into_iter()
        .enumerate()
        .filter(|(_, area)| *area != keep)
        .max_by_key(|(index, area)| {
            let splits = tree.distance(keep, area).unwrap_or(0);
            let cells = center(area).map_or(0, |(x, y)| (x - kept.0).abs() + (y - kept.1).abs());
            (splits, cells, *index)
        })
        .map(|(_, area)| area.clone())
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
            let (first_area, separator, second_area) = divide(area, *orientation, ratio.value());
            place(first, first_area, layout);
            layout.separators.push(AreaSeparator {
                area: separator,
                orientation: *orientation,
                split: split_id.clone(),
                ratio: *ratio,
                region: area,
                least: (least(first, *orientation), least(second, *orientation)),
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

/// `area` divided at `ratio` of the cells both sides share, less the separator's one.
// The ratio lies strictly between 0 and 1 and the share is a u16, so rounding stays in range.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn divide(area: Rect, orientation: PanelOrientation, ratio: f64) -> (Rect, Rect, Rect) {
    let extent = |share: u16| ((f64::from(share) * ratio).round() as u16).min(share);
    match orientation {
        PanelOrientation::Horizontal => {
            let share = area.width.saturating_sub(1);
            let first = extent(share);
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
            let first = extent(share);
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
