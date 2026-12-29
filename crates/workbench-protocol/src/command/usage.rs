//! What the Agents on the Session's machines used and what their providers still allow. A request
//! asks one machine, so that a slow one holds up only its own answer, and a result names every
//! machine a Client can ask. The Server passes the question to the machine's `orchbee-files`, which
//! reads the records the Agents keep there; `orchbee-files-protocol` defines the question and the
//! answer for both connections.

use orchbee_files_protocol::{
    MAXIMUM_SAFE_INTEGER, MAXIMUM_USAGE_ANSWER_BYTES, MAXIMUM_USAGE_TITLE_BYTES,
    MAXIMUM_USAGE_TITLES, UsageAnswer, UsageQuestion,
};
use serde::{Deserialize, Serialize};

use crate::{
    ContractError, MAXIMUM_PROCESSES_MACHINES, ProtocolVersion, SessionId, WorkbenchPlacement,
    WorkbenchRequestId,
};

/// A bound above the longest `workbench.usage`: the most titles one asks for, each conversation at
/// its longest encoding.
pub const MAXIMUM_ENCODED_USAGE_REQUEST_BYTES: usize = 128 * 1024;
/// A bound above the longest `workbench.usage.result`: the longest answer of a machine, with the
/// machines beside it.
pub const MAXIMUM_ENCODED_USAGE_RESULT_BYTES: usize = MAXIMUM_USAGE_ANSWER_BYTES + 64 * 1024;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum UsageAction {
    /// Asks `machine`: this computer, or another of the last result's `machines`.
    Ask {
        machine: WorkbenchPlacement,
        question: UsageQuestion,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub action: UsageAction,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum UsageFailure {
    Denied,
    /// The Session's Workbench is unavailable, or no answer of the machine came in time.
    Unavailable,
    /// The machine cannot be reached now.
    MachineUnreachable,
    /// The Orchbee on the machine is too old to say, or its files service is missing.
    Unsupported,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum UsageOutcome {
    Answered {
        /// Every machine a Client can ask now, this computer first.
        machines: Vec<WorkbenchPlacement>,
        answer: Box<UsageAnswer>,
    },
    Failed {
        /// As in `answered`; empty where the Session itself does not answer.
        machines: Vec<WorkbenchPlacement>,
        reason: UsageFailure,
    },
}

/// The prices of an answer are finite: JSON spells no other number.
impl Eq for UsageOutcome {}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UsageResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub outcome: UsageOutcome,
}

impl UsageRequest {
    pub fn validate(&self) -> Result<(), ContractError> {
        let UsageAction::Ask { question, .. } = &self.action;
        question
            .valid()
            .then_some(())
            .ok_or(ContractError::InvalidDocument)
    }
}

impl UsageResult {
    /// Whether this result answers `request`: the same request, and an answer to its question.
    #[must_use]
    pub fn answers(&self, request: &UsageRequest) -> bool {
        let UsageAction::Ask { question, .. } = &request.action;
        self.protocol_version == request.protocol_version
            && self.request_id == request.request_id
            && self.session_id == request.session_id
            && match &self.outcome {
                UsageOutcome::Answered { answer, .. } => answer.answers(question),
                UsageOutcome::Failed { .. } => true,
            }
    }

    pub fn validate(&self) -> Result<(), ContractError> {
        let (machines, answered) = match &self.outcome {
            UsageOutcome::Answered { machines, answer } => (machines, within_bounds(answer)),
            UsageOutcome::Failed { machines, .. } => (machines, true),
        };
        (answered && machines.len() <= MAXIMUM_PROCESSES_MACHINES)
            .then_some(())
            .ok_or(ContractError::InvalidDocument)
    }
}

/// Whether every part of `answer` is within the bounds that hold whatever it was asked.
fn within_bounds(answer: &UsageAnswer) -> bool {
    match answer {
        UsageAnswer::Unchanged {} => true,
        UsageAnswer::Report { report } => report.valid(),
        UsageAnswer::Limits { limits } | UsageAnswer::Asked { limits } => limits.valid(),
        UsageAnswer::Refused { until, .. } => {
            until.is_none_or(|until| until <= MAXIMUM_SAFE_INTEGER)
        }
        UsageAnswer::Titles { titles } => {
            titles.len() <= MAXIMUM_USAGE_TITLES
                && titles.iter().flatten().all(|title| {
                    (1..=MAXIMUM_USAGE_TITLE_BYTES).contains(&title.len())
                        && !title.chars().any(char::is_control)
                })
        }
    }
}

impl super::WorkbenchAction {
    /// Whether the action is one of the usage page, which only a Client whose handshake answer
    /// lists `workbench-usage` sends.
    #[must_use]
    pub fn names_usage(&self) -> bool {
        match self {
            Self::UsageContentOpen { .. } => true,
            Self::TabCreateLayout { layout, .. } => layout.root().holds_usage(),
            Self::WorkspaceReplaceLayout { layout, .. } => layout.holds_usage(),
            _ => false,
        }
    }
}

impl super::WorkbenchRequest {
    /// Whether only a Client whose handshake answer lists `workbench-usage` sends the request.
    #[must_use]
    pub fn names_usage(&self) -> bool {
        match self {
            Self::Usage(_) => true,
            Self::Command(command) => command.action.names_usage(),
            _ => false,
        }
    }
}
