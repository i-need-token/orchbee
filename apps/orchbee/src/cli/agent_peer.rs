//! The running Agents of a Session as the commands that write to one or wait for several know
//! them: by what a command names each, with its program, its state, its terminal and its machine.

use super::{
    Failure, FailureKind, agent_name,
    agent_projection::{self, classify},
    caller_context::CallerTerminal,
    query, results, session_machines,
};
use crate::{
    agent_projection::{
        Row,
        read::{Checkpoint, Error},
        terminal_state,
    },
    cli_outcome::AgentDisplay,
    cli_text::PeerMachine,
    invocation::{AgentTarget, handles},
    local_client::LocalClient,
};
use orchbee_agent_observation_protocol::AgentPresentationId;
use orchbee_local_ipc::LocalIo;
use orchbee_workbench_protocol::{PanelAgentState, Snapshot, WorkbenchPlacement};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

/// How long a finished command may still ask whether an Agent ran it.
const HINT_BUDGET: Duration = Duration::from_secs(2);

/// One read of the Session's running Agents.
pub(super) struct Agents {
    snapshot: Snapshot,
    checkpoint: Checkpoint,
}

/// An Agent in a terminal.
#[derive(Clone, Debug)]
pub(super) struct Peer {
    /// What a command names it by, [`address`].
    pub(super) address: String,
    pub(super) name: Option<String>,
    pub(super) handle: String,
    pub(super) provider: String,
    pub(super) state: PanelAgentState,
    pub(super) terminal: String,
    pub(super) machine: WorkbenchPlacement,
    pub(super) presentation: String,
}

/// The Agent in the terminal a command runs in.
#[derive(Clone, Debug)]
pub(super) enum Caller {
    Agent(Peer),
    /// No Agent runs there, or the command runs in no terminal of Orchbee: a person or a script.
    NoAgent,
    /// The command runs in a terminal the Session does not show, or in one of several Codex runs
    /// its commands for, so nothing tells whose it is.
    Unknown,
}

