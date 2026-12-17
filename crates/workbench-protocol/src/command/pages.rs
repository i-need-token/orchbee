//! The Session's live web pages, which the Server keeps and never stores: each page's load state,
//! whether it asks before it is left, who operates it and whether a debug connection is open, and
//! the pages Desktop windows show as their Peek. A Client opens the read as a State stream, whose
//! first frame is the registry and which sends one frame per later revision. The operations a
//! Client runs on a page and the page host's own channel live in the submodules.

mod host;
mod operation;

use std::{fmt, num::NonZeroU64};

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

use super::json_fields::deserialize_present;
use crate::{
    ContractError, ProtocolVersion, SessionId, TerminalPresentationId, WebContentOpener,
    WebContentProfile, WebContentTitle, WebContentUrl, WorkbenchClientId, WorkbenchContentId,
    WorkbenchMachineId, WorkbenchPlacement, WorkbenchRequestId, WorkbenchRevision,
};

pub use host::{
    MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES, MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES,
    MAXIMUM_PAGE_HOST_OPERATIONS, MAXIMUM_PAGE_HOST_RELOADS, MAXIMUM_PAGE_HOST_UNLOADS,
    PageHostAction, PageHostDeparture, PageHostFailure, PageHostInbox, PageHostOperation,
    PageHostOutcome, PageHostReload, PageHostRequest, PageHostResult, PageHostUnload,
};
pub use operation::{
    MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES, MAXIMUM_PAGE_CONSOLE_ENTRIES,
    MAXIMUM_PAGE_CONSOLE_TEXT_BYTES, MAXIMUM_PAGE_DIALOG_MESSAGE_BYTES,
    MAXIMUM_PAGE_INPUT_TEXT_BYTES, MAXIMUM_PAGE_RAISED, MAXIMUM_PAGE_READ_BYTES,
    MAXIMUM_PAGE_SCREENSHOT_BYTES, MAXIMUM_PAGE_SELECT_VALUES, MAXIMUM_PAGE_TIMEOUT_MS, PageCaller,
    PageConsoleEntry, PageConsoleLevel, PageDebugEndpoint, PageDebugToken, PageDialogAnswer,
    PageDialogKind, PageElement, PageElementCause, PageImageType, PageInput, PageInputText,
    PageKey, PageNavigation, PageOperation, PageOperationFailure, PageOperationOutcome,
    PageOperationRequest, PageOperationResult, PageRaised, PageReadSource, PageReadText,
    PageScrollDirection, PageWaitCondition,
};

/// The most pages a registry lists: a Session holds no more, its Peek pages included.
pub const MAXIMUM_REGISTERED_PAGES: usize = 1024;
/// The most Peek pages a registry lists: one per Desktop window.
pub const MAXIMUM_PEEK_PAGES: usize = 64;
/// The most bytes of an operator's name.
pub const MAXIMUM_PAGE_OPERATOR_NAME_BYTES: usize = 128;
/// A bound above the longest `workbench.pages.result`: [`MAXIMUM_REGISTERED_PAGES`] pages, each
/// with an operator whose name is at its longest, [`MAXIMUM_PEEK_PAGES`] of them Peek pages whose
/// address and title are at their longest encoding.
pub const MAXIMUM_ENCODED_PAGES_RESULT_BYTES: usize = 4 * 1024 * 1024;

/// One load of a page, which every load, reload and new instance of the page replaces; the
/// element references an operator reads bind to it. Canonical nonzero decimal text.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct PageLoadId(NonZeroU64);

impl PageLoadId {
    #[must_use]
    pub const fn new(value: NonZeroU64) -> Self {
        Self(value)
    }

    #[must_use]
    pub const fn value(self) -> u64 {
        self.0.get()
    }
}

impl fmt::Display for PageLoadId {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}", self.0)
    }
}

impl Serialize for PageLoadId {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

impl<'de> Deserialize<'de> for PageLoadId {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        WorkbenchRevision::parse(&value)
            .ok()
            .and_then(|revision| NonZeroU64::new(revision.value()))
            .map(Self)
            .ok_or_else(|| de::Error::custom("a page load is canonical nonzero decimal text"))
    }
}

/// Where a page stands: one state at a time, each load named by its own [`PageLoadId`].
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageState {
    /// In the layout and not loaded: no window shows it yet, and it loads once one does.
    Placed {},
    /// No Desktop shows the Session, so nothing can load it.
    WaitingForDesktop {},
    Loading {
        load_id: PageLoadId,
    },
    /// Loaded, so operations reach it.
    Ready {
        load_id: PageLoadId,
    },
    /// The page shows a failure in place of the site; `load_id` names the load that failed, when
    /// one started.
    Failed {
        reason: PageFailure,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        load_id: Option<PageLoadId>,
    },
    /// The page closed itself; it stays in the layout, and loads again once a person or an
    /// operation loads it.
    Closed {},
}

