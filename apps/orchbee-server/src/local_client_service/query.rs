//! Answers the handshake's `query` request before allocating any Client Connection state: this
//! Server first, then its Worker when the Server started it, then the Terminal Hosts connected to
//! that Worker. A Worker comes from the Server's own installation, so it shares the Server's
//! version and build. Each Host reports its own entry through the Worker; a Host that has not
//! answered by the time the reply is due is left out rather than listed with guessed facts.

use std::{
    num::NonZeroU32,
    path::Path,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::TerminalId;
use orchbee_connection_handshake::{
    AcceptorMessage, CapabilityName, CapabilitySet, ConnectionEntry, ConnectionKind, ContractName,
    Delivery, Extensions, FrameFormat, GenerationRange, InvalidValue, MAXIMUM_QUERY_PROCESSES,
    ProcessEntry, ProcessRole, ProcessState, QueryResult,
};
use orchbee_local_ipc::LocalStream;
use orchbee_machine_protocol::hub::MachineStateName;

use orchbee_server::SessionAgent;

use super::{ServerIdentity, diagnostic, send_handshake};
use crate::{
    client_connection_registry::ClientOffer,
    local_terminal_service::{LocalTerminalService, MachineUpdates, MovesEnd, SavedMachine},
};

/// How long after accepting the connection the Server waits for its Worker's Hosts, leaving the
/// rest of the candidate deadline for the reply.
const HOSTS_DUE: Duration = Duration::from_secs(1);
/// The extension that lists what each connected Client offered.
const CLIENTS: &str = "clients";
/// The extension that counts the background programs the Worker runs.
const BACKGROUND_PROGRAMS: &str = "background-programs";
/// The extension that names the step and reason of the refusal that has held the Worker's moves up
/// for long.
const MOVES_STOPPED: &str = "moves-stopped";
/// The extension that lists the product terminals still running on Hosts older than the Worker,
/// each with its Host's version, how the Worker's moves stand, and what the last move turn waited
/// for while they run.
const MOVES_LEFT: &str = "moves-left";
/// The extension that lists the Session's Agents, and how many it lists at most.
const AGENTS: &str = "agents";
const AGENT_ROWS: usize = 64;
/// The extension that counts the Session's terminals on each remote machine, and how many
/// machines it lists at most.
const MACHINES: &str = "machines";
const MACHINE_ROWS: usize = 64;
/// The extension that names the machines the Session saves and the home folder on each, and on this
/// computer, for a command in a terminal on one of those machines.
const SAVED_MACHINES: &str = "saved-machines";
/// The extension that says how far the Session's managed machines are in installing the version
/// its Server follows.
const MACHINE_UPDATES: &str = "machine-updates";
/// The extension that lists the restart helper's runs that relayed requests wait on.
const RESTARTS: &str = "restarts";

/// What the Server's lifecycle owner adds to the reply: whether this Server answers `handover`, so
/// that a restart keeps its terminals, and its restart helper's runs, while it has a helper.
pub(super) struct Served {
    pub(super) keeps_terminals: bool,
    pub(super) restarts: Option<serde_json::Value>,
}

/// Sends the `query-result` for the connection accepted at `accepted`; the caller closes the
/// connection. `clients` is what each connected Client offered.
pub(super) fn respond(
    stream: &mut LocalStream,
    identity: &ServerIdentity,
    state: ProcessState,
    terminals: &LocalTerminalService,
    accepted: Instant,
    clients: &[ClientOffer],
    served: &Served,
) {
    // Hosts follow the Worker they are connected to, so a Server that lists no Worker lists none.
    let hosts = if identity.worker.get().is_some() {
        terminals.connected_hosts(accepted + HOSTS_DUE)
    } else {
        Vec::new()
    };
    // A count the Worker does not give in time is left out, which reads as not idle.
    let programs = identity
        .worker
        .get()
        .and_then(|_| terminals.background_programs(accepted + HOSTS_DUE));
    let end = identity.worker.get().and_then(|_| terminals.moves_end());
    let waiting = identity
        .worker
        .get()
        .and_then(|_| terminals.moves_waiting());
    // The Worker shares the Server's version.
    let left = terminals.left_behind(&hosts, identity.profile.product_version.as_str());
    let agents = terminals.session_agents(AGENT_ROWS);
    let machines = terminals.machine_terminals();
    let saved = terminals.saved_machines();
    let machine_updates = terminals.machine_updates();
    let facts = Facts {
        programs,
        end,
        waiting,
        left: &left,
        agents: agents.as_deref(),
        machines: &machines,
        saved: &saved,
        machine_updates: machine_updates.as_ref(),
    };
    let built = extensions(clients, &facts)
        .and_then(|mut extensions| {
            if let Some(restarts) = &served.restarts {
                extensions.insert(CapabilityName::new(RESTARTS)?, restarts.clone())?;
            }
            Ok(extensions)
        })
        .and_then(|extensions| {
            result(
                identity,
                state,
                terminals.terminal_count(),
                hosts.into_iter().map(|host| host.entry).collect(),
                extensions,
                served.keeps_terminals,
            )
        });
    match built {
        Ok(result) => {
            let _delivered = send_handshake(stream, &AcceptorMessage::QueryResult(result));
        }
        Err(InvalidValue) => {
            diagnostic::drop_candidate(&diagnostic::Diagnostic::new("query", "build-result"));
        }
    }
}

/// What the reply's `extensions` say besides the Clients' offers.
struct Facts<'facts> {
    /// The count of background programs the Worker runs, when it gave one.
    programs: Option<u32>,
    /// How the last move turn left the Worker's moves, unless they run.
    end: Option<MovesEnd>,
    /// What the Worker's last move turn waited for, when it did.
    waiting: Option<orchbee_capability_node_protocol::TerminalMoveToken>,
    /// The product terminals still running on Hosts older than the Worker, with their Host's
    /// version.
    left: &'facts [(TerminalId, orchbee_connection_handshake::ProductVersion)],
    /// The Session's Agents, when the coordinator listed them.
    agents: Option<&'facts [SessionAgent]>,
    /// The Session's terminals on each remote machine, and whether its node serves them.
    machines: &'facts [(orchbee_workbench_protocol::WorkbenchMachineId, u32, bool)],
    /// The machines the Session saves.
    saved: &'facts [SavedMachine],
    /// How far the Session's managed machines are in installing the version it follows, while any
    /// has not installed it yet.
    machine_updates: Option<&'facts MachineUpdates>,
}

