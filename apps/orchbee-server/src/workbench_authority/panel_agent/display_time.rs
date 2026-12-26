//! When a terminal's Agent began to show its display state, kept only for a state the Server saw begin.
use orchbee_workbench_protocol::{PanelAgentState, PanelAgentView};

/// The Server's wall clock for a change to a terminal's Agent, which the time a display state
/// began is taken from. The default says nothing, as a read does.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct TerminalAgentClock {
    /// Now in Unix milliseconds; none where the clock reads outside the range the protocol carries.
    pub unix_ms: Option<u64>,
    /// Whether the Server has watched the Agent since its process started, so that the first state
    /// it finds the Agent in began in its sight. An Agent that was already running when the Server
    /// started has shown its state for a time the Server cannot know.
    pub watched_from_start: bool,
}

/// The last display state an Agent's run showed that says what the Agent does, and when it began.
/// `unknown` begins nothing: the Server could not read the Agent for a while, so an Agent that shows
/// the same state after it keeps the earlier time. `opening` begins another run, whose first state
/// is the one that follows it.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct DisplayTime {
    agent: Option<String>,
    state: Option<PanelAgentState>,
    since: Option<u64>,
    /// Whether the first state this Agent shows may be timed.
    watched_from_start: bool,
}
impl DisplayTime {
    /// The record once the terminal shows `view`, read at `clock`. Another Agent, and the same
    /// Agent's next run, start a record of their own.
    pub(super) fn after(
        prior: Option<&Self>,
        view: &PanelAgentView,
        clock: TerminalAgentClock,
    ) -> Self {
        let shown = view.display_state();
        let mut next = match prior {
            Some(prior) if prior.agent == view.agent && shown != PanelAgentState::Opening => {
                prior.clone()
            }
            _ => Self {
                agent: view.agent.clone(),
                state: None,
                since: None,
                watched_from_start: clock.watched_from_start,
            },
        };
        if matches!(shown, PanelAgentState::Unknown | PanelAgentState::Opening)
            || next.state == Some(shown)
        {
            return next;
        }
        // A state that follows another began now. The first one began now only for an Agent the
        // Server has watched since it started.
        next.since = if next.state.is_some() || next.watched_from_start {
            clock.unix_ms
        } else {
            None
        };
        next.state = Some(shown);
        next
    }

    /// When the Agent began to show `view`'s display state, where the Server saw that begin.
    pub(super) fn since(&self, view: &PanelAgentView) -> Option<u64> {
        if view.agent.is_some()
            && self.agent == view.agent
            && self.state == Some(view.display_state())
        {
            self.since
        } else {
            None
        }
    }
}
