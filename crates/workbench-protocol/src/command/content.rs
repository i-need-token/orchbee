//! Where `content.move` and `content.file.open` put a content: a new Panel beside another, a new
//! Tab of an Area, or the Workspace's floating window. No Panel stacks contents, so none goes into
//! an existing Panel.

use serde::{Deserialize, Serialize};

use super::{
    WorkbenchLabel, WorkbenchPanelSplitDirection, WorkbenchTabInsertIndex, deserialize_present,
};
use crate::{WorkbenchPanelId, WorkbenchTabId, WorkbenchTerminalContextId};

/// Where `content.move` puts a content. An omitted Terminal Context is the source's.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchContentMoveDestination {
    /// A new Panel beside `target_panel_id`, or beside the whole Tab without one.
    Split {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        terminal_context_id: Option<WorkbenchTerminalContextId>,
        tab_id: WorkbenchTabId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        target_panel_id: Option<WorkbenchPanelId>,
        direction: WorkbenchPanelSplitDirection,
    },
    /// A new Tab of the Terminal Context, at `index` or at its end.
    NewTab {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        terminal_context_id: Option<WorkbenchTerminalContextId>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        label: Option<WorkbenchLabel>,
        /// The new Tab's place, a boundary among the Area's Tabs before the move that counts a
        /// source Tab the move closes; absent appends. Sent only to a Server that lists
        /// `workbench-areas`.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        index: Option<WorkbenchTabInsertIndex>,
    },
    /// A new Tab at the end of the source Workspace's floating window, which opens for it when there
    /// is none.
    Float {
        /// Whether a window that opens is one a command asked for, which every window may show large
        /// from the start.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        raised: bool,
    },
}

/// Where `content.file.open` puts a new file content.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchFileOpenDestination {
    /// A new Tab of an Area of Tabs of the Workspace, docked or floating, at the boundary `index`
    /// among its Tabs, which a window sends as the one after its current Tab there, or at its end.
    NewTab {
        terminal_context_id: WorkbenchTerminalContextId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        index: Option<WorkbenchTabInsertIndex>,
    },
    /// A new Panel on the `direction` side of the Panel `panel_id` of the Tab `tab_id`, in an Area of
    /// Tabs of the Workspace, docked or floating. Sent only to a Server that lists
    /// `file-content-split`.
    Split {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        direction: WorkbenchPanelSplitDirection,
    },
    /// A new Tab at the end of the Workspace's floating window, which opens for it when there is
    /// none.
    Float {},
}
