//! Where `content.move` and `content.file.open` put a Panel content: an existing Panel at an
//! insertion boundary, a new Panel, a new Tab, or a new floating Area of the Workspace.

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

use super::{
    Binary64SafeInteger, WorkbenchLabel, WorkbenchPanelSplitDirection, WorkbenchTabInsertIndex,
    deserialize_present,
};
use crate::{
    ContractError, MAXIMUM_CONTENTS_PER_PANEL, WorkbenchPanelId, WorkbenchTabId,
    WorkbenchTerminalContextId,
};

/// A zero-based insertion boundary among a Panel's contents in their current order. The syntactic
/// bound admits the end of a full Panel; the authority checks the Panel's own count.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorkbenchContentIndex(usize);

impl WorkbenchContentIndex {
    /// # Errors
    /// Rejects a boundary past the end of a full Panel.
    pub fn new(value: usize) -> Result<Self, ContractError> {
        if value > MAXIMUM_CONTENTS_PER_PANEL {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value))
    }

    #[must_use]
    pub const fn value(self) -> usize {
        self.0
    }
}

impl Serialize for WorkbenchContentIndex {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_u64(self.0 as u64)
    }
}

impl<'de> Deserialize<'de> for WorkbenchContentIndex {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Binary64SafeInteger::deserialize(deserializer)?;
        let value = usize::try_from(value.0).map_err(de::Error::custom)?;
        Self::new(value).map_err(de::Error::custom)
    }
}

/// Where `content.move` puts a content. An omitted Terminal Context is the source's.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchContentMoveDestination {
    /// An existing Panel, at `index` or at its end; within its own Panel the content reorders.
    Panel {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        terminal_context_id: Option<WorkbenchTerminalContextId>,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        index: Option<WorkbenchContentIndex>,
    },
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
    /// A new floating Area of the source Workspace, holding one Tab with one Panel.
    Float {},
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
    /// An existing Panel of the Workspace, at `index` or at its end.
    Panel {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        index: Option<WorkbenchContentIndex>,
    },
    /// A new floating Area of the Workspace, holding one Tab with one Panel.
    Float {},
}
