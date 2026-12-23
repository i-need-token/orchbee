//! The last answer of an Agent, for the Agent that started it and waits for its result. The CLI
//! records who started an Agent with `started-by` and asks with `last-answer`, both only on a Server
//! whose handshake answer lists `agent-orchestration`. The Server reads the answer from the record the
//! Agent keeps on its terminal's machine while the request waits, and keeps and logs nothing of it;
//! no Agent that did not start this one, and no person, is given it.
use serde::{Deserialize, Serialize};

/// The most UTF-8 bytes of an answer one outcome carries.
pub const MAXIMUM_AGENT_ANSWER_BYTES: usize = 64 * 1024;
const MAXIMUM_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// Why no answer is given.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentLastAnswerAbsence {
    /// The Agent in the asker's terminal did not start this one, or either has left its terminal
    /// since.
    NotStarter,
    /// The Agent keeps no record Orchbee reads.
    UnsupportedAgent,
    /// The Agent's turn goes on, or its record does not show its end yet.
    Unfinished,
    /// No record is certainly the Agent's own, or its last turn ended without an answer.
    NotFound,
    /// The machine that runs the Agent did not answer in time.
    Unreachable,
}

/// What an Agent answered last, exactly as it wrote it, or why that is not given.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum AgentLastAnswer {
    Given {
        text: String,
        /// How many UTF-8 bytes of the answer's end are left out of `text`.
        omitted_bytes: u64,
    },
    Absent {
        reason: AgentLastAnswerAbsence,
    },
}

impl AgentLastAnswer {
    pub(super) fn valid(&self) -> bool {
        match self {
            Self::Given {
                text,
                omitted_bytes,
            } => {
                (1..=MAXIMUM_AGENT_ANSWER_BYTES).contains(&text.len())
                    && *omitted_bytes <= MAXIMUM_SAFE_INTEGER
            }
            Self::Absent { .. } => true,
        }
    }
}
