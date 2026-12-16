//! One window's view of one Workspace, read from the Client that draws it: the Tab each Area of
//! Tabs shows, where the keys are and how the window lays its Areas out, beside the shared layout
//! every Client reads from the snapshot. What the window has not worked out reads unknown.
use super::{
    client_layout::MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES,
    client_view::ClientViewObservation,
    json_fields::{deserialize_nullable, deserialize_present},
};
use crate::{
    ContractError, MAXIMUM_AREAS_PER_WORKSPACE, TerminalPresentationId, WorkbenchPanelId,
    WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

/// The most terminal Panels of one Area's shown Tab that a view names.
pub const MAXIMUM_CLIENT_SHOWN_TERMINALS: usize = 256;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientWorkspaceView {
    pub workspace_id: WorkbenchWorkspaceId,
    /// The Workbench revision the window drew this view from.
    pub workbench_revision: WorkbenchRevision,
    /// Whether the window shows this Workspace now. A window that does not names no Area.
    pub shown: bool,
    /// The window's size; null where the window has not measured it.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub window: Option<ClientWindowSize>,
    pub focus: ClientWorkspaceFocus,
    /// The Areas of Tabs of the Workspace, docked then floating, in layout order.
    pub areas: Vec<ClientAreaView>,
    pub file_bar: ClientFileBarView,
    pub peek: ClientPeekView,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientWindowSize {
    pub width: u32,
    pub height: u32,
    pub unit: ClientWindowUnit,
}

/// The unit of a window's size and of the places within it: a Desktop window's CSS pixels or a
/// TUI's character cells.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientWindowUnit {
    Pixel,
    Cell,
}

/// Where the window's keys are within the Workspace.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ClientWorkspaceFocus {
    Area {
        terminal_context_id: WorkbenchTerminalContextId,
    },
    FileBar {},
    /// No Area has the keys, as in a Workspace the window does not show.
    None {},
    Unknown {},
}

/// How much of an Area the window lets a person see: drawn in full; drawn under an expanded
/// floating window, the Peek or an opened folded Area; folded to its name for want of room; not
/// drawn at all, as behind another Area the window maximizes.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientAreaVisibility {
    Visible,
    Covered,
    Folded,
    Hidden,
    Unknown,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientAreaView {
    pub terminal_context_id: WorkbenchTerminalContextId,
    /// The Tab the window shows in this Area; null for an Area without Tabs.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub shown_tab_id: Option<WorkbenchTabId>,
    pub visibility: ClientAreaVisibility,
    /// Whether the window shows this Area over the Workspace's whole layout; null where unknown.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub maximized: Option<bool>,
    /// The Panel of the shown Tab that has this Area's focus; null for none.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub focused_panel_id: Option<WorkbenchPanelId>,
    /// The Panel the window maximizes within the shown Tab; null for none.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub maximized_panel_id: Option<WorkbenchPanelId>,
    /// The terminal Panels of the shown Tab the window names, with the terminal each shows.
    pub terminals: Vec<ClientShownTerminal>,
    /// How the window shows a floating Area; absent for a docked Area.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub floating: Option<ClientFloatingView>,
}

/// The terminal a terminal Panel shows in this window: its main terminal or one of its child
/// terminals.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientShownTerminal {
    pub panel_id: WorkbenchPanelId,
    pub presentation_id: TerminalPresentationId,
    /// Whether this window holds the terminal's input and size; null where unknown.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub holds_input: Option<bool>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientFloatingView {
    pub mode: ClientFloatingMode,
    /// Where the floating window sits in the window, in the window's unit; null where unknown.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub bounds: Option<ClientWindowBounds>,
    /// Its place among the Workspace's floating windows, 0 lowest; null where unknown.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub stack: Option<u16>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientFloatingMode {
    Normal,
    Expanded,
    PictureInPicture,
    Unknown,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientWindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ClientFileBarView {
    pub visibility: ClientAreaVisibility,
    pub view: ClientFileBarPane,
    /// The terminal whose place the File Bar follows; null for none or unknown.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub follows_presentation_id: Option<TerminalPresentationId>,
    /// How the window shows the File Bar while it floats; absent while it is docked.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub floating: Option<ClientFloatingView>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ClientFileBarPane {
    Explorer,
    Search,
    SourceControl,
    Unknown,
}

/// The Peek the window shows over this Workspace.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "state",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ClientPeekView {
    None {},
    Unknown {},
}

impl ClientWorkspaceView {
    pub fn validate(&self) -> Result<(), ContractError> {
        let areas = self
            .areas
            .iter()
            .map(|area| &area.terminal_context_id)
            .collect::<BTreeSet<_>>();
        let focus = match &self.focus {
            ClientWorkspaceFocus::Area {
                terminal_context_id,
            } => areas.contains(terminal_context_id),
            ClientWorkspaceFocus::FileBar {} => self.shown,
            ClientWorkspaceFocus::None {} | ClientWorkspaceFocus::Unknown {} => true,
        };
        if self.areas.len() > MAXIMUM_AREAS_PER_WORKSPACE
            || areas.len() != self.areas.len()
            || (!self.shown && !self.areas.is_empty())
            || !focus
            || self.areas.iter().any(|area| !area.valid())
            || !self.file_bar.floating.is_none_or(ClientFloatingView::valid)
            || serde_json::to_vec(self)
                .map_err(|_| ContractError::InvalidDocument)?
                .len()
                > MAXIMUM_ENCODED_CLIENT_LAYOUT_BYTES
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(())
    }

    /// Whether this answers a read of `workspace_id` made at `minimum` in the view the Client
    /// answered in, whose selected Area shows the selected Tab.
    #[must_use]
    pub fn answers(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
        view: &ClientViewObservation,
        minimum: WorkbenchRevision,
    ) -> bool {
        self.validate().is_ok()
            && self.workspace_id == *workspace_id
            && self.workbench_revision >= minimum
            && self.workbench_revision >= view.workbench_revision
            && view.selection.as_ref().is_none_or(|selection| {
                self.areas
                    .iter()
                    .find(|area| area.terminal_context_id == selection.terminal_context_id)
                    .is_none_or(|area| area.shown_tab_id == selection.tab_id)
            })
    }
}

impl ClientAreaView {
    fn valid(&self) -> bool {
        let panels = self
            .terminals
            .iter()
            .map(|terminal| &terminal.panel_id)
            .collect::<BTreeSet<_>>();
        panels.len() == self.terminals.len()
            && self.terminals.len() <= MAXIMUM_CLIENT_SHOWN_TERMINALS
            && (self.shown_tab_id.is_some()
                || (self.focused_panel_id.is_none()
                    && self.maximized_panel_id.is_none()
                    && self.terminals.is_empty()))
            && self.floating.is_none_or(ClientFloatingView::valid)
    }
}

impl ClientFloatingView {
    fn valid(self) -> bool {
        self.bounds
            .is_none_or(|bounds| bounds.width > 0 && bounds.height > 0)
    }
}
