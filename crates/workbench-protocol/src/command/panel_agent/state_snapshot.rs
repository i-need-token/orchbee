//! Compact physical state checkpoints for Client acknowledgement; no report messages or history.
use super::{PanelAgentState, WorkbenchRevision, nullable};
use crate::TerminalPresentationId;
use orchbee_agent_observation_protocol::{AgentHostEpoch, AgentLaunchBinding};
use serde::{Deserialize, Serialize};

/// Maximum number of physical state checkpoints in one read.
pub const MAXIMUM_TERMINAL_AGENT_STATE_ROWS: usize = 64;
/// The largest Unix milliseconds a checkpoint carries, which a JSON number holds exactly.
const MAXIMUM_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// The report owner's current semantic version, qualified by its full physical identity.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalAgentStateSnapshot {
    pub binding: AgentLaunchBinding,
    pub sequence: WorkbenchRevision,
    #[serde(deserialize_with = "nullable")]
    pub agent: Option<String>,
    pub state: PanelAgentState,
    #[serde(default)]
    pub completion: super::AgentCompletion,
    /// When the Agent began to show its display state, which is its state with the completion, in
    /// Unix milliseconds by the Server's clock. A Server sends it only to a Client whose handshake
    /// answer lists `agent-state-since`, and leaves it out where it could not read the clock.
    #[serde(
        default,
        deserialize_with = "super::super::json_fields::deserialize_present",
        skip_serializing_if = "Option::is_none"
    )]
    pub display_state_since: Option<u64>,
}
impl TerminalAgentStateSnapshot {
    pub(super) fn valid(&self) -> bool {
        AgentHostEpoch::parse(self.binding.generation.as_str()).is_ok()
            && self
                .agent
                .as_ref()
                .is_none_or(|a| !a.is_empty() && a.trim() == a)
            && self
                .display_state_since
                .is_none_or(|at| (1..=MAXIMUM_SAFE_INTEGER).contains(&at))
    }
}

/// A requested presentation has either one physical checkpoint or no current physical observation.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalAgentStateRow {
    pub presentation_id: TerminalPresentationId,
    #[serde(deserialize_with = "nullable")]
    pub snapshot: Option<TerminalAgentStateSnapshot>,
}
impl TerminalAgentStateRow {
    pub(super) fn valid(&self) -> bool {
        self.snapshot.as_ref().is_none_or(|s| {
            s.valid() && s.binding.presentation_id.as_str() == self.presentation_id.as_str()
        })
    }
}

#[cfg(test)]
mod tests;
