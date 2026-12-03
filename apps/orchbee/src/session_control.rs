//! The Sessions of this computer as `session list` and the Session switchers of the desktop window
//! and the TUI read them, and the changes those make to one Session: create, rename, stop and
//! delete. The commands and the clients render the results; nothing here prints a result.

// module-layer: workflow

mod stop;
pub(crate) mod switcher;

pub(crate) use stop::{
    Answer, Observation, SessionEnd, StopWatch, Unwatched, observe_session, stop_session,
};

use crate::cli_outcome::SessionState;
use orchbee_connection_handshake::{ProcessState, QueryResult};
use orchbee_local_client_protocol::ConnectClientError;
use orchbee_local_ipc::LocalIo;
use orchbee_local_runtime::{
    ActivationState, DataRoot, ModeCheckedLocalSessionRendezvous as Rendezvous,
    NamedSessionDeleteFailure, NamedSessionDeleteOutcome, NamedSessionEntry, RendezvousError,
    SessionCatalog as Catalog, SessionChangeFailure, SessionLifetimeObservation, SessionName,
};
use orchbee_workbench_protocol::{AgentCompletion, PanelAgentState};
use serde::{Deserialize, Serialize};
use std::{io, time::Instant};

/// The `query` extension that lists a Session's Agents, how many it lists at most, and the
/// characters of each name it carries.
const AGENTS: &str = "agents";
const AGENT_ROWS: usize = 64;
const AGENT_TEXT: usize = 64;
/// The `query` extension that counts a Session's terminals on each remote machine, and how many
/// machines it lists at most.
const MACHINES: &str = "machines";
const MACHINE_ROWS: usize = 64;

/// Whether this build offers the Session switcher, which the desktop window reaches through
/// `--desktop-sessions` and the TUI through `Ctrl+b s`: development and test builds only, until the
/// owner opens it in a release. Its New Session… makes a Session that keeps its own settings from
/// the start, so it opens only where each Session keeps its own settings.
pub(crate) fn switcher_offered() -> bool {
    !orchbee_local_runtime::is_release()
}

/// A step that could not run, with the stage a command's failure details name.
#[derive(Debug)]
pub(crate) struct Failed {
    pub(crate) error: io::Error,
    pub(crate) stage: &'static str,
}

impl Failed {
    fn at(stage: &'static str) -> impl FnOnce(io::Error) -> Self {
        move |error| Self { error, stage }
    }
}

/// The data root this invocation's environment names.
pub(crate) fn data_root() -> Result<DataRoot, Failed> {
    DataRoot::resolve(|name| std::env::var_os(name)).map_err(|_| Failed {
        error: io::ErrorKind::NotFound.into(),
        stage: "runtime-directory",
    })
}

/// Every Session of the data root, `default` first and the rest in the order they were made; none
/// on a computer where no Session ran yet.
pub(crate) fn entries(deadline: Instant) -> Result<Vec<NamedSessionEntry>, Failed> {
    let (base, _) =
        crate::local_activation::runtime_location().map_err(Failed::at("runtime-base"))?;
    let unstarted =
        crate::local_activation::runtime_base_unstarted().map_err(Failed::at("runtime-base"))?;
    let root = data_root()?;
    if unstarted {
        return Ok(Vec::new());
    }
    Catalog::list(&base, &root, deadline).map_err(Failed::at("runtime-base"))
}

/// What one reading of a Session found.
pub(crate) struct Observed {
    pub(crate) state: SessionState,
    /// The process of the Server that answered.
    pub(crate) pid: Option<u32>,
    /// The terminals that Server runs.
    pub(crate) terminals: Option<u32>,
    /// The Agents that Server lists, when it lists them.
    pub(crate) agents: Option<Vec<SessionAgent>>,
    /// The terminals of `terminals` that run on each remote machine, when that Server says.
    pub(crate) machines: Option<Vec<SessionMachine>>,
}

impl Observed {
    const fn at_rest(state: SessionState) -> Self {
        Self {
            state,
            pid: None,
            terminals: None,
            agents: None,
            machines: None,
        }
    }
}

/// How many of a Session's terminals run on one machine other than this computer, and whether that
/// machine's remote node serves them, as the Server's `query` answer counts them: what a stop's
/// confirmation says stops there or keeps running.
#[derive(Clone, Debug, Eq, PartialEq, Deserialize, Serialize)]
pub(crate) struct SessionMachine {
    pub(crate) machine: String,
    pub(crate) terminals: u32,
    pub(crate) reachable: bool,
}

/// The machines `result` counts terminals on; none when it does not say, or a row falls outside
/// the grammar.
pub(crate) fn machines(result: &QueryResult) -> Option<Vec<SessionMachine>> {
    let machines: Vec<SessionMachine> =
        serde_json::from_value(result.extensions().get(MACHINES)?.clone()).ok()?;
    (machines.len() <= MACHINE_ROWS
        && machines.iter().all(|machine| {
            (1..=AGENT_TEXT).contains(&machine.machine.chars().count()) && machine.terminals >= 1
        }))
    .then_some(machines)
}

