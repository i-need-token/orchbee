//! The messages that come to Agents at work. Most read one only once the command they run has
//! ended, so the wait such an Agent runs for another one asks here whether a message came, and ends
//! for it: two Agents that wait for each other would otherwise do so for good. Only when the last
//! one came to a terminal is kept, in memory, until a wait has asked.

use super::{SessionCoordinator, agent_starts::Terminal, process_observation::key};
use crate::terminal_coordinator::BindingViewerTarget;
use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_workbench_protocol::{PanelAgentFailure, PanelAgentState, TerminalPresentationId};
use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};

/// How long a message may be held up unread: as long as an Agent takes to go from the end of one
/// command, with which it reads what came, to a wait.
const UNREAD_WITHIN: Duration = Duration::from_secs(20);

/// When the last message came to an Agent at work, by its terminal.
pub(super) struct Messages(BTreeMap<Terminal, Instant>);

impl Messages {
    pub(super) const fn new() -> Self {
        Self(BTreeMap::new())
    }

    /// Drops those of the terminals `retained` no longer names.
    pub(super) fn retain(&mut self, retained: impl Fn(&Terminal) -> bool) {
        self.0.retain(|terminal, _| retained(terminal));
    }

    pub(super) fn clear(&mut self) {
        self.0.clear();
    }
}

/// Whether an Agent of `provider` reads a message at once while it runs a command, which it then
/// moves into the background.
const fn reads_on(provider: AgentReportProvider) -> bool {
    matches!(
        provider,
        AgentReportProvider::Claude | AgentReportProvider::Omp
    )
}

impl SessionCoordinator {
    /// Notes a message typed into the terminal `target`. An Agent at rest begins its next turn with
    /// it, so it is held up only where one works, or may, that does not read on.
    pub(crate) fn note_agent_message(&mut self, target: &BindingViewerTarget, now: Instant) {
        let Some(terminal) = self.input_binding(target) else {
            return;
        };
        let reads_on = self
            .published_run(&terminal)
            .is_some_and(|run| reads_on(run.provider));
        let state = self
            .workbench
            .as_ref()
            .and_then(|workbench| workbench.terminal_agent_state(&terminal));
        if !reads_on
            && let Some(
                PanelAgentState::Working | PanelAgentState::Opening | PanelAgentState::Unknown,
            ) = state
        {
            self.agent_messages.0.insert(key(&terminal.binding), now);
        }
    }

    /// Whether a message has just come to the Agent in the terminal `presentation` shows, which no
    /// answer told of yet.
    pub(crate) fn agent_message_arrived(
        &mut self,
        presentation: &TerminalPresentationId,
        now: Instant,
    ) -> Result<bool, PanelAgentFailure> {
        let terminal = self
            .shown_terminal(presentation)
            .ok_or(PanelAgentFailure::Unbound)?;
        let came = self.agent_messages.0.remove(&key(&terminal.binding));
        Ok(came.is_some_and(|came| now.duration_since(came) < UNREAD_WITHIN))
    }
}
