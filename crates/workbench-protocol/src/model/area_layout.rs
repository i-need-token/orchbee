//! Defines a Workspace's layout: the Areas it splits into and its floating window. An Area of Tabs is
//! a Terminal Context, which names it; the File Bar is the Workspace's one other Area.

use serde::{Deserialize, Serialize};

use super::PanelOrientation;
use crate::identity::{
    WorkbenchAreaId, WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkbenchTerminalContextId,
};

/// The Areas of a Workspace: the split tree in its layout and the floating window, which shows above
/// that tree. Every Terminal Context of the Workspace and its File Bar appear exactly once, and the
/// tree holds at least one Area of Tabs.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceLayout {
    /// The floating window: one Area of Tabs at most, which the Server sees to.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub floating: Vec<FloatingArea>,
    pub root: AreaNode,
}

impl WorkspaceLayout {
    /// One Area of Tabs beside the File Bar, which takes the side `file_bar` names.
    #[must_use]
    pub fn single(
        terminal_context_id: WorkbenchTerminalContextId,
        file_bar_area_id: WorkbenchAreaId,
        file_bar: FileBarSide,
        split_id: WorkbenchAreaSplitId,
        slot_ids: [WorkbenchAreaSlotId; 2],
    ) -> Self {
        let tabs = AreaNode::Tabs {
            terminal_context_id,
        };
        let file_bar_node = AreaNode::FileBar {
            area_id: file_bar_area_id,
        };
        let [first_slot_id, second_slot_id] = slot_ids;
        let (first, second) = match file_bar {
            FileBarSide::Left => (file_bar_node, tabs),
            FileBarSide::Right => (tabs, file_bar_node),
        };
        Self {
            floating: Vec::new(),
            root: AreaNode::Split {
                children: Box::new([
                    AreaSlot {
                        node: first,
                        slot_id: first_slot_id,
                    },
                    AreaSlot {
                        node: second,
                        slot_id: second_slot_id,
                    },
                ]),
                orientation: PanelOrientation::Horizontal,
                split_id,
                ratio: crate::WorkbenchSplitRatio::default(),
            },
        }
    }

    /// The Areas of Tabs in the split tree, left to right and top to bottom.
    #[must_use]
    pub fn docked_terminal_contexts(&self) -> Vec<&WorkbenchTerminalContextId> {
        let mut contexts = Vec::new();
        self.root.collect_terminal_contexts(&mut contexts);
        contexts
    }

    /// The floating Areas of Tabs, oldest first.
    pub fn floating_terminal_contexts(&self) -> impl Iterator<Item = &WorkbenchTerminalContextId> {
        self.floating
            .iter()
            .filter_map(FloatingArea::terminal_context_id)
    }

    /// The floating Areas of Tabs a command opened for every window to show, oldest first.
    pub fn raised_terminal_contexts(&self) -> impl Iterator<Item = &WorkbenchTerminalContextId> {
        self.floating
            .iter()
            .filter(|area| matches!(area, FloatingArea::Tabs { raised: true, .. }))
            .filter_map(FloatingArea::terminal_context_id)
    }

    /// Every Area of Tabs: the split tree's, then the floating ones.
    #[must_use]
    pub fn terminal_contexts(&self) -> Vec<&WorkbenchTerminalContextId> {
        let mut contexts = self.docked_terminal_contexts();
        contexts.extend(self.floating_terminal_contexts());
        contexts
    }

    /// The first Area of Tabs in the split tree, which the Workspace's `terminalContextId` names.
    #[must_use]
    pub fn first_terminal_context(&self) -> Option<&WorkbenchTerminalContextId> {
        self.root.first_terminal_context()
    }

    /// Whether `terminal_context_id` names one of its floating Areas.
    #[must_use]
    pub fn floats(&self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        self.floating_terminal_contexts()
            .any(|identity| identity == terminal_context_id)
    }

    /// Whether it shows what a Workspace without a layout shows: its one Area of Tabs,
    /// `terminal_context_id`, with the File Bar on its right at even shares, and nothing floating.
    #[must_use]
    pub fn is_implicit(&self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        let AreaNode::Split {
            children,
            orientation: PanelOrientation::Horizontal,
            ratio,
            ..
        } = &self.root
        else {
            return false;
        };
        self.floating.is_empty()
            && ratio.is_half()
            && matches!(
                &children[0].node,
                AreaNode::Tabs { terminal_context_id: identity } if identity == terminal_context_id
            )
            && matches!(&children[1].node, AreaNode::FileBar { .. })
    }