impl Agents {
    pub(super) fn read(
        client: &mut LocalClient,
        snapshot: Snapshot,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Self, Failure> {
        let checkpoint = agent_projection::read(client, &snapshot, false, deadline, wake)?;
        Ok(Self {
            snapshot,
            checkpoint,
        })
    }

    /// The Agent `target` names.
    pub(super) fn named(
        &self,
        client: &mut LocalClient,
        target: &AgentTarget,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<Peer, Failure> {
        let snapshot = Some(&self.snapshot);
        let named =
            query::agent_target::resolve_named(client, target, snapshot, deadline, wake)?.target;
        let row = self
            .checkpoint
            .rows
            .iter()
            .find(|row| agent_projection::identifies(row, &named))
            .ok_or_else(|| classify(Error::Changed))?;
        self.peer(row)
            .ok_or_else(|| agent_projection::failure(FailureKind::NotFound, "target-not-found"))
    }

    /// The Agent `failure` could not resolve because its machine does not answer now, as this read
    /// shows it: last heard of, or running where the machine was lost since. It goes on there.
    pub(super) fn last_heard(&self, failure: &Failure) -> Option<Peer> {
        let terminal = failure.silent_terminal()?;
        (self.checkpoint.rows.iter())
            .find(|row| row.in_presentation(terminal))
            .and_then(|row| self.peer(row))
    }

    /// The Agent in the terminal `caller` runs in. That terminal runs, since the command does, also
    /// where nothing serves it yet, as for a moment after its machine lost its connection.
    pub(super) fn caller(&self, caller: Option<&CallerTerminal>) -> Caller {
        let Some(caller) = caller else {
            return Caller::NoAgent;
        };
        let Some(own) = caller.presentation(&self.snapshot) else {
            return Caller::Unknown;
        };
        (self.checkpoint.rows.iter())
            .chain(&self.checkpoint.unserved)
            .find(|row| row.in_presentation(&own))
            .and_then(|row| self.peer(row))
            .map_or(Caller::NoAgent, Caller::Agent)
    }

    /// `peer` as this read shows it; none where its terminal no longer runs its program, or nothing
    /// serves that terminal now.
    pub(super) fn again(&self, peer: &Peer) -> Option<Peer> {
        self.checkpoint
            .rows
            .iter()
            .filter(|row| !row.last_heard() && row.in_presentation(&peer.presentation))
            .filter_map(|row| self.peer(row))
            .find(|now| now.is(peer))
    }

    /// Whether `peer`, which this read does not show, has left its terminal: the terminal is gone,
    /// or a Worker serves it without that Agent. While no Worker serves it, as during an update or
    /// with its machine disconnected, nothing tells.
    pub(super) fn left(
        &self,
        client: &mut LocalClient,
        peer: &Peer,
        deadline: Instant,
        wake: Option<LocalIo<'_>>,
    ) -> Result<bool, Failure> {
        if agent_name::machine(&self.snapshot, &peer.presentation).is_none() {
            return Ok(true);
        }
        let presentation = AgentPresentationId::parse(&peer.presentation)
            .map_err(|_| Failure::new(FailureKind::ProtocolInvalid))?;
        let snapshot = &self.snapshot;
        query::terminal_agent::current(client, snapshot, &presentation, deadline, wake)
            .map(|served| served.is_some())
    }

    /// Where a document says its Agents were read.
    pub(super) fn source(&self) -> Value {
        agent_projection::source(&self.snapshot, &self.checkpoint)
    }

    /// The Agent of `row`; none for one that stands in no terminal.
    fn peer(&self, row: &Row) -> Option<Peer> {
        let snapshot = &self.snapshot;
        let placement = row.placement.as_ref()?;
        Some(Peer {
            address: address(snapshot, &placement.presentation)?,
            name: agent_projection::name(snapshot, row),
            handle: agent_projection::handle(snapshot, row)?,
            provider: row.provider().to_owned(),
            state: row.state(),
            terminal: placement.terminal.clone(),
            machine: agent_name::machine(snapshot, &placement.presentation)?,
            presentation: placement.presentation.clone(),
        })
    }
}

impl Peer {
    /// Whether `other` is the same Agent: the same program in the same terminal.
    pub(super) fn is(&self, other: &Self) -> bool {
        self.presentation == other.presentation && self.provider == other.provider
    }

    pub(super) fn product(&self) -> &str {
        crate::agent_provider::product_name(&self.provider)
    }

    /// Its state as `agent list` words it.
    pub(super) fn status(&self) -> &'static str {
        terminal_state(self.state)
    }

    /// This Agent for a text, with the rows `screen` of its terminal.
    pub(super) fn display(&self, screen: Vec<String>) -> AgentDisplay {
        AgentDisplay {
            address: self.address.clone(),
            product: self.product().to_owned(),
            screen,
            unreachable: session_machines::away(&self.machine),
        }
    }

    pub(super) fn document(&self) -> Value {
        json!({
            "name": self.name,
            "handle": self.handle,
            "provider": self.provider,
            "terminalId": self.terminal,
        })
    }
}

/// Whether the command runs in the terminal of an Agent, for a hint a person has no use for: where
/// the Session does not say in time, it is left out.
pub(super) fn called_by_agent() -> bool {
    let Ok(Some(caller)) = CallerTerminal::read_optional(|name| std::env::var_os(name)) else {
        return false;
    };
    let deadline = Instant::now() + HINT_BUDGET;
    let agents = query::snapshot_session_until(deadline)
        .and_then(|(mut client, _, snapshot)| Agents::read(&mut client, snapshot, deadline, None));
    agents.is_ok_and(|agents| matches!(agents.caller(Some(&caller)), Caller::Agent(_)))
}

/// What a command names the Agent in the terminal `presentation` by: its name where every shell
/// passes that on and no other terminal has it, else its handle.
pub(super) fn address(snapshot: &Snapshot, presentation: &str) -> Option<String> {
    agent_name::of(snapshot, presentation)
        .filter(|name| {
            handles::is_plain_name(name) && agent_name::titled(snapshot, name).len() == 1
        })
        .map(str::to_owned)
        .or_else(|| results::presentation_handle(snapshot, presentation))
}

/// How text names `machine` to someone on the machine `from`: by the label the Session saved for
/// it, and not at all where it is the same one.
pub(super) fn machine_seen(machine: &WorkbenchPlacement, from: &WorkbenchPlacement) -> PeerMachine {
    if machine == from {
        return PeerMachine::Same;
    }
    let Some(id) = machine.machine() else {
        return PeerMachine::Local;
    };
    session_machines::labels()
        .remove(id.as_str())
        .map_or(PeerMachine::Other, PeerMachine::Labelled)
}