impl PageState {
    /// The load this state names, if any.
    #[must_use]
    pub const fn load_id(&self) -> Option<PageLoadId> {
        match self {
            Self::Placed {} | Self::WaitingForDesktop {} | Self::Closed {} => None,
            Self::Loading { load_id } | Self::Ready { load_id } => Some(*load_id),
            Self::Failed { load_id, .. } => *load_id,
        }
    }
}

/// Why a page shows a failure.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageFailure {
    /// Its address did not answer from its machine.
    Unreachable,
    /// Its machine is not connected.
    MachineDisconnected,
    /// The site's certificate is not trusted, and only a person may go on.
    Certificate,
    /// The page's process ended.
    Crashed,
    /// The page stopped responding.
    Unresponsive,
}

/// What operates a page now: a terminal of the Session, named by its Agent or else by its own
/// name, or a program outside Orchbee's terminals.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageOperator {
    Terminal {
        presentation_id: TerminalPresentationId,
        name: PageOperatorName,
        /// The remote machine the terminal runs on, whose programs reach this computer only
        /// through a port of that machine; none for this computer.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        machine: Option<WorkbenchMachineId>,
    },
    External {},
}

/// An operator's name as the Session shows it: 1 to [`MAXIMUM_PAGE_OPERATOR_NAME_BYTES`] bytes
/// without control characters or line breaks, neither starting nor ending with whitespace, as a
/// browser profile's name.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct PageOperatorName(String);

impl PageOperatorName {
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        let surrounded = |character: Option<char>| {
            character.is_some_and(|character| character.is_whitespace() || character == '\u{feff}')
        };
        if value.is_empty()
            || value.len() > MAXIMUM_PAGE_OPERATOR_NAME_BYTES
            || value.chars().any(|character| {
                character.is_control() || matches!(character, '\u{2028}' | '\u{2029}')
            })
            || surrounded(value.chars().next())
            || surrounded(value.chars().next_back())
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl Serialize for PageOperatorName {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for PageOperatorName {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(|_| de::Error::custom("invalid page operator name"))
    }
}

/// Whether a Desktop shows the Session, which pages need to load and to be operated.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DesktopPresence {
    Running,
    NotRunning,
    /// The Desktop that showed the Session switched to another one, and runs on.
    Elsewhere,
}

/// A page a Desktop window shows as its Peek, which no Workspace holds.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PeekPage {
    /// The window that shows it.
    pub client_id: WorkbenchClientId,
    pub machine: WorkbenchPlacement,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub opener: Option<WebContentOpener>,
    pub profile: WebContentProfile,
    pub title: WebContentTitle,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub url: Option<WebContentUrl>,
}

/// One live page: a page of a Workspace, or, with `peek`, a Desktop window's Peek page.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RegisteredPage {
    pub content_id: WorkbenchContentId,
    /// Whether the page asks before it is left, so closing or reloading it waits for a person.
    pub confirms_leaving: bool,
    /// Whether a debug connection to it is open.
    pub debug_connection: bool,
    /// What operates it, until a few seconds after its last operation.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub operator: Option<PageOperator>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub peek: Option<PeekPage>,
    pub state: PageState,
}

/// The Session's live pages, in content identity order, each once.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageRegistry {
    /// Starts at 1 and advances on each change of the registry.
    pub revision: WorkbenchRevision,
    pub desktop: DesktopPresence,
    pub pages: Vec<RegisteredPage>,
}

impl PageRegistry {
    pub fn validate(&self) -> Result<(), ContractError> {
        let peeks = self.pages.iter().filter(|page| page.peek.is_some()).count();
        if self.revision.value() == 0
            || self.pages.len() > MAXIMUM_REGISTERED_PAGES
            || peeks > MAXIMUM_PEEK_PAGES
            || !self
                .pages
                .windows(2)
                .all(|pair| pair[0].content_id < pair[1].content_id)
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(())
    }
}

/// Reads the registry; the request names only the Session.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PagesRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PagesFailure {
    /// The setting that lets Agents use web pages is off, and the request came through the Session
    /// API rather than from a window.
    AgentPagesDisabled,
    Denied,
    Unavailable,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PagesOutcome {
    Current { registry: PageRegistry },
    Failed { reason: PagesFailure },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PagesResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub outcome: PagesOutcome,
}

impl PagesResult {
    #[must_use]
    pub fn answers(&self, request: &PagesRequest) -> bool {
        self.request_id == request.request_id && self.session_id == request.session_id
    }

    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.outcome {
            PagesOutcome::Current { registry } => registry.validate(),
            PagesOutcome::Failed { .. } => Ok(()),
        }
    }
}
