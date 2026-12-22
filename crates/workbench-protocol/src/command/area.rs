//! Where `tab.relocate` and `area.relocate` put Tabs and Areas: another Area of Tabs, a new Area
//! docked beside an Area or at the layout's edge, the floating window, or back into the layout.

use serde::{Deserialize, Serialize};

use super::{WorkbenchPanelSplitDirection, WorkbenchTabInsertIndex, deserialize_present};
use crate::{WorkbenchAreaSplitId, WorkbenchTerminalContextId};

/// One Area of a Workspace: an Area of Tabs by its Terminal Context, or the Workspace's one File
/// Bar, which a Workspace without a layout also has.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchAreaReference {
    Tabs {
        terminal_context_id: WorkbenchTerminalContextId,
    },
    FileBar {},
}

/// Where `tab.relocate` puts one Tab or one Tab Group.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchTabRelocateDestination {
    /// Another Area of Tabs, of any Workspace, at the boundary `index` among its Tabs or at its
    /// end.
    Area {
        terminal_context_id: WorkbenchTerminalContextId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        index: Option<WorkbenchTabInsertIndex>,
    },
    /// A new Area of Tabs of the source's Workspace, on the `direction` side of the docked
    /// `target`, whose space it halves, or along the layout's edge without one.
    NewArea {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        target: Option<WorkbenchAreaReference>,
        direction: WorkbenchPanelSplitDirection,
    },
    /// The floating window of the source's Workspace, at the end of its Tabs, which opens for them
    /// when there is none.
    Float {},
}

/// Where `area.relocate` puts an Area of its Workspace.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchAreaRelocateDestination {
    /// Docked on the `direction` side of another docked `target`, whose space it halves, or along
    /// the layout's edge without one; a docked Area leaves its place first.
    Edge {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        target: Option<WorkbenchAreaReference>,
        direction: WorkbenchPanelSplitDirection,
    },
    /// Docked on the `direction` side of all that the layout's split `split_id` holds, whose space
    /// it halves; a docked Area leaves its place first, which must leave that split.
    SplitEdge {
        split_id: WorkbenchAreaSplitId,
        direction: WorkbenchPanelSplitDirection,
    },
    /// An Area of Tabs as the Workspace's floating window, or its Tabs at the end of the one there
    /// is. The File Bar never floats.
    Float {},
    /// The floating window back into the layout, as the rightmost docked Area of Tabs, at about a
    /// third of the layout's width and left of a File Bar at the right edge.
    Layout {},
}
