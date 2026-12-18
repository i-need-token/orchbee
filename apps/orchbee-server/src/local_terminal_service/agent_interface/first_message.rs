//! The first message of each Agent start that carried one. The Server holds its text in memory
//! only, from the creation that carried it until the Agent takes a message, then types it with
//! every check of the `interface-act` intent `send`, counting a person's input from the start: no
//! key goes in once a person typed into the terminal since. How it stands goes to the terminal's
//! `interface` streams; the text goes as soon as the message was typed or failed, and with the
//! Server. Nothing here logs it. `../../../docs/agent-interface.md#agent-starts` owns the rules.
use std::collections::BTreeMap;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use orchbee_workbench_protocol::{
    AgentInterface, AgentInterfaceAbsence, AgentInterfaceResult, AgentInterfaceStart,
    AgentInterfaceStatus as Status, AgentInterfaceStop as Stop, AgentInterfaceSurface,
    AgentMessage, AgentMessageKind, AgentStartState as State, AgentStartStop as Reason,
    PanelAgentFailure as Failure, PresentationBinding, SessionId, TerminalPresentationId,
    agent_command_name,
};

use super::super::{LocalTerminalService, agent_confirmation::terminal_key};
use super::InterfaceStream;
use crate::agent_interface::Intent;
use crate::session_coordinator::AgentStartLaunch;

/// How often a waiting message reads its terminal again.
const PAUSE: Duration = Duration::from_millis(250);
/// How long agy's main screen must stand idle with an empty prompt box before the message goes in.
const SETTLE: Duration = Duration::from_millis(500);
/// How long a screen the Server does not read must stand before the message waits on it.
const UNREAD: Duration = Duration::from_secs(2);
/// How long a terminal that ran the Agent must run no process of it before the Agent counts as
/// exited, so a release that starts itself again in its place is not taken for an exit. A reading
/// that names no Agent is no proof alone: identification names none while the Agent runs beside
/// a helper of its own that outlived its parent and reads as another Agent.
const GONE: Duration = Duration::from_millis(1500);
/// How many times a message that typed nothing tries again.
const ATTEMPTS: u8 = 8;
/// The most ended messages kept for the streams of their terminals.
const ENDED: usize = 64;

/// Each terminal's first message, by terminal.
#[derive(Default)]
pub(in crate::local_terminal_service) struct FirstMessages(Mutex<BTreeMap<[u8; 16], Held>>);

struct Held {
    session: SessionId,
    presentation: TerminalPresentationId,
    binding: PresentationBinding,
    /// The started Agent's provider, whose processes a terminal must run none of before it exited.
    provider: &'static str,
    kind: AgentMessageKind,
    /// The text, until the message was typed or failed; out while its keys go in.
    text: Option<String>,
    state: State,
    reason: Option<Reason>,
    /// When the start was accepted.
    began: Instant,
    /// When the message ended.
    ended: Option<Instant>,
    /// The Agent showed itself, so a terminal without it afterwards means it exited.
    seen: bool,
    /// Since when agy's main screen stands ready, since when a screen the Server does not read
    /// stands, and since when the terminal runs no Agent after it ran one.
    ready: Option<Instant>,
    unread: Option<Instant>,
    gone: Option<Instant>,
    attempts: u8,
    due: Instant,
    /// Where the terminal's readings are; while it is held, the sampler reads the screen.
    stream: Option<InterfaceStream>,
}

impl Held {
    fn end(&mut self, state: State, reason: Option<Reason>) {
        self.state = state;
        self.reason = reason;
        self.text = None;
        self.stream = None;
        self.ended = Some(Instant::now());
    }
}

/// What a reading of the terminal asks of a waiting message.
enum Next {
    Wait(State),
    Type,
    End(Reason),
}

impl FirstMessages {
    fn held(&self) -> MutexGuard<'_, BTreeMap<[u8; 16], Held>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Whether a message waits in `terminal`: until it went in, only an answer to what the Agent
    /// asks goes in before it.
    pub(super) fn waits(&self, terminal: [u8; 16]) -> bool {
        self.held()
            .get(&terminal)
            .is_some_and(|held| held.ended.is_none())
    }

    /// A Client's input reached `terminal`: a message waiting there is never sent. One whose keys
    /// go in learns it from its own claim.
    pub(super) fn note_input(&self, terminal: [u8; 16]) {
        if let Some(held) = self.held().get_mut(&terminal)
            && held.ended.is_none()
            && held.state != State::Typing
        {
            held.end(State::Failed, Some(Reason::PersonTyped));
        }
    }
}

