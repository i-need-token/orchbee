//! The binding record: which running terminal each Presentation shows and what this Server issued
//! for it, kept in the Session folder so that a Server that did not create those terminals can adopt
//! them from their Host. The checkpoint saver writes it while the Server runs and exactly at every
//! final capture; the local runtime carries its bytes. It belongs to the class of `session.json`:
//! version 1, an `extensions` object written back unchanged, read by two installed versions at
//! once, never restored from a backup. A reader that cannot use a record treats it as absent. The
//! Session's remote nodes and their terminals ride in `extensions` under `nodes`, which this build
//! reads and writes; a `nodes` member it cannot use reads as no node. The Agent recognitions the
//! writer proved ride there under `agents` the same way: each names a terminal, the process its
//! Agent runs as by identifier and creation time, the provider, the image that named it, and the
//! SHA-256 digest of that process's command line, so an adopting Server keeps recognising an Agent
//! whose image an updater renamed while that process reads with the same command line. An `agents`
//! member this build cannot use reads as none. The remote ports forwarded to this computer ride
//! there under `forwards` the same way, each with the machine, its port and the port here, and the
//! starts of Agents by other Agents under `starts`, and the runs in a conversation that a line of the
//! Server's own opened under `conversations`.

use std::{
    collections::BTreeSet,
    num::{NonZeroU16, NonZeroU32, NonZeroU64},
};

use orchbee_agent_observation_protocol::AgentReportProvider;
use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptBindingState, AdoptCloseInFlight, AdoptHostProcess, HostCreationId,
    HostEpoch, HostTerminalId, HostTerminalIdentity, LifecycleStepOrdinal, OperationId,
    TerminalFence, TerminalId, WorkerId,
};
use orchbee_client_server_protocol::{
    Geometry, LaunchProfileProvenance, LaunchSelection, RequestId,
};
use orchbee_local_runtime::{HostPresence, HostSlotPresence, MAXIMUM_BINDING_RECORD_BYTES};
use orchbee_workbench_protocol::{
    PortForward, PresentationLaunchProgram, TerminalPresentationId, WorkbenchMachineId,
};
use serde::{Deserialize, Serialize};

mod conversations;
mod starts;
pub(crate) use conversations::RecordedConversation;
pub(crate) use starts::{RecordedRun, RecordedStart};

const VERSION: u8 = 1;
/// The most Hosts one record names: a Session's four slots, and as many that ended.
const MAXIMUM_HOSTS: usize = 8;
const MAXIMUM_TERMINALS: usize = crate::terminal_coordinator::MAXIMUM_TERMINAL_BINDINGS;
/// How far past the recorded next identity an adopting Server starts allocating: the writer may have
/// issued identities after its last write, and the Host may hold receipts naming them.
const ADOPTION_IDENTITY_MARGIN: u128 = 1 << 64;
/// The `extensions` member that holds the Session's remote nodes.
const NODES: &str = "nodes";
/// The `extensions` member that holds the Agent recognitions the writer proved.
const AGENTS: &str = "agents";
/// The `extensions` member that holds the remote ports forwarded to this computer.
const FORWARDS: &str = "forwards";

/// One binding record.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct BindingRecord {
    /// The activation of the generation that wrote it: a diagnostic, never proof of validity, which
    /// only a match with the running Host gives.
    pub(crate) activation_id: [u8; 16],
    /// The Session Worker every recorded binding was issued to.
    pub(crate) worker_id: WorkerId,
    /// The identity the writer would have allocated next.
    pub(crate) next_identity: u128,
    pub(crate) hosts: Vec<RecordedHost>,
    pub(crate) terminals: Vec<RecordedTerminal>,
    /// The Session's remote nodes, kept in `extensions` under `nodes`.
    pub(crate) nodes: Vec<RecordedNode>,
    /// The Agent recognitions the writer proved, kept in `extensions` under `agents`.
    pub(crate) agents: Vec<RecordedAgent>,
    /// The remote ports forwarded to this computer, kept in `extensions` under `forwards`.
    pub(crate) forwards: Vec<PortForward>,
    /// The starts of Agents by other Agents, kept in `extensions` under `starts`.
    pub(crate) starts: Vec<RecordedStart>,
    /// The runs in a conversation a line of the Server's own opened, kept in `extensions` under
    /// `conversations`.
    pub(crate) conversations: Vec<RecordedConversation>,
    /// Members a later release added, kept unread and written back unchanged.
    pub(crate) extensions: serde_json::Map<String, serde_json::Value>,
}

