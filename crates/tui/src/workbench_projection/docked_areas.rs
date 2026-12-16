//! The Areas of Tabs of the current Workspace that its layout splits, as this window lays them out:
//! the shared split tree without the File Bar, whose space goes to its neighbor because the
//! terminal client draws no File Bar, and where each sits by the tree's shares.

use orchbee_workbench_protocol::{
    AreaNode, PanelOrientation, WorkbenchAreaSplitId, WorkbenchSplitRatio,
    WorkbenchTerminalContextId,
};
use std::num::NonZeroUsize;

use super::{ClientContextLocation, ClientContextTabs};
use crate::localization::{AreaCell, AreaPlace};

/// Shares of the layout closer than this stand at one place.
const SHARE_TOLERANCE: f64 = 1e-9;

/// A node of the current Workspace's split tree of Areas of Tabs.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum DockedNode {
    Area(WorkbenchTerminalContextId),
    Split {
        split_id: WorkbenchAreaSplitId,
        orientation: PanelOrientation,
        /// The first child's share of the space both take.
        ratio: WorkbenchSplitRatio,
        children: Box<[DockedNode; 2]>,
    },
}

impl DockedNode {
    /// `node` without its File Bar: a split that holds it gives its place to the other child.
    fn without_file_bar(node: &AreaNode) -> Option<Self> {
        match node {
            AreaNode::Tabs {
                terminal_context_id,
            } => Some(Self::Area(terminal_context_id.clone())),
            AreaNode::FileBar { .. } => None,
            AreaNode::Split {
                children,
                orientation,
                split_id,
                ratio,
            } => {
                let [first, second] = &**children;
                match (
                    Self::without_file_bar(&first.node),
                    Self::without_file_bar(&second.node),
                ) {
                    (Some(first), Some(second)) => Some(Self::Split {
                        split_id: split_id.clone(),
                        orientation: *orientation,
                        ratio: *ratio,
                        children: Box::new([first, second]),
                    }),
                    (Some(only), None) | (None, Some(only)) => Some(only),
                    (None, None) => None,
                }
            }
        }
    }

    /// Its Areas of Tabs, left to right and top to bottom.
    pub(crate) fn areas(&self) -> Vec<&WorkbenchTerminalContextId> {
        match self {
            Self::Area(area) => vec![area],
            Self::Split { children, .. } => children.iter().flat_map(DockedNode::areas).collect(),
        }
    }

    /// The tree without the Area `area`, its sibling taking its parent's place: `None` when the
    /// tree was that Area alone.
    pub(crate) fn without(&self, area: &WorkbenchTerminalContextId) -> Option<Self> {
        match self {
            Self::Area(held) => (held != area).then(|| self.clone()),
            Self::Split {
                split_id,
                orientation,
                ratio,
                children,
            } => {
                let [first, second] = &**children;
                match (first.without(area), second.without(area)) {
                    (Some(first), Some(second)) => Some(Self::Split {
                        split_id: split_id.clone(),
                        orientation: *orientation,
                        ratio: *ratio,
                        children: Box::new([first, second]),
                    }),
                    (Some(only), None) | (None, Some(only)) => Some(only),
                    (None, None) => None,
                }
            }
        }
    }

    /// How many splits lie between the Areas `from` and `to`: `None` unless the tree holds both.
    pub(crate) fn distance(
        &self,
        from: &WorkbenchTerminalContextId,
        to: &WorkbenchTerminalContextId,
    ) -> Option<usize> {
        let from = self.path(from)?;
        let to = self.path(to)?;
        let shared = from.iter().zip(&to).take_while(|(a, b)| a == b).count();
        Some(from.len() + to.len() - 2 * shared)
    }

    /// The child indices from the root down to the Area `area`.
    fn path(&self, area: &WorkbenchTerminalContextId) -> Option<Vec<usize>> {
        match self {
            Self::Area(held) => (held == area).then(Vec::new),
            Self::Split { children, .. } => {
                children.iter().enumerate().find_map(|(index, child)| {
                    let mut path = child.path(area)?;
                    path.insert(0, index);
                    Some(path)
                })
            }
        }
    }

