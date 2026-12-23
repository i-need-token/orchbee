//! One message to an Agent: who gets it, who sends it, the line in front of its text that says so
//! and how to answer, and its one delivery. `agent send` and the task of `agent start` share it.
//! A message leaves no copy and no record: it is text typed into the Agent's terminal.

use super::{
    Failure, FailureKind,
    agent_peer::{Agents, Caller, Peer, machine_seen},
    agent_projection,
    agent_prompt::{self, Delivery},
    caller_context::CallerTerminal,
    command_interrupt::ArmedSignals,
    query,
    stale_retry::stale,
};
use crate::{
    cli_text::{CliText, MessagePeer},
    invocation::{AgentSelector, AgentTarget, MAXIMUM_SEND_PASTE_BYTES},
    localization::Locale,
};
use orchbee_workbench_protocol::PanelAgentState;
use std::time::{Duration, Instant};

/// How long a message waits for an Agent that can take it. The Agent may be starting, one that
/// several Agents were told about may be started after the first of them writes to it, and what an
/// Agent asks before its first turn is answered by the one who started it.
const READY: Duration = Duration::from_secs(30);
/// What a delivery may take: its text typed, and its Agent seen to act on it. On a busy computer an
/// Agent can need twenty seconds to take in a few hundred characters.
pub(super) const DELIVERS: Duration = Duration::from_secs(30);
/// How long a running Agent's state may stay unknown before the message goes to it all the same.
const SETTLES: Duration = Duration::from_secs(10);
const LOOK_PAUSE: Duration = Duration::from_millis(500);

/// The Agent a message goes to and who sends it, as one read of the Session shows them.
#[derive(Debug)]
pub(super) struct Ends {
    pub(super) receiver: Peer,
    pub(super) sender: Caller,
}

/// Why a message was not taken.
pub(super) enum Undelivered {
    /// It goes to the Agent that sends it.
    Own,
    /// The Agent waits for an answer in its own terminal, so nothing was typed.
    Blocked,
    /// The text and the line in front of it are longer than one paste.
    TooLong,
    /// Its terminal did not take the whole text.
    NotAccepted(Box<super::send::Receipt>),
    /// It was typed and submitted, and the Agent was not seen to act on it.
    Unseen(Box<super::send::Receipt>),
    /// Nothing was typed, unless the failure says that its outcome is unknown.
    Failed(Failure),
}

/// What a message is to its receiver.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Kind<'a> {
    Message,
    /// The first message of an Agent the sender started for it, under `name` where it gave one,
    /// which the Agent's terminal takes only after this message.
    Task {
        name: Option<&'a str>,
    },
}

/// Find the Agent `target` names and who sends it a message of `kind`. An Agent that does not run
/// yet is waited for, and so is one whose machine does not answer now, the connection to the
/// Session where that ended, and the state of one whose screen does not tell it yet, while
/// `deadline` leaves the time a delivery may take. So is the answer to what an Agent asks, except
/// for its first task: the one who gives it that is the one to answer.
pub(super) fn ends(
    target: &AgentTarget,
    kind: Kind<'_>,
    caller: Option<&CallerTerminal>,
    deadline: Instant,
    signals: &ArmedSignals,
) -> Result<Ends, Failure> {
    let started = Instant::now();
    let ready = deadline
        .checked_sub(DELIVERS)
        .map_or(started, |last| last.min(started + READY));
    let mut settles = None;
    loop {
        let looked = look(target, caller, deadline, signals);
        let now = Instant::now();
        match looked {
            Ok(ends) => {
                let until = match ends.receiver.state {
                    PanelAgentState::Opening => ready,
                    PanelAgentState::Blocked if kind == Kind::Message => ready,
                    PanelAgentState::Unknown => *settles.get_or_insert(now + SETTLES),
                    _ => now,
                };
                if now >= until {
                    return Ok(ends);
                }
            }
            Err(failure)
                if now < ready
                    && (stale(&failure)
                        || failure.silent_machine().is_some()
                        || failure.kind == FailureKind::TransportLoss
                        || may_appear(target, &failure)) => {}
            Err(failure) => return Err(failure),
        }
        look_again(signals)?;
    }
}