/// One Agent recognition the writer proved: the terminal it was proved in, by the Worker id and
/// product Terminal ID its Presentation binding names, the process the Agent runs as on that
/// terminal's machine, the provider, the image that named it, and the SHA-256 digest of the
/// process's command line as its Host reported it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RecordedAgent {
    pub(crate) worker_id: String,
    pub(crate) terminal_id: String,
    pub(crate) pid: u32,
    pub(crate) creation_time: u64,
    pub(crate) provider: AgentReportProvider,
    pub(crate) image: String,
    pub(crate) command_line: [u8; 32],
}

/// A Host the recorded terminals run in.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct RecordedHost {
    /// The process the Session record registered; POSIX registers none.
    pub(crate) process: Option<AdoptHostProcess>,
    /// The epoch its terminals' identities carry; none before any terminal reported one.
    pub(crate) epoch: Option<HostEpoch>,
}

/// One recorded terminal: the fields an adoption sends for it, plus what a Server needs to serve it
/// as the Server that created it did.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RecordedTerminal {
    /// The product Terminal ID, its Host identity, its state, the highest fence the Server issued
    /// for it and the Close in flight, if any.
    pub(crate) binding: AdoptBinding,
    /// The geometry it started at, exactly when it started.
    pub(crate) geometry: Option<Geometry>,
    /// The creation request it answers, which a Client's start names.
    pub(crate) create_request: RequestId,
    pub(crate) presentation_id: TerminalPresentationId,
    pub(crate) launch_program: Option<PresentationLaunchProgram>,
    pub(crate) deferred: bool,
    /// Whether the Session closes its Panel after an exit with code 0.
    pub(crate) closes_on_exit: bool,
    pub(crate) profile: Option<LaunchProfileProvenance>,
    pub(crate) launch_selection: Option<LaunchSelection>,
}

impl RecordedTerminal {
    /// The settled binding a Server that adopted this terminal's Host enters for it in `worker`'s
    /// generation, as the coordinator that created it kept it, without the Close in flight.
    pub(crate) fn recorded_binding(
        &self,
        worker: crate::terminal_coordinator::WorkerPlacement,
    ) -> crate::terminal_coordinator::RecordedBinding {
        crate::terminal_coordinator::RecordedBinding {
            reference: self.create_request.clone(),
            binding: AdoptBinding {
                close: None,
                ..self.binding
            },
            worker,
            geometry: self.geometry,
            deferred: self.deferred,
            closes_on_exit: self.closes_on_exit,
            profile_provenance: self.profile.clone(),
            launch_selection: self.launch_selection.clone(),
            stop: false,
        }
    }
}

/// A remote node of the Session and its terminals there: each one a Presentation shows, and each
/// one whose stop is recorded. The node's Worker finds its own Host, so the entry names none.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RecordedNode {
    pub(crate) machine: WorkbenchMachineId,
    /// The id every Worker of the node connects with.
    pub(crate) worker_id: WorkerId,
    pub(crate) terminals: Vec<RecordedTerminal>,
    pub(crate) stops: Vec<RecordedNodeStop>,
}

/// A terminal of a remote node whose stop is recorded, by a Close while no Worker of the node served
/// it or by a Session stop that left it running: what an adoption sends for it, and what the
/// coordinator enters it with again until the stop is carried out.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RecordedNodeStop {
    /// Its product Terminal ID, Host identity, state and highest fence; never a Close in flight.
    pub(crate) binding: AdoptBinding,
    /// The geometry it started at, exactly when it started.
    pub(crate) geometry: Option<Geometry>,
    pub(crate) create_request: RequestId,
    pub(crate) deferred: bool,
}

impl RecordedNode {
    /// This node once a Session stop left its terminals running: each becomes a recorded stop,
    /// which the node's next Worker carries out before it serves, so the Session's next start ends
    /// it before anything else there.
    fn stopped(self) -> Self {
        let mut stops = self.stops;
        stops.extend(self.terminals.into_iter().map(|terminal| RecordedNodeStop {
            binding: AdoptBinding {
                close: None,
                ..terminal.binding
            },
            geometry: terminal.geometry,
            create_request: terminal.create_request,
            deferred: terminal.deferred,
        }));
        Self {
            terminals: Vec::new(),
            stops,
            ..self
        }
    }
}

impl RecordedNodeStop {
    /// The binding a Server enters for this terminal in `worker`'s generation, holding its stop.
    pub(crate) fn recorded_binding(
        &self,
        worker: crate::terminal_coordinator::WorkerPlacement,
    ) -> crate::terminal_coordinator::RecordedBinding {
        crate::terminal_coordinator::RecordedBinding {
            reference: self.create_request.clone(),
            binding: AdoptBinding {
                close: None,
                ..self.binding
            },
            worker,
            geometry: self.geometry,
            deferred: self.deferred,
            closes_on_exit: false,
            profile_provenance: None,
            launch_selection: None,
            stop: true,
        }
    }
}

