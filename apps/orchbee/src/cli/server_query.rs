//! The Session's `query` control request for CLI observations; it never enters the Client phase.

use orchbee_connection_handshake::{ProcessRole, QueryResult};
use orchbee_local_client_protocol::ConnectClientError;
use orchbee_local_ipc::LocalIo;
use orchbee_local_runtime::{
    ModeCheckedLocalSessionRendezvous, SessionScope, compare_product_versions,
};
use std::{cmp::Ordering, path::Path, time::Instant};

/// The `query` member that lists the restart helper's runs, which only a Server that runs a
/// person's restart itself lists.
pub(super) const RESTARTS: &str = "restarts";

/// Whether the Server whose `query` answered `result` runs a person's restart itself, so that
/// `server restart` relays the restart to it rather than run it from where it was typed.
pub(super) fn relays(result: &QueryResult) -> bool {
    result.extensions().get(RESTARTS).is_some()
}

/// Asks the Server at `endpoint` for its processes, as this build's environment.
pub(super) fn read(
    endpoint: &Path,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<QueryResult, ConnectClientError> {
    orchbee_local_client_protocol::exchange_query_before(
        endpoint,
        orchbee_local_runtime::environment_name(),
        deadline,
        wake,
    )
}

/// Asks the Server of the Session this command selects; none when it does not answer, as one that
/// does not run, which nothing here starts.
pub(super) fn selected(deadline: Instant) -> Option<QueryResult> {
    let (base, scope) = crate::local_activation::runtime_location().ok()?;
    let scope = SessionScope::parse(&scope).ok()?;
    let session = ModeCheckedLocalSessionRendezvous::validate_mode_checked(&base, scope).ok()?;
    read(session.client_socket_path(), deadline, None).ok()
}

/// The query extension naming the refusal that has held up the Session's Worker's moves for long.
const MOVES_STOPPED: &str = "moves-stopped";
/// The query extension listing the product terminals Hosts older than the Worker still run,
/// whether the Worker's moves still run, are held up or are over, and what the last move turn waited
/// for while they run.
const MOVES_LEFT: &str = "moves-left";

/// What a Session's `query` answer says about the terminals its Worker moves onto its own Terminal
/// Host: those that Hosts older than the Worker still run, the oldest such Host's version, the
/// refusal that has held its moves up for long, when one has, and, from a Server that lists them,
/// how its moves stand, what the last move turn waited for while they run, and each product terminal
/// still to move with its Host's version. A Worker before 0.1.0-beta.35 ends its moves at a failed
/// one; a later one goes on trying.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct Moves {
    pub(super) terminals: u32,
    pub(super) version: String,
    pub(super) stopped: Option<MovesStopped>,
    pub(super) state: Option<MovesState>,
    pub(super) waiting: Option<String>,
    pub(super) left: Vec<LeftTerminal>,
}

/// How the Worker's moves stand.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum MovesState {
    Running,
    /// Every terminal left has been refused for long.
    Stopped,
    /// No terminal is left that the Worker moves.
    Settled,
}

impl MovesState {
    pub(super) const fn token(self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Stopped => "stopped",
            Self::Settled => "settled",
        }
    }
}

/// A product terminal a Host older than the Worker still runs, as the Workbench binds it, and that
/// Host's version.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct LeftTerminal {
    pub(super) terminal_id: String,
    pub(super) version: String,
}

/// The step of a refused move and its reason, as the Worker's diagnostics name them.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct MovesStopped {
    pub(super) step: String,
    pub(super) reason: String,
}

