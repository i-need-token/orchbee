//! Which wait conditions the state of an Agent in a terminal meets, and how long it has to.

use crate::invocation::AgentWaitCondition;
use orchbee_workbench_protocol::PanelAgentState;
use std::time::Duration;

/// How long a state an Agent rests in has to last before it ends a wait. One that finished a turn
/// goes on at once with a message that waits for it, one that was answered shows its question for a
/// moment longer, and the first state a new Server shows comes from one look at the screen.
pub(super) const LASTS: Duration = Duration::from_secs(2);

/// The conditions of `until` that `state` meets. An Agent that finished a turn rests at its prompt
/// as one that never had a turn does, so it is idle too. One whose screen is not recognized yet
/// meets none.
pub(super) fn met(until: &[AgentWaitCondition], state: PanelAgentState) -> Vec<AgentWaitCondition> {
    use AgentWaitCondition as Condition;
    let met: &[Condition] = match state {
        PanelAgentState::Idle => &[Condition::Idle],
        PanelAgentState::Working => &[Condition::Working],
        PanelAgentState::Blocked => &[Condition::Blocked, Condition::NeedsAttention],
        PanelAgentState::Done => &[Condition::Idle, Condition::Done, Condition::Succeeded],
        PanelAgentState::Error => &[Condition::Idle, Condition::Done, Condition::Failed],
        PanelAgentState::Unknown => &[Condition::Unknown],
        PanelAgentState::Opening => &[],
    };
    until.iter().copied().filter(|c| met.contains(c)).collect()
}

/// Whether an Agent rests in `state`, which then has to last.
pub(super) const fn rests(state: PanelAgentState) -> bool {
    match state {
        PanelAgentState::Idle
        | PanelAgentState::Blocked
        | PanelAgentState::Done
        | PanelAgentState::Error => true,
        PanelAgentState::Working | PanelAgentState::Unknown | PanelAgentState::Opening => false,
    }
}