/// A Host the binding writer observed running, as the Session record registers it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct RunningHost {
    /// Windows registers its process, POSIX none.
    pub(crate) process: Option<AdoptHostProcess>,
    /// The epoch its Worker recorded once connected; none before one did.
    pub(crate) epoch: Option<HostEpoch>,
}

/// The process a Session record registers as its ID and creation time, in protocol terms.
pub(crate) fn registered_process((pid, creation): (u32, u64)) -> Option<AdoptHostProcess> {
    Some(AdoptHostProcess {
        process_id: NonZeroU32::new(pid)?,
        creation_time: NonZeroU64::new(creation)?,
    })
}

/// What the coordinator settled, joined with the Workbench, in one look.
#[derive(Clone, Debug)]
pub(crate) struct Capture {
    pub(crate) worker_id: WorkerId,
    pub(crate) next_identity: Option<u128>,
    pub(crate) terminals: Vec<RecordedTerminal>,
    /// Each remote node that holds a settled terminal of the Session.
    pub(crate) nodes: Vec<RecordedNode>,
    /// The Agent recognitions the coordinator proved.
    pub(crate) agents: Vec<RecordedAgent>,
    /// The remote ports forwarded to this computer.
    pub(crate) forwards: Vec<PortForward>,
    /// The starts of Agents by other Agents.
    pub(crate) starts: Vec<RecordedStart>,
    /// The runs in a conversation a line of the Server's own opened.
    pub(crate) conversations: Vec<RecordedConversation>,
}

impl Capture {
    /// What a Session stop leaves of this capture once this computer's Host ended and the remote
    /// nodes whose Worker ids `ended` names ended their terminals: no terminal of this computer, no
    /// forwarded port, and each other node with every terminal it keeps running as a recorded stop.
    pub(crate) fn after_session_stop(self, ended: &[WorkerId]) -> Self {
        Self {
            terminals: Vec::new(),
            forwards: Vec::new(),
            nodes: self
                .nodes
                .into_iter()
                .filter(|node| !ended.contains(&node.worker_id))
                .map(RecordedNode::stopped)
                .collect(),
            ..self
        }
    }
}

impl BindingRecord {
    /// The record a generation writes from `capture` while `hosts` run. A terminal is recorded
    /// only with a Host that serves its epoch: the epoch the Host recorded, or for the one Host that
    /// recorded none, the epoch every terminal no recorded epoch names shares. When they share none,
    /// or several Hosts recorded none, those terminals are left out and `true` comes back so the
    /// writer can report it. With `keeper`, the Session's Keeper may keep the programs of a Host that
    /// ended, so once every running Host's epoch is known each other one is recorded as a Host
    /// without a process, which the next generation recovers. A remote node's terminals run in no
    /// Host of this computer and are recorded as captured.
    pub(crate) fn assemble(
        activation_id: [u8; 16],
        capture: Capture,
        hosts: &[RunningHost],
        keeper: bool,
        extensions: serde_json::Map<String, serde_json::Value>,
    ) -> (Self, bool) {
        let Capture {
            worker_id,
            next_identity,
            mut terminals,
            nodes,
            agents,
            forwards,
            starts,
            conversations,
        } = capture;
        let known: Vec<HostEpoch> = hosts.iter().filter_map(|host| host.epoch).collect();
        let mut others = terminals
            .iter()
            .map(|terminal| terminal.binding.identity.host_epoch())
            .filter(|epoch| !known.contains(epoch));
        let other = others.next();
        let shared = others.all(|epoch| Some(epoch) == other);
        let unrecorded = hosts.iter().filter(|host| host.epoch.is_none()).count();
        let (lone, mixed) = match other {
            // The Host of these no longer runs.
            Some(_) if unrecorded == 0 => (None, false),
            Some(epoch) if unrecorded == 1 && shared => (Some(epoch), false),
            Some(_) => (None, true),
            None => (None, false),
        };
        let mut hosts: Vec<RecordedHost> = hosts
            .iter()
            .map(|host| RecordedHost {
                process: host.process,
                epoch: host.epoch.or(lone),
            })
            .collect();
        if keeper && unrecorded == 0 {
            for terminal in &terminals {
                let epoch = Some(terminal.binding.identity.host_epoch());
                if hosts.len() < MAXIMUM_HOSTS && hosts.iter().all(|host| host.epoch != epoch) {
                    hosts.push(RecordedHost {
                        process: None,
                        epoch,
                    });
                }
            }
        }
        terminals.retain(|terminal| {
            hosts
                .iter()
                .any(|host| host.epoch == Some(terminal.binding.identity.host_epoch()))
        });
        (
            Self {
                activation_id,
                worker_id,
                next_identity: next_identity.unwrap_or(u128::MAX),
                hosts,
                terminals,
                nodes,
                agents,
                forwards,
                starts,
                conversations,
                extensions,
            },
            mixed,
        )
    }

