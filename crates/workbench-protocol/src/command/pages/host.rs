//! The Session's page host: the one Desktop process that runs the Session's pages. It attaches with
//! a State stream of its inbox, the operations, unloads and reloads the Server hands it, the
//! profiles it clears and whether Agents may use pages, and reports each page's state, each
//! operation's outcome, each unload and reload, and each Peek page a window opens, shows or
//! closes.

use std::num::NonZeroU32;

use serde::{Deserialize, Serialize};

use super::super::json_fields::deserialize_present;
use super::operation::{
    MAXIMUM_PAGE_TIMEOUT_MS, PageOperation, PageOperationOutcome, PageRaised, validate_raised,
};
use super::{MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES, PageOperator, PageState};
use crate::{
    ContractError, MAXIMUM_BROWSER_PROFILES, ProtocolVersion, SessionId, WebContentOpener,
    WebContentProfile, WebContentProfileChoice, WebContentTitle, WebContentUrl,
    WorkbenchBrowserProfileId, WorkbenchClientId, WorkbenchContentId, WorkbenchPlacement,
    WorkbenchRequestId, WorkbenchRevision,
};

/// The most operations an inbox holds: one at a time per page, for this many pages at once.
pub const MAXIMUM_PAGE_HOST_OPERATIONS: usize = 64;
/// The most unloads an inbox holds.
pub const MAXIMUM_PAGE_HOST_UNLOADS: usize = 64;
/// The most reloads an inbox holds.
pub const MAXIMUM_PAGE_HOST_RELOADS: usize = 64;
/// A bound above the longest `workbench.page-host` request: an answer carrying the longest
/// operation outcome, with its envelope.
pub const MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES: usize =
    MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES + 1024;
/// A bound above the longest `workbench.page-host.result`: an inbox with its most operations,
/// unloads and reloads, each operation at the request bound.
pub const MAXIMUM_ENCODED_PAGE_HOST_RESULT_BYTES: usize = 2 * 1024 * 1024;

/// Why the page host leaves.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageHostDeparture {
    /// Its Desktop shows another Session now, and runs on.
    SessionSwitched,
    /// Its Desktop quits.
    Quitting,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageHostAction {
    /// Become the Session's page host; opens a State stream of its inbox. The Desktop names its
    /// main process, whose life tells the Server whether that Desktop still runs after it leaves.
    Attach {
        desktop_process_id: NonZeroU32,
    },
    /// The page's state now.
    Report {
        content_id: WorkbenchContentId,
        state: PageState,
        confirms_leaving: bool,
        debug_connection: bool,
    },
    /// How an operation of the inbox ended, and what the page raised while it ran.
    Answer {
        operation_id: WorkbenchRequestId,
        outcome: PageOperationOutcome,
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        raised: Vec<PageRaised>,
    },
    /// Whether the page of an unload of the inbox unloaded; one that asks before it is left stays.
    Unloaded {
        unload_id: WorkbenchRequestId,
        unloaded: bool,
    },
    /// The page of a reload of the inbox loads again, or is gone.
    Reloaded {
        reload_id: WorkbenchRequestId,
    },
    /// A window opened a Peek page, which the Server names.
    RegisterPeek {
        client_id: WorkbenchClientId,
        url: WebContentUrl,
        machine: WorkbenchPlacement,
        profile: WebContentProfileChoice,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        opener: Option<WebContentOpener>,
    },
    /// What a window's Peek page shows now: an absent field is unchanged, and one is present.
    UpdatePeek {
        content_id: WorkbenchContentId,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        url: Option<WebContentUrl>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        title: Option<WebContentTitle>,
    },
    /// A window's Peek page closed.
    EndPeek {
        content_id: WorkbenchContentId,
    },
    Detach {
        reason: PageHostDeparture,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageHostRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub action: PageHostAction,
}

impl PageHostRequest {
    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.action {
            PageHostAction::Answer {
                outcome, raised, ..
            } => {
                validate_raised(raised)?;
                outcome.validate()
            }
            PageHostAction::UpdatePeek {
                url: None,
                title: None,
                ..
            } => Err(ContractError::InvalidDocument),
            _ => Ok(()),
        }
    }
}

/// An operation the page host runs for `operator`.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageHostOperation {
    pub operation_id: WorkbenchRequestId,
    pub content_id: WorkbenchContentId,
    pub operator: PageOperator,
    /// What remained of the request's timeout when the Server handed the operation over, which
    /// bounds every wait the page host runs for it.
    pub timeout_ms: u32,
    pub operation: PageOperation,
}

/// A page the Server is about to close or load again elsewhere: the page host runs its leave
/// check and unloads it unless it asks before it is left.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageHostUnload {
    pub unload_id: WorkbenchRequestId,
    pub content_id: WorkbenchContentId,
}