/// The reply's `extensions`: each connected Client's offer as `clients`, the count of background
/// programs the Worker runs as `background-programs` when it gave one, the step and reason of the
/// refusal that has held its moves up for long as `moves-stopped` when one has, the product
/// terminals still running on Hosts older than the Worker as `moves-left` while any does, with what
/// the last move turn waited for while the moves run, the Session's Agents as `agents` when the
/// coordinator listed them, its terminals on each remote machine as `machines`, the machines it
/// saves as `saved-machines`, and how far its managed machines are in installing the version it
/// follows as `machine-updates` while any has not installed it.
fn extensions(clients: &[ClientOffer], facts: &Facts<'_>) -> Result<Extensions, InvalidValue> {
    let Facts {
        programs,
        end,
        waiting,
        left,
        agents,
        machines,
        saved,
        machine_updates,
    } = *facts;
    let mut extensions = Extensions::new();
    let clients = clients
        .iter()
        .map(|client| {
            Ok(serde_json::json!({
                "productVersion": client.product_version,
                "generations": serde_json::to_value(client.generations).map_err(|_| InvalidValue)?,
                "capabilities": serde_json::to_value(&client.capabilities).map_err(|_| InvalidValue)?,
            }))
        })
        .collect::<Result<Vec<_>, InvalidValue>>()?;
    extensions.insert(CapabilityName::new(CLIENTS)?, clients.into())?;
    if let Some(programs) = programs {
        extensions.insert(CapabilityName::new(BACKGROUND_PROGRAMS)?, programs.into())?;
    }
    if let Some(MovesEnd::Stopped { step, reason }) = end {
        extensions.insert(
            CapabilityName::new(MOVES_STOPPED)?,
            serde_json::json!({ "step": step.as_str(), "reason": reason.as_str() }),
        )?;
    }
    if !left.is_empty() {
        let state = match end {
            None => "running",
            Some(MovesEnd::Stopped { .. }) => "stopped",
            Some(MovesEnd::Settled) => "settled",
        };
        let terminals: Vec<_> = left
            .iter()
            .map(|(terminal, version)| {
                serde_json::json!({
                    "terminalId": format!("{:032x}", u128::from_be_bytes(terminal.as_bytes())),
                    "version": version.as_str(),
                })
            })
            .collect();
        let mut moves = serde_json::json!({ "state": state, "terminals": terminals });
        if let (None, Some(waiting)) = (end, waiting) {
            moves["waiting"] = waiting.as_str().into();
        }
        extensions.insert(CapabilityName::new(MOVES_LEFT)?, moves)?;
    }
    if let Some(agents) = agents {
        let agents = agents
            .iter()
            .map(|agent| {
                Ok(serde_json::json!({
                    "presentationId": agent.presentation_id.as_str(),
                    "generation": agent.generation,
                    "hostEpoch": agent.host_epoch,
                    "hostTerminalId": agent.host_terminal_id,
                    "sequence": agent.sequence.value().to_string(),
                    "agent": agent.agent,
                    "state": serde_json::to_value(agent.state).map_err(|_| InvalidValue)?,
                    "completion": serde_json::to_value(agent.completion).map_err(|_| InvalidValue)?,
                    "workspace": agent.workspace,
                    "tab": agent.tab,
                    "panel": agent.panel,
                    "child": agent.child,
                    "label": agent.label,
                }))
            })
            .collect::<Result<Vec<_>, InvalidValue>>()?;
        extensions.insert(CapabilityName::new(AGENTS)?, agents.into())?;
    }
    let machines: Vec<_> = machines
        .iter()
        .take(MACHINE_ROWS)
        .map(|(machine, terminals, reachable)| {
            serde_json::json!({
                "machine": machine.as_str(),
                "terminals": terminals,
                "reachable": reachable,
            })
        })
        .collect();
    extensions.insert(CapabilityName::new(MACHINES)?, machines.into())?;
    let saved: Vec<_> = saved
        .iter()
        .take(MACHINE_ROWS)
        .map(|saved| {
            serde_json::json!({
                "machine": saved.machine.as_str(),
                "label": saved.label,
                "state": saved.state.map(MachineStateName::as_str),
                "home": saved.home,
            })
        })
        .collect();
    let home = std::env::home_dir();
    extensions.insert(
        CapabilityName::new(SAVED_MACHINES)?,
        serde_json::json!({ "home": home.as_deref().and_then(Path::to_str), "machines": saved }),
    )?;
    if let Some(updates) = machine_updates {
        let machines: Vec<_> = updates
            .machines
            .iter()
            .take(MACHINE_ROWS)
            .map(|(machine, state)| {
                serde_json::json!({ "machine": machine.as_str(), "state": state.as_str() })
            })
            .collect();
        extensions.insert(
            CapabilityName::new(MACHINE_UPDATES)?,
            serde_json::json!({
                "version": updates.version,
                "pending": updates.pending,
                "machines": machines,
            }),
        )?;
    }
    Ok(extensions)
}

