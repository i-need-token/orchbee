//! Defines a Workspace's layout: the Areas it splits into and those that float. An Area of Tabs is
//! a Terminal Context, which names it; the File Bar is the Workspace's one other Area.

use serde::{Deserialize, Serialize};

use super::PanelOrientation;
use crate::identity::{
    WorkbenchAreaId, WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkbenchTerminalContextId,
};

/// The Areas of a Workspace: the split tree in its layout and the floating Areas, which a window
/// shows above that tree. Every Terminal Context of the Workspace and its File Bar appear exactly
/// once, and the tree holds at least one Area of Tabs.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceLayout {
    /// The floating Areas, oldest first.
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

    fn first_terminal_context(&self) -> Option<&WorkbenchTerminalContextId> {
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
            } => Some(terminal_context_id),
            Self::FileBar { .. } => None,
        }
    }
}