impl LocalTerminalService {
    /// Holds `message` for the Agent `launch` started in `session`, failed at once when the
    /// terminal no longer runs as the creation started it.
    pub(in crate::local_terminal_service) fn hold_first_message(
        &self,
        session: SessionId,
        launch: &AgentStartLaunch,
        message: AgentMessage,
        started: bool,
    ) {
        let Some(terminal) = terminal_key(&launch.binding) else {
            return;
        };
        let now = Instant::now();
        let mut held = Held {
            session,
            presentation: launch.presentation.clone(),
            binding: launch.binding.clone(),
            provider: launch.provider.agent().id(),
            kind: message.kind,
            text: Some(message.text),
            state: State::Starting,
            reason: None,
            began: now,
            ended: None,
            seen: false,
            ready: None,
            unread: None,
            gone: None,
            attempts: 0,
            due: now,
            stream: None,
        };
        if !started {
            held.end(State::Failed, Some(Reason::Exited));
        }
        let mut messages = self.agent_interfaces.first_messages.held();
        messages.insert(terminal, held);
        // Ended messages only answer the streams of their terminals; the oldest go first.
        let mut ended: Vec<([u8; 16], Instant)> = messages
            .iter()
            .filter_map(|(terminal, held)| Some((*terminal, held.ended?)))
            .collect();
        if ended.len() > ENDED {
            ended.sort_by_key(|(_, at)| *at);
            for (terminal, _) in &ended[..ended.len() - ENDED] {
                messages.remove(terminal);
            }
        }
    }

    /// The start in `binding`'s terminal ended for `reason` before the Agent ran.
    pub(in crate::local_terminal_service) fn fail_first_message(
        &self,
        binding: &PresentationBinding,
        reason: Reason,
    ) {
        let Some(terminal) = terminal_key(binding) else {
            return;
        };
        if let Some(held) = self
            .agent_interfaces
            .first_messages
            .held()
            .get_mut(&terminal)
            && held.binding == *binding
            && held.ended.is_none()
            && held.state != State::Typing
        {
            held.end(State::Failed, Some(reason));
        }
    }

    /// How the first message in `binding`'s terminal stands; none when it holds none.
    pub(crate) fn first_message(
        &self,
        binding: &PresentationBinding,
    ) -> Option<AgentInterfaceStart> {
        let terminal = terminal_key(binding)?;
        let messages = self.agent_interfaces.first_messages.held();
        let held = messages
            .get(&terminal)
            .filter(|held| held.binding == *binding)?;
        Some(AgentInterfaceStart {
            kind: held.kind,
            state: held.state,
            reason: held.reason,
        })
    }

    /// Steps each waiting message that is due, on the start delivery's thread; when one is next
    /// due.
    pub(in crate::local_terminal_service) fn advance_first_messages(&self) -> Option<Instant> {
        let now = Instant::now();
        let due: Vec<[u8; 16]> = self
            .agent_interfaces
            .first_messages
            .held()
            .iter()
            .filter(|(_, held)| held.ended.is_none() && held.due <= now)
            .map(|(terminal, _)| *terminal)
            .collect();
        for terminal in due {
            self.step_first_message(terminal);
        }
        self.agent_interfaces
            .first_messages
            .held()
            .values()
            .filter(|held| held.ended.is_none())
            .map(|held| held.due)
            .min()
    }

    /// One read of a waiting message's terminal, and its keys once the Agent takes it.
    fn step_first_message(&self, terminal: [u8; 16]) {
        let messages = &self.agent_interfaces.first_messages;
        let (session, presentation, held_stream) = {
            let mut held = messages.held();
            let Some(held) = held.get_mut(&terminal).filter(|held| held.ended.is_none()) else {
                return;
            };
            (
                held.session.clone(),
                held.presentation.clone(),
                held.stream.take(),
            )
        };
        let located = self.locate_agent_interface(&session, &presentation, held_stream);
        let now = Instant::now();
        let (intent, began, binding) = {
            let mut guard = messages.held();
            let Some(held) = guard.get_mut(&terminal).filter(|held| held.ended.is_none()) else {
                return;
            };
            let stream = match located {
                Ok(stream) => stream,
                // The Presentation closed or the Session changed: the terminal is gone.
                Err(_) => {
                    held.end(State::Failed, Some(Reason::Exited));
                    return;
                }
            };
            let (binding, interface) = stream.read();
            let runs = stream.runs(held.provider);
            held.stream = Some(stream);
            held.due = now + PAUSE;
            if binding.as_ref() != Some(&held.binding) {
                held.end(State::Failed, Some(Reason::Exited));
                return;
            }
            match next(held, &interface, runs, now) {
                Next::Wait(state) => {
                    held.state = state;
                    return;
                }
                Next::End(reason) => {
                    held.end(State::Failed, Some(reason));
                    return;
                }
                Next::Type => {}
            }
            let Some(text) = held.text.take() else {
                return;
            };
            held.state = State::Typing;
            (intent(held.kind, &text), held.began, held.binding.clone())
        };
        let Some((intent, text)) = intent else {
            if let Some(held) = messages.held().get_mut(&terminal) {
                held.end(State::Failed, Some(Reason::Unsupported));
            }
            return;
        };
        let acted = self.carry_out(&session, &presentation, &binding, intent, began);
        let mut guard = messages.held();
        let Some(held) = guard.get_mut(&terminal).filter(|held| held.ended.is_none()) else {
            return;
        };
        match settled(acted) {
            Some((state, reason)) => held.end(state, reason),
            None if held.attempts + 1 < ATTEMPTS => {
                held.attempts += 1;
                held.text = Some(text);
                held.state = State::Starting;
                held.ready = None;
                held.due = Instant::now() + PAUSE;
            }
            None => held.end(State::Failed, Some(Reason::StateChanged)),
        }
    }
}

