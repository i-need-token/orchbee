//! One message to an Agent: who gets it, who sends it, the line in front of its text that says so
//! and how to answer, and its one delivery. `agent send` and the task of `agent start` share it.
//! A message leaves no copy and no record: it is text typed into the Agent's terminal.

use super::{
    Failure, FailureKind, agent_name,
    agent_projection::{self, classify},
    agent_prompt::{self, Delivery},
    agent_screen,
    caller_context::CallerTerminal,
    command_interrupt::ArmedSignals,
    query,
    stale_retry::stale,
};
use crate::{
    agent_projection::{Row, read::Error},
    cli_outcome::AgentDisplay,
    cli_text::{CliText, MessagePeer, PeerMachine},
    invocation::{AgentSelector, AgentTarget, MAXIMUM_SEND_PASTE_BYTES, handles},
    localization::Locale,
};
use orchbee_workbench_protocol::{PanelAgentState, Snapshot, WorkbenchPlacement};
use std::time::{Duration, Instant};

/// How long a message waits for an Agent to run where it goes. The Agent may be starting, and one
/// that several Agents were told about may be started after the first of them writes to it.
const APPEARS: Duration = Duration::from_secs(30);
/// What a delivery may take: its text typed, and its Agent seen to act on it.
pub(super) const DELIVERS: Duration = Duration::from_secs(15);
/// How long a running Agent's state may stay unknown before the message goes to it all the same.
const SETTLES: Duration = Duration::from_secs(10);
const LOOK_PAUSE: Duration = Duration::from_millis(500);
/// One look at the Session.
const LOOK: Duration = Duration::from_secs(5);

/// An Agent in a terminal, as a message and what reports it name it.
#[derive(Clone, Debug)]
pub(super) struct Peer {
    /// What a command names it by: its name where every shell passes it on and no other Agent has
    /// it, else its handle.
    pub(super) address: String,
    pub(super) name: Option<String>,
    pub(super) handle: String,
    pub(super) provider: String,
    pub(super) status: &'static str,
    pub(super) terminal: String,
    presentation: String,
    machine: WorkbenchPlacement,
    opening: bool,
}

/// Who a message is from.
#[derive(Clone, Debug)]
pub(super) enum Sender {
    /// The Agent in the terminal the command runs in.
    Agent(Peer),
    /// No Agent runs there, or the command runs in no terminal of Orchbee: a person or a script.
    NoAgent,
    /// The command runs in a terminal the Session does not show, or in one of several Codex runs
    /// its commands for, so nothing tells who sends.
    Unknown,
}

