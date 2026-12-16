//! The Areas of Tabs of the current Workspace that its layout splits, as this window lays them out:
//! the shared split tree without the File Bar, whose space goes to its neighbor because the
//! terminal client draws no File Bar.

use orchbee_workbench_protocol::{
    AreaNode, PanelOrientation, WorkbenchAreaSplitId, WorkbenchSplitRatio,
    WorkbenchTerminalContextId,
};

use super::{ClientContextLocation, ClientContextTabs};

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
