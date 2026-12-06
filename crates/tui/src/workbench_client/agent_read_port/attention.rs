//! The round an attention read answers: the Session's Agents and their changes since the cursor.

use orchbee_agent_observation_protocol::{AgentChange, AgentChangesCursor, AgentSessionSummary};

pub struct AttentionRound {
    pub items: Vec<AgentSessionSummary>,
    pub changes: Vec<AgentChange>,
    pub prior_revision: Option<u64>,
    pub revision: u64,
    pub cursor: AgentChangesCursor,
    pub reset: bool,
}