/// The reply for `identity` in `state`, which its Worker shares, followed by at most 256 of `hosts`
/// without capabilities, `extensions`, and whether a restart keeps the Session's terminals.
pub(super) fn result(
    identity: &ServerIdentity,
    state: ProcessState,
    terminals: u32,
    hosts: Vec<ProcessEntry>,
    extensions: Extensions,
    keeps_terminals: bool,
) -> Result<QueryResult, InvalidValue> {
    let profile = &identity.profile;
    let process = |role, pid, connections| ProcessEntry {
        role,
        product_version: profile.product_version.clone(),
        build: profile.build.clone(),
        environment: profile.environment.name().clone(),
        pid,
        state,
        terminals,
        connections,
    };
    let server_pid = NonZeroU32::new(std::process::id()).ok_or(InvalidValue)?;
    let mut server = vec![
        entry(
            ConnectionKind::ClientServer.name(),
            profile.generations,
            Some(profile.capabilities.clone()),
        )?,
        entry(
            Delivery::AgentHook.name(),
            Delivery::AgentHook.supported_generations(),
            Some(CapabilitySet::default()),
        )?,
    ];
    let mut worker = vec![entry(
        ConnectionKind::WorkerHost.name(),
        ConnectionKind::WorkerHost.supported_generations(),
        None,
    )?];
    for format in FrameFormat::STREAMED {
        server.push(entry(
            format.name(),
            format.supported_generations(),
            Some(CapabilitySet::default()),
        )?);
        worker.push(entry(format.name(), format.supported_generations(), None)?);
    }
    let mut processes = vec![process(ProcessRole::Server, server_pid, sorted(server))];
    if let Some(pid) = identity.worker.get() {
        processes.push(process(ProcessRole::Worker, pid, sorted(worker)));
        let room = MAXIMUM_QUERY_PROCESSES - processes.len();
        processes.extend(hosts.into_iter().take(room).map(host));
    }
    QueryResult::new(processes, Some(keeps_terminals), extensions)
}

/// A Host's entry as a Server lists it: only the answering process states capabilities.
fn host(mut entry: ProcessEntry) -> ProcessEntry {
    for connection in &mut entry.connections {
        connection.capabilities = None;
    }
    entry.connections = sorted(entry.connections);
    entry
}

fn entry(
    name: &str,
    generations: GenerationRange,
    capabilities: Option<CapabilitySet>,
) -> Result<ConnectionEntry, InvalidValue> {
    Ok(ConnectionEntry {
        kind: ContractName::new(name)?,
        generations,
        capabilities,
    })
}

/// The reply lists each process's connections in ascending bytewise `kind` order.
fn sorted(mut entries: Vec<ConnectionEntry>) -> Vec<ConnectionEntry> {
    entries.sort_by(|left, right| left.kind.cmp(&right.kind));
    entries
}

#[cfg(test)]
mod tests;