/// The Agent a message goes to and who sends it, as one read of the Session shows them.
#[derive(Debug)]
pub(super) struct Ends {
    pub(super) receiver: Peer,
    pub(super) sender: Sender,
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
pub(super) enum Kind {
    Message,
    /// The first message of an Agent the sender started for it.
    Task,
}

/// Find the Agent `target` names and who sends to it. An Agent that does not run yet is waited
/// for, and so is the state of one whose screen does not tell it yet, while `deadline` leaves the
/// time a delivery may take.
pub(super) fn ends(
    target: &AgentTarget,
    caller: Option<&CallerTerminal>,
    deadline: Instant,
    signals: &ArmedSignals,
) -> Result<Ends, Failure> {
    let started = Instant::now();
    let appears = deadline
        .checked_sub(DELIVERS)
        .map_or(started, |last| last.min(started + APPEARS));
    let mut settles = None;
    loop {
        let looked = look(target, caller, signals);
        let now = Instant::now();
        match looked {
            Ok(ends) if ends.receiver.status != "unknown" => return Ok(ends),
            Ok(ends) => {
                let until = if ends.receiver.opening {
                    appears
                } else {
                    *settles.get_or_insert(now + SETTLES)
                };
                if now >= until {
                    return Ok(ends);
                }
            }
            Err(failure) if now < appears && (stale(&failure) || may_appear(target, &failure)) => {}
            Err(failure) => return Err(failure),
        }
        if crate::agent_runtime::wait_backoff(signals.poll_fd(), LOOK_PAUSE) {
            return Err(Failure::new(FailureKind::Cancelled));
        }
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
    signals: &ArmedSignals,
) -> Result<Ends, Failure> {
    let deadline = Instant::now() + LOOK;
    let wake = signals.poll_fd();
    let (mut client, snapshot) = query::stream_snapshot(deadline, wake)?;
    let named =
        query::agent_target::resolve_named(&mut client, target, Some(&snapshot), deadline, wake)?;
    let rows = agent_projection::read(&mut client, &snapshot, false, deadline, wake)?.rows;
    let receiver = rows
        .iter()
        .find(|row| agent_projection::identifies(row, &named.target))
        .ok_or_else(|| classify(Error::Changed))?;
    let receiver = peer(&snapshot, &rows, receiver)
        .ok_or_else(|| agent_projection::failure(FailureKind::NotFound, "target-not-found"))?;
    let sender = match caller {
        None => Sender::NoAgent,
        Some(caller) => match caller.presentation(&snapshot) {
            None => Sender::Unknown,
            Some(own) => rows
                .iter()
                .find(|row| row.in_presentation(&own))
                .and_then(|row| peer(&snapshot, &rows, row))
                .map_or(Sender::NoAgent, Sender::Agent),
        },
    };
    Ok(Ends { receiver, sender })
}

/// The Agent of `row`, one of the running Agents `rows`; none for one that stands in no terminal.
fn peer(snapshot: &Snapshot, rows: &[Row], row: &Row) -> Option<Peer> {
    let placement = row.placement.as_ref()?;
    let handle = agent_projection::handle(snapshot, row)?;
    let name = agent_projection::name(snapshot, row);
    let named = |name: &str| {
        rows.iter()
            .filter(|row| agent_projection::name(snapshot, row).as_deref() == Some(name))
            .count()
    };
    let address = name
        .as_deref()
        .filter(|name| handles::is_plain_name(name) && named(name) == 1)
        .unwrap_or(&handle)
        .to_owned();
    Some(Peer {
        address,
        name,
        handle,
        provider: row.provider().to_owned(),
        status: row.status(),
        terminal: placement.terminal.clone(),
        presentation: placement.presentation.clone(),
        machine: agent_name::machine(snapshot, &placement.presentation)?,
        opening: row
            .terminal()
            .is_some_and(|terminal| terminal.state == PanelAgentState::Opening),
    })
}

/// How text names `machine` to someone on the machine `from`: by the label this computer saved for
/// it, and not at all where it is the same one.
pub(super) fn machine_seen(machine: &WorkbenchPlacement, from: &WorkbenchPlacement) -> PeerMachine {
    if machine == from {
        return PeerMachine::Same;
    }
    machine
        .machine()
        .and_then(|id| query::saved_machine_labels().remove(id.as_str()))
        .map_or(PeerMachine::Other, PeerMachine::Labelled)
}

impl Peer {
    pub(super) fn product(&self) -> &str {
        crate::agent_provider::product_name(&self.provider)
    }

    /// This Agent for a failure's text, with the end of what its terminal shows.
    pub(super) fn display(&self) -> AgentDisplay {
        AgentDisplay {
            address: self.address.clone(),
            product: self.product().to_owned(),
            screen: agent_screen::visible(&self.terminal),
        }
    }

    pub(super) fn document(&self) -> serde_json::Value {
        serde_json::json!({
            "name": self.name,
            "handle": self.handle,
            "provider": self.provider,
            "terminalId": self.terminal,
        })
    }
}

impl Ends {
    /// Sends `text` once: the line that names its sender, where an Agent sends it, then the text.
    /// Returns the state the receiver was seen in once it had it.
    pub(super) fn deliver(
        &self,
        kind: Kind,
        text: &str,
        locale: Locale,
        deadline: Instant,
        signals: &mut ArmedSignals,
    ) -> Result<(super::send::Receipt, &'static str), Undelivered> {
        let message = match &self.sender {
            Sender::Agent(sender) if sender.presentation == self.receiver.presentation => {
                return Err(Undelivered::Own);
            }
            Sender::Agent(sender) => {
                format!("{}\n\n{text}", self.header(sender, kind, locale))
            }
            Sender::NoAgent | Sender::Unknown => text.to_owned(),
        };
        if self.receiver.status == "blocked" {
            return Err(Undelivered::Blocked);
        }
        if message.len() > MAXIMUM_SEND_PASTE_BYTES {
            return Err(Undelivered::TooLong);
        }
        let deadline = deadline.min(Instant::now() + DELIVERS);
        let delivered = agent_prompt::deliver(&self.receiver.terminal, &message, deadline, signals);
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

    fn header(&self, sender: &Peer, kind: Kind, locale: Locale) -> String {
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
            Kind::Task => text.cli_task_header(from, self.receiver.name.as_deref()),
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
