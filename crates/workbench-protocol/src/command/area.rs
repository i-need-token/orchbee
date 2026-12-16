//! Where `tab.relocate` and `area.relocate` put Tabs and Areas: another Area of Tabs, a new Area
//! docked beside an Area or at the layout's edge, a new floating Area, or back into the layout.

use serde::{Deserialize, Serialize};

use super::{WorkbenchPanelSplitDirection, WorkbenchTabInsertIndex, deserialize_present};
use crate::WorkbenchTerminalContextId;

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
    /// A new floating Area of the source's Workspace.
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
    /// Floating; a File Bar remembers the side it came from.
    Float {},
    /// Back into the layout from floating: an Area of Tabs as the rightmost docked one, at about a
    /// third of the layout's width and left of a File Bar at the right edge; the File Bar at the
    /// edge of the side it remembers.
    Layout {},
}