/// The terminals a stopped Session's
/// [binding record](../../orchbee-server/docs/workbench-checkpoint.md#binding-record) says still
/// run on each remote machine: those its stop could not end there, which keep running until that
/// machine reclaims them or restarts, or the Session starts again. It reads only each node entry's
/// machine and how many terminals and recorded stops the entry holds, since the Server owns the
/// record; none when the Session keeps no record, or one this read cannot use.
fn kept_machines(entry: &NamedSessionEntry) -> Option<Vec<SessionMachine>> {
    #[derive(Deserialize)]
    struct Record {
        version: u8,
        #[serde(default)]
        extensions: Extensions,
    }
    #[derive(Default, Deserialize)]
    struct Extensions {
        #[serde(default)]
        nodes: Vec<Node>,
    }
    #[derive(Deserialize)]
    struct Node {
        machine: String,
        terminals: Vec<serde::de::IgnoredAny>,
        stops: Vec<serde::de::IgnoredAny>,
    }
    let record: Record = serde_json::from_slice(&entry.bindings().ok()??).ok()?;
    if record.version != 1 {
        return None;
    }
    let mut counts = std::collections::BTreeMap::<String, u32>::new();
    for node in record.extensions.nodes {
        let terminals = node.terminals.len().saturating_add(node.stops.len());
        let count = counts.entry(node.machine).or_default();
        *count = count.saturating_add(u32::try_from(terminals).unwrap_or(u32::MAX));
    }
    let machines: Vec<SessionMachine> = counts
        .into_iter()
        .filter(|(_, terminals)| *terminals > 0)
        .map(|(machine, terminals)| SessionMachine {
            machine,
            terminals,
            reachable: false,
        })
        .collect();
    (machines.len() <= MACHINE_ROWS
        && machines
            .iter()
            .all(|machine| (1..=AGENT_TEXT).contains(&machine.machine.chars().count())))
    .then_some(machines)
}

/// One Agent a Session's Server lists in its `query` answer, and where its terminal sits, as the
/// [connection messages](../../../schemas/connection/README.md#messages) spell it: what a
/// switcher's dot and notifications about a Session the window does not show come from.
#[derive(Clone, Debug, Eq, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SessionAgent {
    pub(crate) presentation_id: String,
    /// The terminal's incarnation, which a terminal that replaces it does not share.
    pub(crate) generation: String,
    /// Its Terminal Host's epoch and terminal, which opening the Agent checks the terminal against.
    pub(crate) host_epoch: String,
    pub(crate) host_terminal_id: String,
    /// Decimal digits that advance when the Agent's label or state changes.
    pub(crate) sequence: String,
    pub(crate) agent: String,
    pub(crate) state: PanelAgentState,
    pub(crate) completion: AgentCompletion,
    pub(crate) workspace: String,
    pub(crate) tab: String,
    /// The Panel's place among its Tab's Panels, from 1.
    pub(crate) panel: u32,
    /// The terminal's place among its Panel's child terminals, from 1; none for the primary one.
    pub(crate) child: Option<u32>,
    pub(crate) label: String,
}

impl SessionAgent {
    fn valid(&self) -> bool {
        let text = |value: &str| value.chars().count() <= AGENT_TEXT;
        let identity = |value: &str| {
            value.len() == 32
                && value
                    .bytes()
                    .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
        };
        (1..=128).contains(&self.presentation_id.len())
            && [&self.generation, &self.host_epoch, &self.host_terminal_id]
                .into_iter()
                .all(|value| identity(value))
            && self
                .sequence
                .parse::<u64>()
                .is_ok_and(|sequence| sequence.to_string() == self.sequence)
            && !self.agent.is_empty()
            && [&self.agent, &self.workspace, &self.tab, &self.label]
                .into_iter()
                .all(|value| text(value))
            && self.panel >= 1
            && self.child.is_none_or(|child| child >= 1)
    }
}

/// The Agents `result` lists; none when it lists none, or one falls outside the grammar.
fn agents(result: &QueryResult) -> Option<Vec<SessionAgent>> {
    let agents: Vec<SessionAgent> =
        serde_json::from_value(result.extensions().get(AGENTS)?.clone()).ok()?;
    (agents.len() <= AGENT_ROWS && agents.iter().all(SessionAgent::valid)).then_some(agents)
}

