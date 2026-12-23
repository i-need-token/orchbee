//! The messages that come to Agents. Most Agents read one only once the command they run has ended,
//! so the wait such an Agent runs for another one asks here whether a message came, and ends for it:
//! two Agents that wait for each other would otherwise do so for good. A message also begins a turn,
//! which may be over in a second. Only when the last one came to a terminal is kept, in memory.

use super::{
    SessionCoordinator,
    agent_starts::Terminal,
    process_observation::{ProcessObservationTarget, key},
};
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
/// How long after a message its turn may begin.
const BEGINS_WITHIN: Duration = Duration::from_secs(5);

/// The last message to each terminal.
pub(super) struct Messages(BTreeMap<Terminal, Message>);

struct Message {
    came: Instant,
    /// Whether it came to an Agent that reads it only later, and no answer told of it yet.
    held_up: bool,
}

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
        let works = matches!(
            state,
            Some(PanelAgentState::Working | PanelAgentState::Opening | PanelAgentState::Unknown)
        );
        let message = Message {
            came: now,
            held_up: works && !reads_on,
        };
        self.agent_messages
            .0
            .insert(key(&terminal.binding), message);
    }

    /// Whether a message has just come to the terminal `target`, whose Agent may begin a turn with it.
    pub(crate) fn agent_turn_may_begin(
        &self,
        target: &ProcessObservationTarget,
        now: Instant,
    ) -> bool {
        self.agent_messages
            .0
            .get(&target.key())
            .is_some_and(|message| now.saturating_duration_since(message.came) < BEGINS_WITHIN)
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
        let message = self.agent_messages.0.get_mut(&key(&terminal.binding));
        Ok(message.is_some_and(|message| {
            std::mem::take(&mut message.held_up) && now.duration_since(message.came) < UNREAD_WITHIN
        }))
    }
}