fn look_again(signals: &ArmedSignals) -> Result<(), Failure> {
    if crate::agent_runtime::wait_backoff(signals.poll_fd(), LOOK_PAUSE) {
        Err(Failure::new(FailureKind::Cancelled))
    } else {
        Ok(())
    }
}

/// Whether `failure` found no Agent where `target` names one that may still come. A number names a
/// row of a list that was already printed.
fn may_appear(target: &AgentTarget, failure: &Failure) -> bool {
    failure.kind == FailureKind::NotFound
        && failure.failure_schema == Some(agent_projection::FAILURE_SCHEMA)
        && !matches!(
            target,
            AgentTarget::Projection {
                selector: AgentSelector::Ordinal(_)
            }
        )
}

fn look(
    target: &AgentTarget,
    caller: Option<&CallerTerminal>,
    deadline: Instant,
    signals: &ArmedSignals,
) -> Result<Ends, Failure> {
    let deadline = deadline.min(Instant::now() + query::ADMITS);
    let wake = signals.poll_fd();
    let (mut client, snapshot) = query::stream_snapshot(deadline, wake)?;
    let agents = Agents::read(&mut client, snapshot, deadline, wake)?;
    Ok(Ends {
        receiver: agents.named(&mut client, target, deadline, wake)?,
        sender: agents.caller(caller),
    })
}

impl Ends {
    /// Sends `text` once: the line that names its sender, where an Agent sends it, then the text.
    /// Where a machine did not answer, or a connection ended, before anything was typed, the
    /// delivery begins again as long as `deadline` leaves the time it may take. Returns the state
    /// the receiver was seen in once it had it.
    pub(super) fn deliver(
        &self,
        kind: Kind<'_>,
        text: &str,
        locale: Locale,
        deadline: Instant,
        signals: &mut ArmedSignals,
    ) -> Result<(super::send::Receipt, &'static str), Undelivered> {
        let message = match &self.sender {
            Caller::Agent(sender) if sender.is(&self.receiver) => return Err(Undelivered::Own),
            Caller::Agent(sender) => {
                format!("{}\n\n{text}", self.header(sender, kind, locale))
            }
            Caller::NoAgent | Caller::Unknown => text.to_owned(),
        };
        if self.receiver.state == PanelAgentState::Blocked {
            return Err(Undelivered::Blocked);
        }
        if message.len() > MAXIMUM_SEND_PASTE_BYTES {
            return Err(Undelivered::TooLong);
        }
        let terminal = &self.receiver.terminal;
        let delivered = loop {
            let ends = Instant::now() + DELIVERS;
            match agent_prompt::deliver(terminal, &message, deadline.min(ends), signals) {
                Err(failure)
                    if matches!(
                        failure.kind,
                        FailureKind::ServiceUnavailable | FailureKind::TransportLoss
                    ) && Instant::now() + DELIVERS < deadline =>
                {
                    look_again(signals).map_err(Undelivered::Failed)?;
                }
                delivered => break delivered,
            }
        };
        let Delivery { receipt, seen } = match delivered {
            Ok(delivery) => delivery,
            Err(failure) if refused_as_blocked(&failure) => return Err(Undelivered::Blocked),
            Err(failure) => return Err(Undelivered::Failed(failure)),
        };
        match seen {
            Some(Ok(state)) => Ok((receipt, state)),
            Some(Err(_)) => Err(Undelivered::Unseen(Box::new(receipt))),
            None => Err(Undelivered::NotAccepted(Box::new(receipt))),
        }
    }

    fn header(&self, sender: &Peer, kind: Kind<'_>, locale: Locale) -> String {
        let text = CliText::new(locale);
        // The files of one machine are not on another, so the line names a sender's elsewhere.
        let machine = machine_seen(&sender.machine, &self.receiver.machine);
        let from = MessagePeer {
            address: &sender.address,
            product: sender.product(),
            machine: &machine,
        };
        match kind {
            Kind::Message => text.cli_message_header(from),
            Kind::Task { name } => text.cli_task_header(from, name),
        }
    }
}

/// Whether the delivery found the Agent waiting for an answer, which it was not a moment before.
fn refused_as_blocked(failure: &Failure) -> bool {
    failure
        .details
        .as_ref()
        .and_then(|details| details.get("reason"))
        .and_then(serde_json::Value::as_str)
        == Some("agent-blocked")
}