/// The moves `result` describes; `None` while it lists no Worker, or no Host older than the Worker
/// runs a terminal. A `moves-stopped` member outside its grammar reads as absent, and so does a
/// `moves-left` one, a terminal in it excepted, which alone is left out, and its `waiting` member,
/// which alone reads as absent.
pub(super) fn moves(result: &QueryResult) -> Option<Moves> {
    let processes = result.processes();
    let worker = processes
        .iter()
        .find(|entry| entry.role == ProcessRole::Worker)?;
    let older = processes.iter().filter(|entry| {
        entry.role == ProcessRole::TerminalHost
            && entry.terminals > 0
            && compare_product_versions(
                entry.product_version.as_str(),
                worker.product_version.as_str(),
            ) == Ordering::Less
    });
    let version = older
        .clone()
        .map(|entry| entry.product_version.as_str())
        .min_by(|left, right| compare_product_versions(left, right))?
        .to_owned();
    let token = |value: &serde_json::Value| {
        value
            .as_str()
            .filter(|token| {
                (1..=32).contains(&token.len())
                    && token
                        .bytes()
                        .all(|byte| matches!(byte, b'a'..=b'z' | b'0'..=b'9' | b'-'))
            })
            .map(str::to_owned)
    };
    let stopped = result
        .extensions()
        .get(MOVES_STOPPED)
        .and_then(serde_json::Value::as_object)
        .filter(|fields| fields.len() == 2)
        .and_then(|fields| {
            Some(MovesStopped {
                step: token(fields.get("step")?)?,
                reason: token(fields.get("reason")?)?,
            })
        });
    let (state, waiting, left) = result
        .extensions()
        .get(MOVES_LEFT)
        .and_then(serde_json::Value::as_object)
        .and_then(|fields| {
            let state = match fields.get("state")?.as_str()? {
                "running" => MovesState::Running,
                "stopped" => MovesState::Stopped,
                "settled" => MovesState::Settled,
                _ => return None,
            };
            let waiting = fields
                .get("waiting")
                .and_then(token)
                .filter(|_| state == MovesState::Running);
            let left = fields
                .get("terminals")?
                .as_array()?
                .iter()
                .filter_map(left_terminal)
                .collect();
            Some((Some(state), waiting, left))
        })
        .unwrap_or((None, None, Vec::new()));
    Some(Moves {
        terminals: older
            .map(|entry| entry.terminals)
            .fold(0, u32::saturating_add),
        version,
        stopped,
        state,
        waiting,
        left,
    })
}

fn left_terminal(value: &serde_json::Value) -> Option<LeftTerminal> {
    let terminal_id = value.get("terminalId")?.as_str()?;
    let version = value.get("version")?.as_str()?;
    let identity = terminal_id.len() == 32
        && terminal_id
            .bytes()
            .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'));
    (identity && orchbee_connection_handshake::ProductVersion::new(version).is_ok()).then(|| {
        LeftTerminal {
            terminal_id: terminal_id.to_owned(),
            version: version.to_owned(),
        }
    })
}

/// The query extension naming how far the Session's managed machines are in installing the version
/// this computer moves to, and how many machines it lists at most.
const MACHINE_UPDATES: &str = "machine-updates";
const MACHINE_ROWS: usize = 64;

/// How far the Session's managed machines are in installing the version its Server follows: the
/// version, how many machines are still queued or installing, and each machine's state.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct MachineUpdates {
    pub(super) version: String,
    pub(super) pending: u32,
    pub(super) machines: Vec<MachineUpdate>,
}

/// One managed machine's install of the followed version.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct MachineUpdate {
    pub(super) machine: String,
    pub(super) state: String,
}

/// The machine updates `result` reports; `None` while it reports none. A `machine-updates` member
/// outside its grammar reads as absent.
pub(super) fn machine_updates(result: &QueryResult) -> Option<MachineUpdates> {
    let fields = result
        .extensions()
        .get(MACHINE_UPDATES)?
        .as_object()
        .filter(|fields| fields.len() == 3)?;
    let version = fields.get("version")?.as_str()?;
    orchbee_connection_handshake::ProductVersion::new(version).ok()?;
    let pending = u32::try_from(fields.get("pending")?.as_u64()?).ok()?;
    let machines = fields
        .get("machines")?
        .as_array()
        .filter(|machines| machines.len() <= MACHINE_ROWS)?
        .iter()
        .map(|entry| {
            let entry = entry.as_object().filter(|entry| entry.len() == 2)?;
            let machine = entry.get("machine")?.as_str()?;
            orchbee_machine_protocol::MachineId::new(machine).ok()?;
            let state = entry.get("state")?.as_str().filter(|state| {
                matches!(
                    *state,
                    "queued" | "installing" | "installed" | "failed" | "unreachable"
                )
            })?;
            Some(MachineUpdate {
                machine: machine.to_owned(),
                state: state.to_owned(),
            })
        })
        .collect::<Option<Vec<_>>>()?;
    Some(MachineUpdates {
        version: version.to_owned(),
        pending,
        machines,
    })
}