/// The lifecycle state of the Session `entry` names, with its Server's process and terminals while
/// one answers; the read starts nothing. `wake` ends a wait for the Server early.
pub(crate) fn observe(
    entry: &NamedSessionEntry,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<Observed, Failed> {
    let local = Failed::at("runtime-directory");
    if entry.deleting {
        return Ok(Observed::at_rest(SessionState::Deleting));
    }
    if entry.unreadable {
        return Ok(Observed::at_rest(SessionState::Unreadable));
    }
    // Activation and deletion refuse this name while two folders spell it.
    if entry.conflicted {
        return Ok(Observed::at_rest(SessionState::RecoveryRequired));
    }
    if entry
        .cold_recoverable()
        .map_err(Failed::at("runtime-directory"))?
    {
        return Ok(Observed::at_rest(SessionState::Recoverable));
    }
    let session = match Rendezvous::from_runtime_directory(&entry.runtime) {
        Ok(session) => session,
        Err(RendezvousError::System { source, .. }) if source.kind() == io::ErrorKind::NotFound => {
            let state = match entry.absent_runtime_state().map_err(local)? {
                // A Session `session create` made, or one that keeps only its settings or
                // saved machines, has never run.
                None if entry.has_folder => SessionState::Stopped,
                None => SessionState::Absent,
                Some(ActivationState::Stopped { .. }) => SessionState::Stopped,
                _ => SessionState::RecoveryRequired,
            };
            return Ok(Observed::at_rest(state));
        }
        Err(_) => return Err(local(io::ErrorKind::InvalidData.into())),
    };
    let answer = orchbee_local_client_protocol::exchange_query_before(
        session.client_socket_path(),
        orchbee_local_runtime::environment_name(),
        deadline,
        wake,
    );
    match answer {
        // The answering Server comes first.
        Ok(result) => Ok(match result.processes().first() {
            Some(server) => Observed {
                state: if server.state == ProcessState::Stopping {
                    SessionState::Stopping
                } else {
                    SessionState::Running
                },
                pid: Some(server.pid.get()),
                terminals: Some(server.terminals),
                agents: agents(&result),
                machines: machines(&result),
            },
            None => Observed::at_rest(SessionState::Running),
        }),
        Err(ConnectClientError::ConnectFailed(error))
            if matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused
            ) =>
        {
            let marker = session
                .activation_state()
                .map_err(Failed::at("runtime-directory"))?;
            let lifetime = session
                .observe_session_lifetime_lock()
                .map_err(Failed::at("runtime-directory"))?;
            let state = if entry.accepts_runtime_state(marker) {
                inactive_state(marker, lifetime)
            } else {
                SessionState::RecoveryRequired
            };
            Ok(Observed::at_rest(state))
        }
        Err(ConnectClientError::ConnectFailed(error) | ConnectClientError::Io(error)) => {
            Err(local(error))
        }
        Err(_) => Err(Failed {
            error: io::ErrorKind::InvalidData.into(),
            stage: "socket",
        }),
    }
}

pub(crate) fn inactive_state(
    marker: ActivationState,
    lifetime: SessionLifetimeObservation,
) -> SessionState {
    match (marker, lifetime) {
        (
            ActivationState::Absent,
            SessionLifetimeObservation::Absent | SessionLifetimeObservation::Free,
        ) => SessionState::Absent,
        (ActivationState::Stopped { .. }, SessionLifetimeObservation::Free) => {
            SessionState::Stopped
        }
        (ActivationState::Active, SessionLifetimeObservation::Held) => SessionState::Starting,
        _ => SessionState::RecoveryRequired,
    }
}

/// Runs one create or rename under the Session namespace lock, which activation and deletion take
/// too; a lock held past a moment refuses at once with `in-use`.
pub(crate) fn change(
    effect: impl FnOnce(&Catalog) -> Result<bool, SessionChangeFailure>,
) -> Result<Result<bool, SessionChangeFailure>, Failed> {
    // A computer where no Session ran yet has no runtime base, which the catalog lock needs.
    let base =
        crate::local_activation::prepared_runtime_base().map_err(Failed::at("runtime-base"))?;
    let root = data_root()?;
    let catalog = match Catalog::try_lock(&base, &root) {
        Ok(catalog) => catalog,
        Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
            return Ok(Err(SessionChangeFailure::InUse));
        }
        Err(error) => return Err(Failed::at("runtime-base")(error)),
    };
    Ok(effect(&catalog))
}

/// Deletes the stopped Session `name` with everything kept for it. `interrupted` is asked between
/// the deletion's steps; true ends it as interrupted.
pub(crate) fn delete(
    name: &SessionName,
    deadline: Instant,
    interrupted: impl FnMut() -> io::Result<bool>,
) -> Result<Result<NamedSessionDeleteOutcome, NamedSessionDeleteFailure>, Failed> {
    let (base, _) =
        crate::local_activation::runtime_location().map_err(Failed::at("runtime-base"))?;
    let root = data_root()?;
    let catalog = Catalog::try_lock(&base, &root).map_err(Failed::at("runtime-base"))?;
    Ok(catalog.delete(name, deadline, interrupted))
}

#[cfg(test)]
mod tests;
