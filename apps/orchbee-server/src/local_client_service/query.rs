//! Answers the handshake's `query` request before allocating any Client Connection state: this
//! Server first, then its Worker when the Server started it, then the Terminal Hosts connected to
//! that Worker. A Worker comes from the Server's own installation, so it shares the Server's
//! version and build. Each Host reports its own entry through the Worker; a Host that has not
//! answered by the time the reply is due is left out rather than listed with guessed facts.

use std::{
    num::NonZeroU32,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::TerminalMoveToken;
use orchbee_connection_handshake::{
    AcceptorMessage, CapabilityName, CapabilitySet, ConnectionEntry, ConnectionKind, ContractName,
    Delivery, Extensions, FrameFormat, GenerationRange, InvalidValue, MAXIMUM_QUERY_PROCESSES,
    ProcessEntry, ProcessRole, ProcessState, QueryResult,
};
use orchbee_local_ipc::LocalStream;

use orchbee_server::SessionAgent;

use super::{ServerIdentity, diagnostic, send_handshake};
use crate::{
    client_connection_registry::ClientOffer, local_terminal_service::LocalTerminalService,
};

/// How long after accepting the connection the Server waits for its Worker's Hosts, leaving the
/// rest of the candidate deadline for the reply.
const HOSTS_DUE: Duration = Duration::from_secs(1);
/// The extension that lists what each connected Client offered.
const CLIENTS: &str = "clients";
/// The extension that counts the background programs the Worker runs.
const BACKGROUND_PROGRAMS: &str = "background-programs";
/// The extension that names the step and reason of the failed move that stopped the Worker's moves.
const MOVES_STOPPED: &str = "moves-stopped";
/// The extension that lists the Session's Agents, and how many it lists at most.
const AGENTS: &str = "agents";
const AGENT_ROWS: usize = 64;
/// The extension that counts the Session's terminals on each remote machine, and how many
/// machines it lists at most.
const MACHINES: &str = "machines";
const MACHINE_ROWS: usize = 64;

/// Sends the `query-result` for the connection accepted at `accepted`; the caller closes the
/// connection. `clients` is what each connected Client offered, and `keeps_terminals` whether this
/// Server answers `handover`, so that a restart keeps its terminals.
pub(super) fn respond(
    stream: &mut LocalStream,
    identity: &ServerIdentity,
    state: ProcessState,
    terminals: &LocalTerminalService,
    accepted: Instant,
    clients: &[ClientOffer],
    keeps_terminals: bool,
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
    let stopped = identity
        .worker
        .get()
        .and_then(|_| terminals.moves_stopped());
    let agents = terminals.session_agents(AGENT_ROWS);
    let machines = terminals.machine_terminals();
    let facts = Facts {
        programs,
        stopped,
        agents: agents.as_deref(),
        machines: &machines,
    };
    let built = extensions(clients, &facts).and_then(|extensions| {
        result(
            identity,
            state,
            terminals.terminal_count(),
            hosts,
            extensions,
            keeps_terminals,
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
    /// The step and reason of the failed move that stopped the Worker's moves, when one did.
    stopped: Option<(TerminalMoveToken, TerminalMoveToken)>,
    /// The Session's Agents, when the coordinator listed them.
    agents: Option<&'facts [SessionAgent]>,
    /// The Session's terminals on each remote machine, and whether its node serves them.
    machines: &'facts [(orchbee_workbench_protocol::WorkbenchMachineId, u32, bool)],
}

/// The reply's `extensions`: each connected Client's offer as `clients`, the count of background
/// programs the Worker runs as `background-programs` when it gave one, the step and reason of the
/// failed move that stopped its moves as `moves-stopped` when one did, the Session's Agents as
/// `agents` when the coordinator listed them, and its terminals on each remote machine as
/// `machines`.
fn extensions(clients: &[ClientOffer], facts: &Facts<'_>) -> Result<Extensions, InvalidValue> {
    let Facts {
        programs,
        stopped,
        agents,
        machines,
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
    if let Some((step, reason)) = stopped {
        extensions.insert(
            CapabilityName::new(MOVES_STOPPED)?,
            serde_json::json!({ "step": step.as_str(), "reason": reason.as_str() }),
        )?;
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