    /// Gives `host`, a Host slot of the Session record, the epoch this record names its running Host
    /// with, which that Host's Worker may not have recorded there.
    pub(crate) fn name_epoch(&self, host: &mut HostSlotPresence) {
        let HostPresence::Running(Some(process)) = host.presence else {
            return;
        };
        let process = registered_process(process);
        let named = self
            .hosts
            .iter()
            .find(|named| process.is_some() && named.process == process);
        if let Some(epoch) = named.and_then(|named| named.epoch) {
            host.epoch = Some(epoch.as_bytes());
        }
    }

    /// The identity a Server that adopts this record's Host allocates from; none when none is left.
    /// Every recorded terminal's identity lies below the recorded next identity.
    pub(crate) fn identity_floor(&self) -> Option<u128> {
        self.next_identity.checked_add(ADOPTION_IDENTITY_MARGIN)
    }

    /// The same record without the explicit programs the terminals launched, the Agent recognitions,
    /// the starts of Agents by other Agents and the runs in a conversation a line opened, which are
    /// the only large members; a record over the bound is written this way.
    pub(crate) fn without_large_members(&self) -> Self {
        let mut record = self.clone();
        let nodes = record.nodes.iter_mut().flat_map(|node| &mut node.terminals);
        for terminal in record.terminals.iter_mut().chain(nodes) {
            terminal.launch_selection = None;
        }
        record.agents.clear();
        record.starts.clear();
        record.conversations.clear();
        record
    }
}

/// The record's bytes, or `None` when they would exceed the bound.
pub(crate) fn encode(record: &BindingRecord) -> Option<Vec<u8>> {
    let bytes = serde_json::to_vec(&Stored::from(record)).ok()?;
    (bytes.len() <= MAXIMUM_BINDING_RECORD_BYTES).then_some(bytes)
}

/// The record `bytes` hold, or `None` when this build cannot use them: another version, an unknown
/// member outside `extensions`, or contents that contradict each other.
pub(crate) fn decode(bytes: &[u8]) -> Option<BindingRecord> {
    if bytes.len() > MAXIMUM_BINDING_RECORD_BYTES {
        return None;
    }
    serde_json::from_slice::<Stored>(bytes).ok()?.admit()
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Stored {
    version: u8,
    /// Fields a later release added, kept unread; two installed versions read this record at once.
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    extensions: serde_json::Map<String, serde_json::Value>,
    activation_id: String,
    worker_id: String,
    next_identity: String,
    hosts: Vec<StoredHost>,
    terminals: Vec<StoredTerminal>,
}

/// An Agent recognition, as `extensions` holds it under `agents`.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredAgent {
    worker_id: String,
    terminal_id: String,
    pid: u32,
    creation_time: u64,
    /// The provider's native id.
    provider: String,
    image: String,
    /// The hexadecimal SHA-256 digest of the command line.
    command_line: String,
}

/// A forwarded port, as `extensions` holds it under `forwards`.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredForward {
    machine: String,
    port: NonZeroU16,
    local_port: NonZeroU16,
}

impl From<&PortForward> for StoredForward {
    fn from(forward: &PortForward) -> Self {
        Self {
            machine: forward.machine.as_str().to_owned(),
            port: forward.port,
            local_port: forward.local_port,
        }
    }
}

/// The forwards `forwards` names, or `None` when this build cannot use them.
fn admit_forwards(forwards: serde_json::Value) -> Option<Vec<PortForward>> {
    serde_json::from_value::<Vec<StoredForward>>(forwards)
        .ok()?
        .into_iter()
        .map(|forward| {
            Some(PortForward {
                machine: WorkbenchMachineId::parse(&forward.machine).ok()?,
                port: forward.port,
                local_port: forward.local_port,
            })
        })
        .collect()
}

/// A remote node, as `extensions` holds it under `nodes`.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredNode {
    machine: String,
    worker_id: String,
    terminals: Vec<StoredTerminal>,
    stops: Vec<StoredStop>,
}

