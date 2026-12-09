//! The Session's `query` control request for CLI observations; it never enters the Client phase.

use orchbee_connection_handshake::{ProcessRole, QueryResult};
use orchbee_local_client_protocol::ConnectClientError;
use orchbee_local_ipc::LocalIo;
use orchbee_local_runtime::compare_product_versions;
use std::{cmp::Ordering, path::Path, time::Instant};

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

/// The query extension naming the failed move that stopped the Session's Worker's moves.
const MOVES_STOPPED: &str = "moves-stopped";
/// The query extension listing the product terminals Hosts older than the Worker still run, and
/// whether the Worker's moves still run.
const MOVES_LEFT: &str = "moves-left";

/// What a Session's `query` answer says about the terminals its Worker moves onto its own Terminal
/// Host: those that Hosts older than the Worker still run, the oldest such Host's version, the
/// failed move that stopped every later move, when one did, and, from a Server that lists them,
/// whether moves still run and each product terminal they left with its Host's version.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct Moves {
    pub(super) terminals: u32,
    pub(super) version: String,
    pub(super) stopped: Option<MovesStopped>,
    pub(super) state: Option<MovesState>,
    pub(super) left: Vec<LeftTerminal>,
}

/// Whether the Worker's moves still run.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum MovesState {
    Running,
    /// A failed move stopped every later one.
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

/// The step of a failed move and its reason, as the Worker's diagnostics name them.
#[derive(Debug, Eq, PartialEq)]
pub(super) struct MovesStopped {
    pub(super) step: String,
    pub(super) reason: String,
}

/// The moves `result` describes; `None` while it lists no Worker, or no Host older than the Worker
/// runs a terminal. A `moves-stopped` member outside its grammar reads as absent, and so does a
/// `moves-left` one, a terminal in it excepted, which alone is left out.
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
    let (state, left) = result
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
            let left = fields
                .get("terminals")?
                .as_array()?
                .iter()
                .filter_map(left_terminal)
                .collect();
            Some((Some(state), left))
        })
        .unwrap_or((None, Vec::new()));
    Some(Moves {
        terminals: older
            .map(|entry| entry.terminals)
            .fold(0, u32::saturating_add),
        version,
        stopped,
        state,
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
