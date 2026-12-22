//! Finds the awaited Agent again after an update replaced its Worker, its Host or the Server.
//!
//! An update starts a new Server, which ends every Client Connection, and later moves each terminal
//! to the new Host, which changes the terminal's binding. The terminal stays the same one while its
//! creation identity, the binding's `generation`, does. One Server keeps an Agent's history through
//! both changes, so on a connection that held the wait misses nothing. A new Server starts that
//! history over and recognizes the Agent anew: what happened in between is unknown, and what the
//! new Server shows first counts only once it had time to correct itself.
use std::time::{Duration, Instant};

use orchbee_agent_observation_protocol::AgentLaunchBinding;
use orchbee_workbench_protocol::PanelAgentState;

use super::{READ_BUDGET, error};
use crate::cli::console_interrupt::SignalWatch;
use crate::cli::query::{self, terminal_agent};
use crate::cli::results::terminal_agent::TerminalAgentRead;
use crate::cli::wait_deadline::WaitDeadline;
use crate::cli::{Failure, FailureKind};
use crate::invocation::{AgentTarget, Target};
use crate::local_client::LocalClient;

/// How long a wait goes on without an answer about its Agent. An update takes the Server away for
/// seconds; a Session that was stopped gives no answer again.
pub(super) const PATIENCE: Duration = Duration::from_secs(60);
const PAUSE: Duration = Duration::from_millis(250);
/// How long a new Server must have recognized the Agent before the state it shows counts. Its first
/// state comes from one look at the screen, without the confirmations every later change needs.
const SETTLE: Duration = Duration::from_secs(2);

/// Where the wait goes on.
pub(super) enum Found {
    /// The Server still holds the Agent's history, now under this binding.
    Kept(AgentLaunchBinding),
    /// A new Server started the history over at `read`. Only `target` still selects the Agent for
    /// sure: the caller's own selector may count Agents that Server has not recognized yet.
    StartedOver {
        read: Box<TerminalAgentRead>,
        target: AgentTarget,
    },
}

/// Whether `failure` leaves open that the Agent is still there: the connection ended, no Worker
/// serves the terminal now, or the terminal is bound differently.
pub(super) fn interrupted(client: &LocalClient, failure: &Failure) -> bool {
    match failure.kind {
        FailureKind::TransportLoss | FailureKind::Timeout => client.generation().is_none(),
        FailureKind::ServiceUnavailable | FailureKind::NotFound => true,
        _ => false,
    }
}

/// Look for the Agent in the terminal of `pinned` until `until` or the wait's own deadline. When it
/// is not found, the answer is `failure`, the one that interrupted the wait, or what the last look
/// showed instead of the Agent.
pub(super) fn rejoin(
    client: &mut LocalClient,
    pinned: &AgentLaunchBinding,
    agent: &str,
    failure: Failure,
    total: WaitDeadline,
    until: Instant,
    signals: &mut impl SignalWatch,
) -> Result<Found, Failure> {
    let mut search = Search {
        pinned,
        agent,
        held: true,
        recognized: None,
        answer: failure,
    };
    loop {
        super::back_off(signals, total.backoff(Instant::now(), PAUSE))?;
        let now = Instant::now();
        if total.expired(now) {
            return Err(error(FailureKind::Timeout, "wait-deadline"));
        }
        if now >= until {
            return Err(search.answer);
        }
        match search.look(client, total.step(now, READ_BUDGET)?, signals) {
            Ok(Seen::Agent(found)) => return Ok(found),
            Ok(Seen::Nothing) => {}
            Ok(Seen::Unmoved) => return Err(search.answer),
            // A change elsewhere in the workbench outran this look, which showed nothing.
            Err(failure) if super::outrun(&failure) => {}
            Err(failure)
                if matches!(
                    failure.kind,
                    FailureKind::TransportLoss
                        | FailureKind::Timeout
                        | FailureKind::ServiceUnavailable
                        | FailureKind::ConnectionCapacity
                ) =>
            {
                search.recognized = None;
            }
            Err(failure) => return Err(failure),
        }
    }
}

enum Seen {
    Agent(Found),
    /// Not yet, as far as this look can tell.
    Nothing,
    /// The terminal is bound as before, so the answer that found something else stands.
    Unmoved,
}

struct Search<'a> {
    pinned: &'a AgentLaunchBinding,
    agent: &'a str,
    /// Whether the connection the wait was interrupted on still stands, and the history with it.
    held: bool,
    /// Since when the new Server recognizes the Agent.
    recognized: Option<Instant>,
    answer: Failure,
}

impl Search<'_> {
    fn look(
        &mut self,
        client: &mut LocalClient,
        deadline: Instant,
        signals: &impl SignalWatch,
    ) -> Result<Seen, Failure> {
        if client.generation().is_none() {
            self.held = false;
            *client = query::reconnect_until(deadline, signals.poll_fd())?;
        }
        let snapshot = query::read_agent_snapshot(client, deadline, signals.poll_fd())?;
        let Some(current) = terminal_agent::current(
            client,
            &snapshot,
            &self.pinned.presentation_id,
            deadline,
            signals.poll_fd(),
        )?
        else {
            // No Worker serves the terminal yet, unless the terminal is gone.
            self.recognized = None;
            if query::named_terminal::terminal_row(&snapshot, self.pinned).is_err() {
                self.missing("binding-changed")?;
            }
            return Ok(Seen::Nothing);
        };
        if current.binding.generation != self.pinned.generation {
            return Err(error(FailureKind::NotFound, "binding-changed"));
        }
        if self.held {
            let unmoved =
                current.binding == *self.pinned && self.answer.kind == FailureKind::NotFound;
            return Ok(if unmoved {
                Seen::Unmoved
            } else {
                Seen::Agent(Found::Kept(current.binding))
            });
        }
        if !self.recognizes(current.agent.as_deref(), current.state)? {
            return Ok(Seen::Nothing);
        }
        let read = terminal_agent::read(
            client,
            &snapshot,
            &current.binding,
            None,
            deadline,
            signals.poll_fd(),
        )?;
        let view = &read.observation.view;
        if !self.recognizes(view.agent.as_deref(), view.state)? {
            return Ok(Seen::Nothing);
        }
        let terminal = query::named_terminal::terminal_row(&snapshot, &current.binding)?;
        Ok(Seen::Agent(Found::StartedOver {
            read: Box::new(read),
            target: AgentTarget::Terminal {
                target: Target::Id(terminal.terminal_id),
            },
        }))
    }

    /// Whether the new Server has recognized the awaited Agent for long enough.
    fn recognizes(&mut self, agent: Option<&str>, state: PanelAgentState) -> Result<bool, Failure> {
        match agent {
            Some(agent) if agent != self.agent => {
                return Err(error(FailureKind::NotFound, "agent-identity-changed"));
            }
            Some(_) if state != PanelAgentState::Opening => {}
            Some(_) => {
                self.recognized = None;
                return Ok(false);
            }
            None => {
                self.recognized = None;
                self.missing("agent-identity-changed")?;
                return Ok(false);
            }
        }
        let since = *self.recognized.get_or_insert_with(Instant::now);
        Ok(since.elapsed() >= SETTLE)
    }

    /// A look that did not find what it looked for: final in the Server that held it, while a new
    /// Server may still be about to show it.
    fn missing(&mut self, reason: &'static str) -> Result<(), Failure> {
        let missing = error(FailureKind::NotFound, reason);
        if self.held {
            return Err(missing);
        }
        self.answer = missing;
        Ok(())
    }
}
