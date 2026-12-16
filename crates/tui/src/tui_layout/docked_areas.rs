//! Where the Areas of Tabs a Workspace's layout splits stand in this window: each takes its share
//! of the layout by the shared split tree, with a separator line between neighbors. A window too
//! small for every Area folds the ones that do not fit, the farthest from the Area it keeps first;
//! it never folds that one, and the space a folded Area leaves goes to its neighbor. Paint and PTY
//! geometry both consume the result; nothing here is stored.

use orchbee_workbench_protocol::{PanelOrientation, WorkbenchTerminalContextId};
use ratatui::layout::Rect;

use super::ShellAreas;
use crate::workbench_projection::DockedNode;

/// The smallest Area of Tabs a window lays out beside others, its Tab row included.
pub(crate) const MINIMUM_DOCKED_AREA: (u16, u16) = (60, 12);

/// A line between two Areas of Tabs: a column between Areas side by side, a row between Areas one
/// above the other.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct AreaSeparator {
    pub(crate) area: Rect,
    pub(crate) orientation: PanelOrientation,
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

/// The shell areas the Area of Tabs at `area` takes: its Tab row and its Panel.
pub(crate) fn docked_shell_areas(areas: &ShellAreas, area: Rect) -> ShellAreas {
    let (tabs, panel) = area_rows(area);
    ShellAreas {
        tabs,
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
            orientation,
            ratio,
            children,
            ..
        } => {
            let [first, second] = &**children;
            let (first_area, separator, second_area) = divide(area, *orientation, ratio.value());
            place(first, first_area, layout);
            layout.separators.push(AreaSeparator {
                area: separator,
                orientation: *orientation,
            });
            place(second, second_area, layout);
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