    /// Tells apart the Areas of `named`, the rows of one menu or list, each with the words its row
    /// reads. Each whose words another shares gets the third of the layout, across and down, that
    /// its center falls in by the tree's shares, so a folded Area has its place too and every
    /// window says the same; those still alike in that third also get their place among
    /// themselves in reading order. The others get none, as does an Area the tree does not hold,
    /// which makes no other alike either. The places follow the order of `named`.
    pub(crate) fn places_alike(
        &self,
        named: &[(&WorkbenchTerminalContextId, &str)],
    ) -> Vec<Option<AreaPlace>> {
        let mut centers = Vec::new();
        self.centers(Room::WHOLE, &mut centers);
        let held: Vec<Option<Center>> = named
            .iter()
            .map(|(area, _)| {
                centers
                    .iter()
                    .find_map(|(held, center)| (held == area).then_some(*center))
            })
            .collect();
        named
            .iter()
            .zip(&held)
            .map(|((_, name), center)| {
                let center = (*center)?;
                let alike: Vec<Center> = named
                    .iter()
                    .zip(&held)
                    .filter(|((_, other), _)| other == name)
                    .filter_map(|(_, other)| *other)
                    .collect();
                if alike.len() < 2 {
                    return None;
                }
                let cell = center.cell();
                let in_cell: Vec<Center> = alike
                    .into_iter()
                    .filter(|other| other.cell() == cell)
                    .collect();
                let order = (in_cell.len() > 1).then(|| {
                    let before = in_cell
                        .iter()
                        .filter(|other| other.reads_before(center))
                        .count();
                    NonZeroUsize::MIN.saturating_add(before)
                });
                Some(AreaPlace { cell, order })
            })
            .collect()
    }

    /// Puts the center of each Area of the tree into `into`, the tree taking `room`.
    fn centers<'a>(&'a self, room: Room, into: &mut Vec<(&'a WorkbenchTerminalContextId, Center)>) {
        match self {
            Self::Area(area) => into.push((area, room.center())),
            Self::Split {
                orientation,
                ratio,
                children,
                ..
            } => {
                let [first, second] = &**children;
                let (first_room, second_room) = room.divide(*orientation, ratio.value());
                first.centers(first_room, into);
                second.centers(second_room, into);
            }
        }
    }
}

/// A part of the layout, in shares of the whole across and down.
#[derive(Clone, Copy)]
struct Room {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

impl Room {
    const WHOLE: Self = Self {
        x: 0.0,
        y: 0.0,
        width: 1.0,
        height: 1.0,
    };

    /// The room's two parts, the first taking `ratio` of it: side by side for a horizontal split,
    /// one above the other for a vertical one. The GUI divides a room by the same steps, so both
    /// Clients find the same centers.
    fn divide(self, orientation: PanelOrientation, ratio: f64) -> (Self, Self) {
        match orientation {
            PanelOrientation::Horizontal => {
                let width = self.width * ratio;
                (
                    Self { width, ..self },
                    Self {
                        x: self.x + width,
                        width: self.width - width,
                        ..self
                    },
                )
            }
            PanelOrientation::Vertical => {
                let height = self.height * ratio;
                (
                    Self { height, ..self },
                    Self {
                        y: self.y + height,
                        height: self.height - height,
                        ..self
                    },
                )
            }
        }
    }

    fn center(self) -> Center {
        Center {
            across: self.x + self.width / 2.0,
            down: self.y + self.height / 2.0,
        }
    }
}

/// Where an Area's center stands, in shares of the layout across and down.
#[derive(Clone, Copy)]
struct Center {
    across: f64,
    down: f64,
}

impl Center {
    fn cell(self) -> AreaCell {
        match (third(self.down), third(self.across)) {
            (Third::First, Third::First) => AreaCell::TopLeft,
            (Third::First, Third::Middle) => AreaCell::Top,
            (Third::First, Third::Last) => AreaCell::TopRight,
            (Third::Middle, Third::First) => AreaCell::Left,
            (Third::Middle, Third::Middle) => AreaCell::Middle,
            (Third::Middle, Third::Last) => AreaCell::Right,
            (Third::Last, Third::First) => AreaCell::BottomLeft,
            (Third::Last, Third::Middle) => AreaCell::Bottom,
            (Third::Last, Third::Last) => AreaCell::BottomRight,
        }
    }

    /// Whether it comes before `other` in reading order: top to bottom, then left to right.
    fn reads_before(self, other: Self) -> bool {
        if (self.down - other.down).abs() > SHARE_TOLERANCE {
            self.down < other.down
        } else {
            self.across < other.across
        }
    }
}

/// One of the thirds of the layout along one axis.
enum Third {
    First,
    Middle,
    Last,
}

/// Which third of the layout a share of it falls in; one on a boundary counts as the middle.
fn third(share: f64) -> Third {
    if share < 1.0 / 3.0 - SHARE_TOLERANCE {
        Third::First
    } else if share > 2.0 / 3.0 + SHARE_TOLERANCE {
        Third::Last
    } else {
        Third::Middle
    }
}

impl ClientContextTabs {
    /// The current Workspace's split tree of Areas of Tabs: its one Area while it has no layout.
    pub(crate) fn docked_tree(&self) -> Option<DockedNode> {
        let ClientContextLocation::Workspace { workspace_id, .. } = &self.location else {
            return None;
        };
        let workspace = self.canonical.navigation.workspace(workspace_id)?;
        match &workspace.layout {
            Some(layout) => DockedNode::without_file_bar(&layout.root),
            None => Some(DockedNode::Area(workspace.terminal_context_id.clone())),
        }
    }
}