    /// Whether `terminal_context_id` names one of its Areas of Tabs, in the split tree or
    /// floating.
    #[must_use]
    pub fn holds_terminal_context(&self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        self.root.holds_terminal_context(terminal_context_id) || self.floats(terminal_context_id)
    }

    /// The File Bar's Area identity while the split tree holds it.
    #[must_use]
    pub fn docked_file_bar(&self) -> Option<&WorkbenchAreaId> {
        self.root.file_bar()
    }
}

/// Where a new Workspace's File Bar sits beside its first Area of Tabs, and the layout edge a
/// floating File Bar goes back to.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileBarSide {
    Left,
    #[default]
    Right,
}

impl FileBarSide {
    #[must_use]
    pub const fn is_right(&self) -> bool {
        matches!(self, Self::Right)
    }
}

/// A node of a Workspace's Area split tree.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AreaNode {
    /// An Area of Tabs: the Terminal Context of that name.
    Tabs {
        terminal_context_id: WorkbenchTerminalContextId,
    },
    /// The Workspace's File Bar.
    FileBar { area_id: WorkbenchAreaId },
    Split {
        children: Box<[AreaSlot; 2]>,
        orientation: PanelOrientation,
        split_id: WorkbenchAreaSplitId,
        /// The first child's share of the space both take; a window gives the File Bar the
        /// width it keeps for it instead.
        #[serde(default, skip_serializing_if = "crate::WorkbenchSplitRatio::is_half")]
        ratio: crate::WorkbenchSplitRatio,
    },
}

impl AreaNode {
    /// Takes the Area `area` out of this tree, where it is a leaf below the root: the other side
    /// of its split takes the split's place. None when the tree holds no such leaf below its root.
    pub fn take(&mut self, area: &Self) -> Option<Self> {
        let Self::Split { children, .. } = self else {
            return None;
        };
        for index in 0..2 {
            if &children[index].node == area {
                let taken = children[index].node.clone();
                *self = children[1 - index].node.clone();
                return Some(taken);
            }
            if let taken @ Some(_) = children[index].node.take(area) {
                return taken;
            }
        }
        None
    }

    /// Splits the place of this node at even shares between `area` and what stood there, `area`
    /// taking the first side, left or above, when `first`.
    pub fn dock(
        &mut self,
        area: Self,
        orientation: PanelOrientation,
        first: bool,
        split_id: WorkbenchAreaSplitId,
        slot_ids: [WorkbenchAreaSlotId; 2],
    ) {
        let standing = self.clone();
        let (first_node, second_node) = if first {
            (area, standing)
        } else {
            (standing, area)
        };
        let [first_slot_id, second_slot_id] = slot_ids;
        *self = Self::Split {
            children: Box::new([
                AreaSlot {
                    node: first_node,
                    slot_id: first_slot_id,
                },
                AreaSlot {
                    node: second_node,
                    slot_id: second_slot_id,
                },
            ]),
            orientation,
            split_id,
            ratio: crate::WorkbenchSplitRatio::default(),
        };
    }

    /// The split `split_id` of this tree with all it holds.
    pub fn split_mut(&mut self, split_id: &WorkbenchAreaSplitId) -> Option<&mut Self> {
        if matches!(self, Self::Split { split_id: identity, .. } if identity == split_id) {
            return Some(self);
        }
        let Self::Split { children, .. } = self else {
            return None;
        };
        children
            .iter_mut()
            .find_map(|child| child.node.split_mut(split_id))
    }

    /// The levels of this tree: one for an Area, one more than its deeper side for a split.
    #[must_use]
    pub fn depth(&self) -> usize {
        match self {
            Self::Tabs { .. } | Self::FileBar { .. } => 1,
            Self::Split { children, .. } => {
                1 + children
                    .iter()
                    .map(|child| child.node.depth())
                    .max()
                    .unwrap_or(0)
            }
        }
    }

    /// The share of the first of the two Areas the split `split_id` of this tree divides.
    pub fn split_ratio_mut(
        &mut self,
        split_id: &WorkbenchAreaSplitId,
    ) -> Option<&mut crate::WorkbenchSplitRatio> {
        match self.split_mut(split_id)? {
            Self::Split { ratio, .. } => Some(ratio),
            Self::Tabs { .. } | Self::FileBar { .. } => None,
        }
    }

