//! The round an attention read answers: the Session's Agents and their changes since the cursor.

use orchbee_agent_observation_protocol::{AgentChange, AgentChangesCursor, AgentSessionSummary};

pub(in crate::workbench_client) struct AttentionRound {
    pub(in crate::workbench_client) items: Vec<AgentSessionSummary>,
    pub(in crate::workbench_client) changes: Vec<AgentChange>,
    pub(in crate::workbench_client) prior_revision: Option<u64>,
    pub(in crate::workbench_client) revision: u64,
    pub(in crate::workbench_client) cursor: AgentChangesCursor,
    pub(in crate::workbench_client) reset: bool,
}