/// What a reading asks of the waiting message `held`; `runs` is whether the reading's process
/// sample named a process of the started Agent, when that is known.
fn next(held: &mut Held, interface: &AgentInterface, runs: Option<bool>, now: Instant) -> Next {
    let shown = match interface {
        AgentInterface::Pending {} => return Next::Wait(held.state),
        AgentInterface::Absent {
            reason: AgentInterfaceAbsence::NoAgent,
        } => {
            held.ready = None;
            if !held.seen {
                return Next::Wait(State::Starting);
            }
            // The Agent's own process still runs though no run is named: not gone.
            if runs == Some(true) {
                held.gone = None;
                return Next::Wait(held.state);
            }
            let since = *held.gone.get_or_insert(now);
            return if runs == Some(false) && now.duration_since(since) >= GONE {
                Next::End(Reason::Exited)
            } else {
                Next::Wait(held.state)
            };
        }
        AgentInterface::Absent {
            reason: AgentInterfaceAbsence::UnsupportedAgent,
        } => return Next::End(Reason::Unsupported),
        AgentInterface::Unknown {} => None,
        AgentInterface::Read { surface } => Some(surface),
    };
    held.seen = true;
    held.gone = None;
    let Some(surface) = shown else {
        held.ready = None;
        let since = *held.unread.get_or_insert(now);
        return Next::Wait(if now.duration_since(since) >= UNREAD {
            State::Waiting
        } else {
            held.state
        });
    };
    held.unread = None;
    match surface {
        // A draft already in the prompt box is the intent's to refuse.
        AgentInterfaceSurface::Main {
            busy: false,
            menu: false,
            subagent: None,
            ..
        } => {
            let since = *held.ready.get_or_insert(now);
            if now.duration_since(since) >= SETTLE {
                Next::Type
            } else {
                Next::Wait(State::Starting)
            }
        }
        AgentInterfaceSurface::Main { .. } => {
            held.ready = None;
            Next::Wait(State::Starting)
        }
        AgentInterfaceSurface::Trust { .. }
        | AgentInterfaceSurface::Dialog { .. }
        | AgentInterfaceSurface::Question { .. } => {
            held.ready = None;
            Next::Wait(State::Waiting)
        }
    }
}

/// The intent that types `text` as a message of `kind`, and the text kept to try again: a message
/// starting with `/` runs the Agent's command it names.
fn intent(kind: AgentMessageKind, text: &str) -> Option<(Intent, String)> {
    let intent = match kind {
        AgentMessageKind::Draft => Intent::Draft {
            text: text.to_owned(),
        },
        AgentMessageKind::Send => match text.trim().strip_prefix('/') {
            None => Intent::Send {
                text: text.to_owned(),
            },
            Some(line) => {
                let name = line.split_whitespace().next().unwrap_or_default();
                if !agent_command_name(name) {
                    return None;
                }
                Intent::Command {
                    line: text.trim().to_owned(),
                }
            }
        },
    };
    Some((intent, text.to_owned()))
}

/// The state an attempt leaves the message in, or none when it typed nothing and may try again.
fn settled(acted: Result<AgentInterfaceResult, Failure>) -> Option<(State, Option<Reason>)> {
    let result = match acted {
        Ok(result) => result,
        Err(Failure::Unbound | Failure::BindingChanged | Failure::NotFound) => {
            return Some((State::Failed, Some(Reason::Exited)));
        }
        Err(_) => return None,
    };
    let failed = |reason| Some((State::Failed, Some(reason)));
    match (result.status, result.reason) {
        (Status::Confirmed, _) => Some((State::Delivered, None)),
        (Status::Unknown, _) => Some((State::Unsure, None)),
        (Status::Refused, Some(Stop::PersonTyped)) => failed(Reason::PersonTyped),
        (Status::Refused, Some(Stop::DraftPresent)) => failed(Reason::DraftPresent),
        (Status::Refused, Some(Stop::Unsupported)) => failed(Reason::Unsupported),
        (Status::Refused, Some(Stop::AgentGone)) => failed(Reason::Exited),
        (Status::Refused, Some(Stop::NotDelivered)) => failed(Reason::NotDelivered),
        // Nothing went in yet: the screen moved on before the first key, which the next read
        // shows.
        (Status::Refused, _) if result.typed == 0 => None,
        (Status::Refused, _) => failed(Reason::StateChanged),
    }
}

#[cfg(test)]
mod tests;