    /// The side of the layout the leaf `area` stands on: the side the outermost split that sets
    /// Areas side by side on its path gives it, else the right. None when the tree holds no such
    /// leaf.
    #[must_use]
    pub fn side(&self, area: &Self) -> Option<FileBarSide> {
        match self {
            Self::Split {
                children,
                orientation,
                ..
            } => children.iter().enumerate().find_map(|(index, child)| {
                let side = child.node.side(area)?;
                Some(match orientation {
                    PanelOrientation::Horizontal if index == 0 => FileBarSide::Left,
                    PanelOrientation::Horizontal => FileBarSide::Right,
                    PanelOrientation::Vertical => side,
                })
            }),
            leaf => (leaf == area).then_some(FileBarSide::Right),
        }
    }

    /// Whether this tree sets the same Areas in the same splits as `other`, whatever the splits'
    /// identities and shares.
    #[must_use]
    pub fn arranged_as(&self, other: &Self) -> bool {
        match (self, other) {
            (
                Self::Split {
                    children,
                    orientation,
                    ..
                },
                Self::Split {
                    children: others,
                    orientation: other_orientation,
                    ..
                },
            ) => {
                orientation == other_orientation
                    && children
                        .iter()
                        .zip(others.iter())
                        .all(|(child, other)| child.node.arranged_as(&other.node))
            }
            (Self::Split { .. }, _) | (_, Self::Split { .. }) => false,
            (leaf, other) => leaf == other,
        }
    }

    /// Whether this tree holds the Area `area` as a leaf.
    #[must_use]
    pub fn holds(&self, area: &Self) -> bool {
        match self {
            Self::Split { children, .. } => children.iter().any(|child| child.node.holds(area)),
            leaf => leaf == area,
        }
    }

    fn file_bar(&self) -> Option<&WorkbenchAreaId> {
        match self {
            Self::Tabs { .. } => None,
            Self::FileBar { area_id } => Some(area_id),
            Self::Split { children, .. } => children.iter().find_map(|child| child.node.file_bar()),
        }
    }

    /// The leaf `area` of this tree, in its place.
    pub fn leaf_mut(&mut self, area: &Self) -> Option<&mut Self> {
        match self {
            Self::Split { children, .. } => children
                .iter_mut()
                .find_map(|child| child.node.leaf_mut(area)),
            leaf => (leaf == area).then_some(leaf),
        }
    }

    fn collect_terminal_contexts<'node>(
        &'node self,
        contexts: &mut Vec<&'node WorkbenchTerminalContextId>,
    ) {
        match self {
            Self::Tabs {
                terminal_context_id,
            } => contexts.push(terminal_context_id),
            Self::FileBar { .. } => {}
            Self::Split { children, .. } => {
                for child in children.iter() {
                    child.node.collect_terminal_contexts(contexts);
                }
            }
        }
    }

    fn holds_terminal_context(&self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        match self {
            Self::Tabs {
                terminal_context_id: identity,
            } => identity == terminal_context_id,
            Self::FileBar { .. } => false,
            Self::Split { children, .. } => children
                .iter()
                .any(|child| child.node.holds_terminal_context(terminal_context_id)),
        }
    }

    /// The first Area of Tabs of this tree in reading order.
    #[must_use]
    pub fn first_terminal_context(&self) -> Option<&WorkbenchTerminalContextId> {
        match self {
            Self::Tabs {
                terminal_context_id,
            } => Some(terminal_context_id),
            Self::FileBar { .. } => None,
            Self::Split { children, .. } => children
                .iter()
                .find_map(|child| child.node.first_terminal_context()),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AreaSlot {
    pub node: AreaNode,
    pub slot_id: WorkbenchAreaSlotId,
}

/// A floating Area.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum FloatingArea {
    Tabs {
        terminal_context_id: WorkbenchTerminalContextId,
        /// Whether a command opened it for every window to show: a window it appears in while that
        /// window runs may show it large, where one a person opened elsewhere starts as picture in
        /// picture.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        raised: bool,
    },
    FileBar {
        area_id: WorkbenchAreaId,
        /// The layout edge it goes back to; absent means the right.
        #[serde(default, skip_serializing_if = "FileBarSide::is_right")]
        side: FileBarSide,
    },
}

impl FloatingArea {
    #[must_use]
    pub const fn terminal_context_id(&self) -> Option<&WorkbenchTerminalContextId> {
        match self {
            Self::Tabs {
                terminal_context_id,
                ..
            } => Some(terminal_context_id),
            Self::FileBar { .. } => None,
        }
    }
}