/// A page whose unload ran for a close or a move that did not happen after all: the page host
/// loads it again.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageHostReload {
    pub reload_id: WorkbenchRequestId,
    pub content_id: WorkbenchContentId,
}

/// What the Server hands the page host now; an entry leaves once answered, or once the Server
/// gave up on it. An operation that leaves unanswered is withdrawn, and the page host stops it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageHostInbox {
    /// Starts at 1 and advances on each change of the inbox.
    pub revision: WorkbenchRevision,
    pub operations: Vec<PageHostOperation>,
    pub unloads: Vec<PageHostUnload>,
    pub reloads: Vec<PageHostReload>,
    /// The named profiles being deleted, each once: the page host clears each one's logins on
    /// every machine, then sends `browser-profile.delete-complete`, after which the profile leaves
    /// the catalog and this list. A page host that attaches meanwhile clears them too.
    pub profile_clears: Vec<WorkbenchBrowserProfileId>,
    /// Whether `agents.web_pages` lets Agents use pages: while it is off, the page host closes
    /// every debug connection and opens none.
    pub agent_pages: bool,
}

impl PageHostInbox {
    pub fn validate(&self) -> Result<(), ContractError> {
        let mut operations = self
            .operations
            .iter()
            .map(|operation| &operation.operation_id)
            .collect::<Vec<_>>();
        operations.sort_unstable();
        operations.dedup();
        let mut unloads = self
            .unloads
            .iter()
            .map(|unload| &unload.unload_id)
            .collect::<Vec<_>>();
        unloads.sort_unstable();
        unloads.dedup();
        let mut reloads = self
            .reloads
            .iter()
            .map(|reload| &reload.reload_id)
            .collect::<Vec<_>>();
        reloads.sort_unstable();
        reloads.dedup();
        let mut profile_clears = self.profile_clears.iter().collect::<Vec<_>>();
        profile_clears.sort_unstable();
        profile_clears.dedup();
        for operation in &self.operations {
            if !(1..=MAXIMUM_PAGE_TIMEOUT_MS).contains(&operation.timeout_ms) {
                return Err(ContractError::InvalidDocument);
            }
            operation.operation.validate()?;
        }
        if self.revision.value() == 0
            || self.operations.len() > MAXIMUM_PAGE_HOST_OPERATIONS
            || self.unloads.len() > MAXIMUM_PAGE_HOST_UNLOADS
            || self.reloads.len() > MAXIMUM_PAGE_HOST_RELOADS
            || operations.len() != self.operations.len()
            || unloads.len() != self.unloads.len()
            || reloads.len() != self.reloads.len()
            || self.profile_clears.len() > MAXIMUM_BROWSER_PROFILES
            || profile_clears.len() != self.profile_clears.len()
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(())
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PageHostFailure {
    Denied,
    Unavailable,
    /// Another Desktop process is the Session's page host.
    Busy,
    /// This connection is not the Session's page host.
    NotAttached,
    /// No live page has that identity.
    ContentUnavailable,
    /// The inbox holds no such operation or unload any longer.
    EntryUnavailable,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum PageHostOutcome {
    Attached {
        inbox: PageHostInbox,
    },
    Accepted {},
    /// The Peek page's identity, and the profile it took: a new Temporary instance gets its own.
    PeekRegistered {
        content_id: WorkbenchContentId,
        profile: WebContentProfile,
    },
    Failed {
        reason: PageHostFailure,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageHostResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub outcome: PageHostOutcome,
}

impl PageHostResult {
    #[must_use]
    pub fn answers(&self, request: &PageHostRequest) -> bool {
        self.request_id == request.request_id
            && self.session_id == request.session_id
            && (matches!(self.outcome, PageHostOutcome::Failed { .. })
                || match &request.action {
                    PageHostAction::Attach { .. } => {
                        matches!(self.outcome, PageHostOutcome::Attached { .. })
                    }
                    PageHostAction::RegisterPeek { .. } => {
                        matches!(self.outcome, PageHostOutcome::PeekRegistered { .. })
                    }
                    PageHostAction::Report { .. }
                    | PageHostAction::Answer { .. }
                    | PageHostAction::Unloaded { .. }
                    | PageHostAction::Reloaded { .. }
                    | PageHostAction::UpdatePeek { .. }
                    | PageHostAction::EndPeek { .. }
                    | PageHostAction::Detach { .. } => {
                        matches!(self.outcome, PageHostOutcome::Accepted {})
                    }
                })
    }

    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.outcome {
            PageHostOutcome::Attached { inbox } => inbox.validate(),
            _ => Ok(()),
        }
    }
}