/// A terminal whose recorded stop a remote node's next Worker carries out.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredStop {
    terminal_id: String,
    create_request: String,
    host: StoredHostTerminal,
    phase: StoredPhase,
    #[serde(deserialize_with = "Option::deserialize")]
    geometry: Option<StoredGeometry>,
    fence: u64,
    deferred: bool,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredHost {
    #[serde(deserialize_with = "Option::deserialize")]
    process: Option<StoredProcess>,
    #[serde(deserialize_with = "Option::deserialize")]
    epoch: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredProcess {
    pid: u32,
    creation_time: u64,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredTerminal {
    terminal_id: String,
    create_request: String,
    presentation_id: String,
    #[serde(deserialize_with = "Option::deserialize")]
    launch_program: Option<String>,
    host: StoredHostTerminal,
    phase: StoredPhase,
    #[serde(deserialize_with = "Option::deserialize")]
    geometry: Option<StoredGeometry>,
    fence: u64,
    deferred: bool,
    /// The record's name from when only an interactive Shell closed on exit, kept so that both
    /// installed versions read the same member.
    #[serde(rename = "interactive_shell")]
    closes_on_exit: bool,
    #[serde(deserialize_with = "Option::deserialize")]
    profile: Option<StoredProfile>,
    #[serde(deserialize_with = "Option::deserialize")]
    launch_selection: Option<StoredSelection>,
    #[serde(deserialize_with = "Option::deserialize")]
    close: Option<StoredClose>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredHostTerminal {
    creation_id: String,
    epoch: String,
    terminal_id: String,
}

#[derive(Clone, Copy, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum StoredPhase {
    AwaitingStart,
    Started,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredGeometry {
    columns: u16,
    rows: u16,
    cell_width: u16,
    cell_height: u16,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredProfile {
    id: String,
    catalog_revision: u64,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredSelection {
    executable: String,
    arguments: Vec<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredClose {
    operation_id: String,
    attempt_generation: u64,
    step: u8,
    effect_unknown: bool,
}

impl From<&BindingRecord> for Stored {
    fn from(record: &BindingRecord) -> Self {
        let mut extensions = record.extensions.clone();
        let nodes: Vec<StoredNode> = record.nodes.iter().map(StoredNode::from).collect();
        if !nodes.is_empty()
            && let Ok(nodes) = serde_json::to_value(nodes)
        {
            extensions.insert(NODES.to_owned(), nodes);
        }
        let agents: Vec<StoredAgent> = record.agents.iter().map(StoredAgent::from).collect();
        if !agents.is_empty()
            && let Ok(agents) = serde_json::to_value(agents)
        {
            extensions.insert(AGENTS.to_owned(), agents);
        }
        let forwards: Vec<StoredForward> =
            record.forwards.iter().map(StoredForward::from).collect();
        if !forwards.is_empty()
            && let Ok(forwards) = serde_json::to_value(forwards)
        {
            extensions.insert(FORWARDS.to_owned(), forwards);
        }
        if let Some(starts) = starts::store(&record.starts) {
            extensions.insert(starts::STARTS.to_owned(), starts);
        }
        if let Some(conversations) = conversations::store(&record.conversations) {
            extensions.insert(conversations::CONVERSATIONS.to_owned(), conversations);
        }
        Self {
            version: VERSION,
            extensions,
            activation_id: hex(record.activation_id),
            worker_id: hex(record.worker_id.as_bytes()),
            next_identity: hex(record.next_identity.to_be_bytes()),
            hosts: record
                .hosts
                .iter()
                .map(|host| StoredHost {
                    process: host.process.map(|process| StoredProcess {
                        pid: process.process_id.get(),
                        creation_time: process.creation_time.get(),
                    }),
                    epoch: host.epoch.map(|epoch| hex(epoch.as_bytes())),
                })
                .collect(),
            terminals: record.terminals.iter().map(StoredTerminal::from).collect(),
        }
    }
}

impl From<&RecordedAgent> for StoredAgent {
    fn from(agent: &RecordedAgent) -> Self {
        Self {
            worker_id: agent.worker_id.clone(),
            terminal_id: agent.terminal_id.clone(),
            pid: agent.pid,
            creation_time: agent.creation_time,
            provider: agent.provider.native_provider_id().to_owned(),
            image: agent.image.clone(),
            command_line: agent
                .command_line
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect(),
        }
    }
}

impl StoredAgent {
    fn admit(self) -> Option<RecordedAgent> {
        identity(&self.worker_id)?;
        identity(&self.terminal_id)?;
        Some(RecordedAgent {
            provider: AgentReportProvider::from_native_provider_id(&self.provider)?,
            command_line: digest(&self.command_line)?,
            image: (!self.image.is_empty()).then_some(self.image)?,
            worker_id: self.worker_id,
            terminal_id: self.terminal_id,
            pid: self.pid,
            creation_time: self.creation_time,
        })
    }
}

/// The Agent recognitions `agents` names, or `None` when this build cannot use them: a shape it
/// does not know, more than the bound, or one it cannot read.
fn admit_agents(agents: serde_json::Value) -> Option<Vec<RecordedAgent>> {
    let stored: Vec<StoredAgent> = serde_json::from_value(agents).ok()?;
    if stored.len() > MAXIMUM_TERMINALS {
        return None;
    }
    stored.into_iter().map(StoredAgent::admit).collect()
}

impl From<&RecordedNode> for StoredNode {
    fn from(node: &RecordedNode) -> Self {
        Self {
            machine: node.machine.as_str().to_owned(),
            worker_id: hex(node.worker_id.as_bytes()),
            terminals: node.terminals.iter().map(StoredTerminal::from).collect(),
            stops: node.stops.iter().map(StoredStop::from).collect(),
        }
    }
}

impl From<&RecordedNodeStop> for StoredStop {
    fn from(stop: &RecordedNodeStop) -> Self {
        Self {
            terminal_id: hex(stop.binding.terminal_id.as_bytes()),
            create_request: stop.create_request.as_str().to_owned(),
            host: StoredHostTerminal::from(stop.binding.identity),
            phase: StoredPhase::from(stop.binding.state),
            geometry: stop.geometry.map(StoredGeometry::from),
            fence: stop.binding.fence.get(),
            deferred: stop.deferred,
        }
    }
}

impl From<HostTerminalIdentity> for StoredHostTerminal {
    fn from(identity: HostTerminalIdentity) -> Self {
        Self {
            creation_id: hex(identity.creation_id().as_bytes()),
            epoch: hex(identity.host_epoch().as_bytes()),
            terminal_id: hex(identity.terminal_id().as_bytes()),
        }
    }
}

impl From<AdoptBindingState> for StoredPhase {
    fn from(state: AdoptBindingState) -> Self {
        match state {
            AdoptBindingState::AwaitingStart => Self::AwaitingStart,
            AdoptBindingState::Started => Self::Started,
        }
    }
}

impl From<Geometry> for StoredGeometry {
    fn from(geometry: Geometry) -> Self {
        Self {
            columns: geometry.columns(),
            rows: geometry.rows(),
            cell_width: geometry.cell_pixel_width(),
            cell_height: geometry.cell_pixel_height(),
        }
    }
}

impl From<&RecordedTerminal> for StoredTerminal {
    fn from(terminal: &RecordedTerminal) -> Self {
        Self {
            terminal_id: hex(terminal.binding.terminal_id.as_bytes()),
            create_request: terminal.create_request.as_str().to_owned(),
            presentation_id: terminal.presentation_id.as_str().to_owned(),
            launch_program: terminal
                .launch_program
                .as_ref()
                .map(|program| program.as_str().to_owned()),
            host: StoredHostTerminal::from(terminal.binding.identity),
            phase: StoredPhase::from(terminal.binding.state),
            geometry: terminal.geometry.map(StoredGeometry::from),
            fence: terminal.binding.fence.get(),
            deferred: terminal.deferred,
            closes_on_exit: terminal.closes_on_exit,
            profile: terminal.profile.as_ref().map(|profile| StoredProfile {
                id: profile.profile_id().to_owned(),
                catalog_revision: profile.catalog_revision(),
            }),
            launch_selection: terminal
                .launch_selection
                .as_ref()
                .map(|selection| StoredSelection {
                    executable: selection.executable().to_owned(),
                    arguments: selection.arguments().to_vec(),
                }),
            close: terminal.binding.close.map(|close| StoredClose {
                operation_id: hex(close.close_operation_id.as_bytes()),
                attempt_generation: close.attempt_generation.get(),
                step: close.step_ordinal.get(),
                effect_unknown: close.step_effect_unknown,
            }),
        }
    }
}

impl Stored {
    fn admit(mut self) -> Option<BindingRecord> {
        let nodes = self.extensions.remove(NODES);
        let agents = self.extensions.remove(AGENTS);
        let forwards = self.extensions.remove(FORWARDS);
        let starts = self.extensions.remove(starts::STARTS);
        let conversations = self.extensions.remove(conversations::CONVERSATIONS);
        if self.version != VERSION
            || self.hosts.len() > MAXIMUM_HOSTS
            || self.terminals.len() > MAXIMUM_TERMINALS
        {
            return None;
        }
        let activation_id = identity(&self.activation_id)?;
        let worker_id = WorkerId::from_bytes(identity(&self.worker_id)?).ok()?;
        let next_identity = u128::from_be_bytes(identity(&self.next_identity)?);
        let hosts = self
            .hosts
            .into_iter()
            .map(StoredHost::admit)
            .collect::<Option<Vec<_>>>()?;
        let epochs: Vec<HostEpoch> = hosts.iter().filter_map(|host| host.epoch).collect();
        if !distinct(epochs.iter()) {
            return None;
        }
        let terminals = self
            .terminals
            .into_iter()
            .map(StoredTerminal::admit)
            .collect::<Option<Vec<_>>>()?;
        let consistent = terminals.iter().all(|terminal| {
            epochs.contains(&terminal.binding.identity.host_epoch())
                && u128::from_be_bytes(terminal.binding.terminal_id.as_bytes()) < next_identity
        }) && distinct(
            terminals
                .iter()
                .map(|terminal| terminal.binding.terminal_id),
        ) && distinct(terminals.iter().map(|terminal| &terminal.create_request))
            && distinct(terminals.iter().map(|terminal| &terminal.presentation_id))
            && distinct(terminals.iter().map(|terminal| {
                let identity = terminal.binding.identity;
                (identity.host_epoch(), identity.terminal_id())
            }));
        let mut record = consistent.then_some(BindingRecord {
            activation_id,
            worker_id,
            next_identity,
            hosts,
            terminals,
            nodes: Vec::new(),
            agents: agents.and_then(admit_agents).unwrap_or_default(),
            forwards: forwards.and_then(admit_forwards).unwrap_or_default(),
            starts: starts.and_then(starts::admit).unwrap_or_default(),
            conversations: conversations
                .and_then(conversations::admit)
                .unwrap_or_default(),
            extensions: self.extensions,
        })?;
        record.nodes = nodes
            .and_then(|nodes| admit_nodes(nodes, &record))
            .unwrap_or_default();
        Some(record)
    }
}

/// The remote nodes `nodes` names, or `None` when this build cannot use them: a shape it does not
/// know, more terminals than the bound, or a node or terminal that contradicts another or `record`.
/// A node keeps a terminal of the Session, so there are no more nodes than terminals.
fn admit_nodes(nodes: serde_json::Value, record: &BindingRecord) -> Option<Vec<RecordedNode>> {
    let stored: Vec<StoredNode> = serde_json::from_value(nodes).ok()?;
    if stored.len() > MAXIMUM_TERMINALS {
        return None;
    }
    let nodes = stored
        .into_iter()
        .map(StoredNode::admit)
        .collect::<Option<Vec<_>>>()?;
    let shown = || {
        record
            .terminals
            .iter()
            .chain(nodes.iter().flat_map(|node| &node.terminals))
    };
    let bindings = || {
        shown()
            .map(|terminal| (&terminal.binding, &terminal.create_request))
            .chain(
                nodes
                    .iter()
                    .flat_map(|node| &node.stops)
                    .map(|stop| (&stop.binding, &stop.create_request)),
            )
    };
    let consistent = bindings().count() <= MAXIMUM_TERMINALS
        && distinct(nodes.iter().map(|node| node.machine.as_str()))
        && distinct(
            nodes
                .iter()
                .map(|node| node.worker_id.as_bytes())
                .chain([record.worker_id.as_bytes()]),
        )
        && bindings().all(|(binding, _)| {
            u128::from_be_bytes(binding.terminal_id.as_bytes()) < record.next_identity
        })
        && distinct(bindings().map(|(binding, _)| binding.terminal_id))
        && distinct(bindings().map(|(_, request)| request))
        && distinct(shown().map(|terminal| &terminal.presentation_id))
        && nodes.iter().all(|node| {
            distinct(
                node.terminals
                    .iter()
                    .map(|terminal| &terminal.binding)
                    .chain(node.stops.iter().map(|stop| &stop.binding))
                    .map(|binding| {
                        (
                            binding.identity.host_epoch(),
                            binding.identity.terminal_id(),
                        )
                    }),
            )
        });
    consistent.then_some(nodes)
}

impl StoredNode {
    fn admit(self) -> Option<RecordedNode> {
        Some(RecordedNode {
            machine: WorkbenchMachineId::parse(&self.machine).ok()?,
            worker_id: WorkerId::from_bytes(identity(&self.worker_id)?).ok()?,
            terminals: self
                .terminals
                .into_iter()
                .map(StoredTerminal::admit)
                .collect::<Option<_>>()?,
            stops: self
                .stops
                .into_iter()
                .map(StoredStop::admit)
                .collect::<Option<_>>()?,
        })
    }
}

impl StoredStop {
    fn admit(self) -> Option<RecordedNodeStop> {
        let (binding, geometry) = admit_binding(
            &self.terminal_id,
            &self.host,
            self.phase,
            self.geometry,
            self.fence,
        )?;
        Some(RecordedNodeStop {
            binding,
            geometry,
            create_request: RequestId::parse(&self.create_request).ok()?,
            deferred: self.deferred,
        })
    }
}

/// What a terminal entry and a stop entry share: the binding without a Close, and the geometry a
/// started terminal has and one awaiting its start lacks.
fn admit_binding(
    terminal_id: &str,
    host: &StoredHostTerminal,
    phase: StoredPhase,
    geometry: Option<StoredGeometry>,
    fence: u64,
) -> Option<(AdoptBinding, Option<Geometry>)> {
    let geometry = match geometry {
        Some(geometry) => Some(
            Geometry::new(
                geometry.columns,
                geometry.rows,
                geometry.cell_width,
                geometry.cell_height,
            )
            .ok()?,
        ),
        None => None,
    };
    let state = match (phase, geometry.is_some()) {
        (StoredPhase::AwaitingStart, false) => AdoptBindingState::AwaitingStart,
        (StoredPhase::Started, true) => AdoptBindingState::Started,
        _ => return None,
    };
    let binding = AdoptBinding {
        terminal_id: TerminalId::from_bytes(identity(terminal_id)?).ok()?,
        identity: HostTerminalIdentity::new(
            HostCreationId::from_bytes(identity(&host.creation_id)?).ok()?,
            HostEpoch::from_bytes(identity(&host.epoch)?).ok()?,
            HostTerminalId::from_bytes(identity(&host.terminal_id)?).ok()?,
        ),
        state,
        fence: TerminalFence::new(NonZeroU64::new(fence)?),
        close: None,
    };
    Some((binding, geometry))
}

impl StoredHost {
    fn admit(self) -> Option<RecordedHost> {
        let process = match self.process {
            Some(process) => Some(AdoptHostProcess {
                process_id: NonZeroU32::new(process.pid)?,
                creation_time: NonZeroU64::new(process.creation_time)?,
            }),
            None => None,
        };
        let epoch = match self.epoch {
            Some(epoch) => Some(HostEpoch::from_bytes(identity(&epoch)?).ok()?),
            None => None,
        };
        Some(RecordedHost { process, epoch })
    }
}

impl StoredTerminal {
    fn admit(self) -> Option<RecordedTerminal> {
        let (binding, geometry) = admit_binding(
            &self.terminal_id,
            &self.host,
            self.phase,
            self.geometry,
            self.fence,
        )?;
        let close = match self.close {
            Some(close) => Some(AdoptCloseInFlight {
                close_operation_id: OperationId::from_bytes(identity(&close.operation_id)?).ok()?,
                attempt_generation: NonZeroU64::new(close.attempt_generation)?,
                step_ordinal: LifecycleStepOrdinal::new(close.step).ok()?,
                step_effect_unknown: close.effect_unknown,
            }),
            None => None,
        };
        let launch_program = match self.launch_program {
            Some(program) => Some(PresentationLaunchProgram::parse(&program).ok()?),
            None => None,
        };
        let profile = match self.profile {
            Some(profile) => {
                Some(LaunchProfileProvenance::new(profile.id, profile.catalog_revision).ok()?)
            }
            None => None,
        };
        let launch_selection = match self.launch_selection {
            Some(selection) => {
                Some(LaunchSelection::new(selection.executable, selection.arguments).ok()?)
            }
            None => None,
        };
        Some(RecordedTerminal {
            binding: AdoptBinding { close, ..binding },
            geometry,
            create_request: RequestId::parse(&self.create_request).ok()?,
            presentation_id: TerminalPresentationId::parse(&self.presentation_id).ok()?,
            launch_program,
            deferred: self.deferred,
            closes_on_exit: self.closes_on_exit,
            profile,
            launch_selection,
        })
    }
}

fn hex(bytes: [u8; 16]) -> String {
    format!("{:032x}", u128::from_be_bytes(bytes))
}

/// A nonzero 16-byte identity written as exactly 32 lowercase hexadecimal digits.
fn identity(text: &str) -> Option<[u8; 16]> {
    if text.len() != 32
        || !text
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    {
        return None;
    }
    let value = u128::from_str_radix(text, 16).ok()?;
    (value != 0).then_some(value.to_be_bytes())
}

/// A SHA-256 digest written as exactly 64 lowercase hexadecimal digits.
fn digest(text: &str) -> Option<[u8; 32]> {
    if text.len() != 64
        || !text
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
    {
        return None;
    }
    let mut bytes = [0; 32];
    for (at, byte) in bytes.iter_mut().enumerate() {
        *byte = u8::from_str_radix(text.get(at * 2..at * 2 + 2)?, 16).ok()?;
    }
    Some(bytes)
}

fn distinct<T: Ord>(mut values: impl Iterator<Item = T>) -> bool {
    let mut seen = BTreeSet::new();
    values.all(|value| seen.insert(value))
}

#[cfg(test)]
mod tests;
