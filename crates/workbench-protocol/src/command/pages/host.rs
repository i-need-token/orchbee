//! The Session's page host: the one Desktop process that runs the Session's pages. It attaches with
//! a State stream of its inbox, the operations and unloads the Server hands it, and reports each
//! page's state, each operation's outcome, each unload and each Peek page a window opens or closes.

use serde::{Deserialize, Serialize};

use super::super::json_fields::deserialize_present;
use super::operation::{PageOperation, PageOperationOutcome};
use super::{MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES, PageOperator, PageState};
use crate::{
    ContractError, ProtocolVersion, SessionId, WebContentOpener, WebContentProfile,
    WebContentProfileChoice, WebContentUrl, WorkbenchClientId, WorkbenchContentId,
    WorkbenchPlacement, WorkbenchRequestId, WorkbenchRevision,
};

/// The most operations an inbox holds: one at a time per page, for this many pages at once.
pub const MAXIMUM_PAGE_HOST_OPERATIONS: usize = 64;
/// The most unloads an inbox holds.
pub const MAXIMUM_PAGE_HOST_UNLOADS: usize = 64;
/// A bound above the longest `workbench.page-host` request: an answer carrying the longest
/// operation outcome, with its envelope.
pub const MAXIMUM_ENCODED_PAGE_HOST_REQUEST_BYTES: usize =
    MAXIMUM_ENCODED_PAGE_OPERATION_RESULT_BYTES + 1024;
/// A bound above the longest `workbench.page-host.result`: an inbox with its most operations and
/// unloads, each operation at the request bound.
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
    /// Become the Session's page host; opens a State stream of its inbox.
    Attach {},
    /// The page's state now.
    Report {
        content_id: WorkbenchContentId,
        state: PageState,
        confirms_leaving: bool,
        debug_connection: bool,
    },
    /// How an operation of the inbox ended.
    Answer {
        operation_id: WorkbenchRequestId,
        outcome: PageOperationOutcome,
    },
    /// Whether the page of an unload of the inbox unloaded; one that asks before it is left stays.
    Unloaded {
        unload_id: WorkbenchRequestId,
        unloaded: bool,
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
            PageHostAction::Answer { outcome, .. } => outcome.validate(),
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

/// What the Server hands the page host now; an entry leaves once answered, or once the Server
/// gave up on it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PageHostInbox {
    /// Starts at 1 and advances on each change of the inbox.
    pub revision: WorkbenchRevision,
    pub operations: Vec<PageHostOperation>,
    pub unloads: Vec<PageHostUnload>,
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
        for operation in &self.operations {
            operation.operation.validate()?;
        }
        if self.revision.value() == 0
            || self.operations.len() > MAXIMUM_PAGE_HOST_OPERATIONS
            || self.unloads.len() > MAXIMUM_PAGE_HOST_UNLOADS
            || operations.len() != self.operations.len()
            || unloads.len() != self.unloads.len()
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
                    PageHostAction::Attach {} => {
                        matches!(self.outcome, PageHostOutcome::Attached { .. })
                    }
                    PageHostAction::RegisterPeek { .. } => {
                        matches!(self.outcome, PageHostOutcome::PeekRegistered { .. })
                    }
                    PageHostAction::Report { .. }
                    | PageHostAction::Answer { .. }
                    | PageHostAction::Unloaded { .. }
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
