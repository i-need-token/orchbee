//! Which Agent state changes give the person something new to look at and so mark the Agent
//! unread, and which two versions belong to one terminal. The local physical acknowledgement owner
//! and the machine Agent rows share both rules, and the Agent notifications the second one.

// module-layer: values

use orchbee_workbench_protocol::{AgentCompletion, PanelAgentState};

/// The facts of one Agent version that decide whether it hands the person something new.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct UnreadVersion {
    pub state: PanelAgentState,
    pub completion: AgentCompletion,
}

/// One Agent version of the terminal in a Presentation, as the owners that keep the last one they
/// read compare it with the next.
#[derive(Clone, Copy, Debug)]
pub(crate) struct TerminalVersion<'a, State> {
    /// The incarnation of the terminal, which it keeps when the Session moves it to another Host.
    pub(crate) generation: &'a str,
    /// The epoch of the Host that runs it and its identity there.
    pub(crate) host: (&'a str, &'a str),
    pub(crate) sequence: u64,
    pub(crate) agent: Option<&'a str>,
    pub(crate) state: State,
}

impl<State: PartialEq> TerminalVersion<'_, State> {
    /// Whether `next` was read from the terminal of this version, so what the person saw of it
    /// still counts. A terminal that moved to another Host is still that terminal while its
    /// versions go on from this one; an older Server starts them over there, which reads as a
    /// terminal seen for the first time.
    pub(crate) fn continues_in(&self, next: &Self) -> bool {
        self.generation == next.generation
            && (self.host == next.host
                || self.sequence < next.sequence
                || (self.sequence == next.sequence
                    && self.agent == next.agent
                    && self.state == next.state))
    }
}

/// Whether a terminal's new Agent version starts seen. A finished turn, a request or a failure
/// hands the person something new, so it starts unseen. Entering work or starting starts seen even
/// after an unread turn: the work ends in another hand-over, which marks the Agent again, so a dot
/// never sits on an Agent that is still working. A screen no rule recognises shows nothing new and
/// keeps `previous`'s acknowledgement. `previous` is the facts and acknowledgement of the same
/// Agent's older version in that terminal, absent when this Client has none. An idle version
/// finishes a turn when it newly awaits input, even after a screen no rule recognised, or when it
/// follows a working or an idle one: an idle version after an idle one means versions went unread
/// in between, which may hold a whole turn.
pub fn version_starts_seen(
    previous: Option<(UnreadVersion, bool)>,
    current: UnreadVersion,
) -> bool {
    use PanelAgentState as State;
    let awaits = |version: UnreadVersion| version.completion == AgentCompletion::AwaitingInput;
    let handed_over = match current.state {
        State::Done | State::Error | State::Blocked => true,
        State::Idle => {
            (awaits(current) && previous.is_none_or(|(before, _)| !awaits(before)))
                || previous
                    .is_some_and(|(before, _)| matches!(before.state, State::Working | State::Idle))
        }
        State::Working | State::Opening => return true,
        State::Unknown => false,
    };
    !handed_over && previous.is_none_or(|(_, seen)| seen)
}
