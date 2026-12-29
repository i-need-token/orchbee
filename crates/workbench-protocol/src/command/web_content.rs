//! What the web page commands name besides a page: the profile a page takes, where
//! `content.web.open` puts a new page, and where the Server placed it.

use serde::{Deserialize, Serialize};

/// A bound above the longest request that carries a page address or text for a page:
/// `content.web.open`, `content.web.update`, a Peek or a `workbench.page-operation`. Such an
/// address or text at most doubles when encoded.
pub const MAXIMUM_ENCODED_WEB_PAGE_REQUEST_BYTES: usize = 32 * 1024;

use super::{WorkbenchPanelSplitDirection, WorkbenchTabInsertIndex, deserialize_present};
use crate::{
    WebContentProfile, WorkbenchBrowserProfileId, WorkbenchPanelId, WorkbenchTabId,
    WorkbenchTemporaryProfileId, WorkbenchTerminalContextId,
};

/// The profile a command gives a page: the Default profile, a named profile of the catalog, or a
/// Temporary instance, a new blank one when no `temporaryId` names a live instance to share.
#[derive(Clone, Debug, Eq, Hash, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "lowercase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WebContentProfileChoice {
    Default {},
    Named {
        profile_id: WorkbenchBrowserProfileId,
    },
    Temporary {
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        temporary_id: Option<WorkbenchTemporaryProfileId>,
    },
}

impl WebContentProfileChoice {
    /// The choice that keeps `profile`: the same profile, or the same Temporary instance.
    #[must_use]
    pub fn of(profile: &WebContentProfile) -> Self {
        match profile {
            WebContentProfile::Default {} => Self::Default {},
            WebContentProfile::Named { profile_id } => Self::Named {
                profile_id: profile_id.clone(),
            },
            WebContentProfile::Temporary { temporary_id } => Self::Temporary {
                temporary_id: Some(temporary_id.clone()),
            },
        }
    }
}

/// Where `content.web.open` puts a new page.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchWebOpenDestination {
    /// Beside the caller's Panel, by the layout's split structure alone: for a docked caller, a
    /// new Tab of the first Area of Tabs in reading order on the right side of the nearest
    /// left-right split that has the caller's Area on its left, else a new Area right of the
    /// caller's; for a floating caller, a split right of its Panel when nothing is there yet, else
    /// a new Tab after its Tab in that float. When the Server refuses the new Area or the split,
    /// a new Tab after the caller's.
    Beside {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    },
    /// A new Panel on the side `direction` of the Panel `panel_id`, as a content moved there.
    Split {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        direction: WorkbenchPanelSplitDirection,
    },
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
    /// A new Tab at the end of the Workspace's floating window, which opens for it when there is
    /// none.
    Float {
        /// Whether a window that opens is one a command asked for, which every window may show large
        /// from the start.
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        raised: bool,
    },
}

/// Where the Server put a new page.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WebContentPlacement {
    /// A new Tab of an existing Area of Tabs, which no window switches to for an Agent.
    NewTab,
    /// A new Area of Tabs beside the caller's.
    NewArea,
    /// A new Panel split off the caller's, or off the one the command names.
    Split,
    /// A new Tab of the Workspace's floating window.
    Float,
}

/// Why a `beside` page became a new Tab after the caller's instead.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WebContentPlacementFallback {
    /// The Workspace's layout takes no further Area there.
    AreaLimit,
    /// The caller's Tab takes no further split there.
    SplitLimit,
}

impl super::WorkbenchAction {
    /// Whether the action is a web page or browser profile command, which only a Client whose
    /// handshake answer lists `workbench-web-pages` sends.
    #[must_use]
    pub const fn names_web_pages(&self) -> bool {
        matches!(
            self,
            Self::WebContentOpen { .. }
                | Self::WebContentUpdate { .. }
                | Self::WebContentSetMachine { .. }
                | Self::WebContentSetProfile { .. }
                | Self::BrowserProfileCreate { .. }
                | Self::BrowserProfileDelete { .. }
                | Self::BrowserProfileDeleteComplete { .. }
        )
    }
}

impl super::WorkbenchAction {
    /// Whether the action names a page that shows a file, which only a Client whose handshake
    /// answer lists `workbench-local-pages` sends.
    #[must_use]
    pub fn names_local_pages(&self) -> bool {
        match self {
            Self::WebContentOpen { file_url, .. } | Self::WebContentUpdate { file_url, .. } => {
                file_url.is_some()
            }
            Self::TabCreateLayout { layout, .. } => layout.root().holds_local_page(),
            Self::WorkspaceReplaceLayout { layout, .. } => layout.holds_local_page(),
            _ => false,
        }
    }
}

impl super::WorkbenchRejectionReason {
    /// Whether only a Client whose handshake answer lists `workbench-web-pages` reads the reason.
    #[must_use]
    pub const fn names_web_pages(self) -> bool {
        matches!(
            self,
            Self::PageUnsaved
                | Self::ProfileUnavailable
                | Self::ProfileInUse
                | Self::ProfileNameTaken
                | Self::UrlInvalid
                | Self::AgentPagesDisabled
        )
    }
}

impl super::WorkbenchRequest {
    /// Whether only a Client whose handshake answer lists `workbench-web-pages` sends the request:
    /// a page registry read, a page operation, the page host channel, a page command or a Peek.
    #[must_use]
    pub fn names_web_pages(&self) -> bool {
        match self {
            Self::Pages(_) | Self::PageOperation(_) | Self::PageHost(_) => true,
            Self::Command(command) => command.action.names_web_pages(),
            Self::ClientView(request) => request.action.names_web_pages(),
            _ => false,
        }
    }

    /// Whether only a Client whose handshake answer lists `workbench-local-pages` sends the
    /// request: a command naming a page that shows a file, or a navigation to one.
    #[must_use]
    pub fn names_local_pages(&self) -> bool {
        match self {
            Self::Command(command) => command.action.names_local_pages(),
            Self::PageOperation(request) => request.operation.names_local_pages(),
            _ => false,
        }
    }
}
