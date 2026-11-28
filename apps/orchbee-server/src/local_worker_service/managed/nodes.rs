//! The Session's remote nodes: for each machine a launch names, the machine hub's `node` channel to
//! it, the node's Worker admitted over that channel, and the carrier the Session's jobs use there.
//! The Server attaches to the hub as one of its clients and holds it; a node starts when placement
//! first needs it, and a machine that is not online is connected first, as a command that answers
//! no sign-in question connects it. It does not keep a node across its channel's loss or adopt the
//! Hosts a node kept.

use super::replacement::{Adoption, send_pages};
use crate::{
    fault_records::io_token, local_terminal_service::RemoteNodes,
    worker_obcn_carrier::WorkerRequestHandle, worker_registry::WorkerRegistry,
};
use orchbee_capability_node_protocol::AdoptHostTarget;
use orchbee_connection_handshake::{ProductVersion, SourceCommit};
use orchbee_local_runtime::{DataRoot, LogLevel, LogValue, RetainedSessionRecord, log_event};
use orchbee_machine_hub_client::{
    Attachment, ChannelDelivery, ChannelFailure, ChannelHandle, HubClient, Notice, Target, carry,
    pair,
};
use orchbee_machine_protocol::{
    InstallationId, MachineId, Node, ResetReason, SessionId, WorkerId as NodeWorkerId,
    hub::{Channel, Connect, ConnectOutcome, Origin, Reply, Request},
};
use orchbee_workbench_protocol::{WorkbenchMachineId, WorkerId};
use std::{
    collections::BTreeMap,
    io,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// How long a node may take to start, the machine's connection included.
const START: Duration = Duration::from_secs(30);
/// How long naming the Session waits for its record's writer.
const NAMING: Duration = Duration::from_secs(5);
/// How long the hub's notices are waited for at a time.
const NOTICES: Duration = Duration::from_secs(60);

pub(super) struct Nodes {
    target: Target,
    registry: Arc<Mutex<WorkerRegistry>>,
    installation: InstallationId,
    session: SessionId,
    version: ProductVersion,
    commit: Option<SourceCommit>,
    hub: Mutex<Option<Arc<HubClient>>>,
    /// One start at a time per machine.
    starts: Mutex<BTreeMap<MachineId, Arc<Mutex<()>>>>,
    /// The Worker id each machine's node connects with, once this Server chose or read one.
    workers: Mutex<BTreeMap<MachineId, NodeWorkerId>>,
}

impl Nodes {
    /// The Session's remote nodes, where this build runs them: named on each machine by `root`'s
    /// installation ID and the Session's ID, drawn now when either is unnamed, and reached through
    /// the hub `program` starts. None where this build runs no nodes or a name cannot be read,
    /// which the log records.
    pub(super) fn open(
        root: &DataRoot,
        record: &RetainedSessionRecord,
        program: PathBuf,
        registry: &Arc<Mutex<WorkerRegistry>>,
    ) -> Option<Arc<Self>> {
        if !orchbee_machine_hub_client::nodes() {
            return None;
        }
        let named = (|| {
            let installation = root.installation_id(fresh()?)?;
            let session = record.session_id(fresh()?, Instant::now() + NAMING)?;
            let name = record.session_name()?;
            let invalid = || io::Error::from(io::ErrorKind::InvalidData);
            Ok::<_, io::Error>((
                InstallationId::new(&installation).map_err(|_| invalid())?,
                SessionId::new(&session).map_err(|_| invalid())?,
                name,
                ProductVersion::new(orchbee_local_runtime::PRODUCT_VERSION)
                    .map_err(|_| invalid())?,
            ))
        })();
        let (installation, session, name, version) = match named {
            Ok(named) => named,
            Err(error) => {
                log_event(
                    LogLevel::Warning,
                    "remote-nodes-unavailable",
                    &[("error", LogValue::Token(io_token(error.kind())))],
                );
                return None;
            }
        };
        Some(Arc::new(Self {
            target: Target {
                root: root.clone(),
                session: name,
                program,
            },
            registry: Arc::clone(registry),
            installation,
            session,
            version,
            commit: option_env!("ORCHBEE_SOURCE_COMMIT")
                .and_then(|commit| SourceCommit::parse(commit).ok()),
            hub: Mutex::default(),
            starts: Mutex::default(),
            workers: Mutex::default(),
        }))
    }

    fn serving(&self, machine: &MachineId) -> Option<WorkerRequestHandle> {
        self.registry.lock().ok()?.node_handle(machine)
    }

    /// The id `machine`'s node Worker connects with: the one the Session's records name, else the
    /// one this Server chose before, else a fresh one.
    fn worker(&self, machine: &MachineId, known: Option<&WorkerId>) -> Option<NodeWorkerId> {
        let mut workers = self.workers.lock().ok()?;
        let worker = match (known, workers.get(machine)) {
            (Some(known), _) => NodeWorkerId::new(known.as_str()).ok()?,
            (None, Some(chosen)) => chosen.clone(),
            (None, None) => NodeWorkerId::new(hex(fresh().ok()?)).ok()?,
        };
        workers.insert(machine.clone(), worker.clone());
        Some(worker)
    }

    /// The attached hub, attaching first when none is; a hub owner that ended is replaced.
    fn hub(&self, deadline: Instant, replace: bool) -> Result<Arc<HubClient>, &'static str> {
        let mut hub = self.hub.lock().map_err(|_| "hub")?;
        if let Some(current) = hub.as_ref().filter(|_| !replace) {
            return Ok(Arc::clone(current));
        }
        let attachment = Attachment {
            presence: true,
            asks: false,
            watch: false,
        };
        let (client, _attached) =
            HubClient::open(self.target.clone(), attachment, deadline).map_err(|_| "hub")?;
        let client = Arc::new(client);
        // Only re-attachments and the owner's end are noticed; nothing here reads them, and taking
        // them keeps the owner from pausing on a full queue.
        let notices = Arc::clone(&client);
        thread::Builder::new()
            .name("orchbee-node-hub".to_owned())
            .spawn(move || {
                while !matches!(
                    notices.next(Instant::now() + NOTICES),
                    Some(Notice::Ended(_))
                ) {}
            })
            .map_err(|_| "thread")?;
        *hub = Some(Arc::clone(&client));
        Ok(client)
    }

    /// Opens `machine`'s `node` channel, connecting the machine once when it is not online, and
    /// waits for the helper to accept it, which it does once the node's Worker connected there.
    fn open_channel(
        &self,
        machine: &MachineId,
        channel: &Channel,
        deadline: Instant,
    ) -> Result<(Arc<HubClient>, ChannelHandle), &'static str> {
        let mut hub = self.hub(deadline, false)?;
        let mut connected = false;
        let mut replaced = false;
        loop {
            let handle = match hub.open_channel(channel, deadline) {
                Ok(handle) => handle,
                Err(ChannelFailure::Ended(_)) if !replaced => {
                    replaced = true;
                    hub = self.hub(deadline, true)?;
                    continue;
                }
                Err(_) => return Err("hub"),
            };
            match hub.receive(handle, deadline) {
                Some(ChannelDelivery::Accepted) => return Ok((hub, handle)),
                Some(ChannelDelivery::Reset(ResetReason::NotOnline)) if !connected => {}
                Some(ChannelDelivery::Reset(_)) => return Err("refused"),
                Some(ChannelDelivery::Lost) => return Err("lost"),
                None => {
                    hub.cancel(handle);
                    return Err("timed-out");
                }
                Some(_) => {
                    hub.cancel(handle);
                    return Err("protocol");
                }
            }
            connected = true;
            let connect = Request::Connect(Connect {
                machine: machine.clone(),
                origin: Origin::Command { answers: false },
                draft: None,
            });
            match hub.request(connect, deadline) {
                Ok(Reply::Connect(result))
                    if matches!(result.outcome, ConnectOutcome::Online { .. }) => {}
                _ => return Err("not-online"),
            }
        }
    }

    /// Starts `machine`'s node with the Worker id `worker` and returns the carrier it serves
    /// through once its Worker adopted the node's Hosts, of which it keeps none.
    fn start(
        &self,
        machine: &MachineId,
        worker: &NodeWorkerId,
        deadline: Instant,
    ) -> Result<WorkerRequestHandle, &'static str> {
        let channel = Channel::Node {
            machine: machine.clone(),
            node: Node {
                installation: self.installation.clone(),
                session: self.session.clone(),
                worker: worker.clone(),
                version: self.version.clone(),
                commit: self.commit,
            },
        };
        let (hub, handle) = self.open_channel(machine, &channel, deadline)?;
        let Ok((carried, served)) = pair() else {
            hub.cancel(handle);
            return Err("endpoint");
        };
        let stop = Arc::new(AtomicBool::new(false));
        let carrying = {
            let hub = Arc::clone(&hub);
            let stop = Arc::clone(&stop);
            thread::Builder::new()
                .name("orchbee-node-channel".to_owned())
                .spawn(move || carry(&hub, handle, &carried, &stop))
        };
        if carrying.is_err() {
            hub.cancel(handle);
            return Err("thread");
        }
        // Ending the carry closes the stream the Worker's wire reads, which retires its carrier.
        let failed = |failure| {
            stop.store(true, Ordering::Release);
            Err(failure)
        };
        let Some(id) = u128::from_str_radix(worker.as_str(), 16)
            .ok()
            .map(|id| orchbee_local_worker_protocol::WorkerId::from_bytes(id.to_be_bytes()))
        else {
            return failed("worker");
        };
        let Some(generation) =
            super::super::admit_node(served, &self.registry, machine.clone(), id)
        else {
            return failed("admission");
        };
        let adopting = self
            .registry
            .lock()
            .ok()
            .and_then(|registry| registry.adopting_handle_at(generation));
        let Some(adopting) = adopting else {
            return failed("admission");
        };
        match send_pages(&adopting, AdoptHostTarget::none(), Vec::new(), || false) {
            Adoption::Adopted { .. } => {}
            Adoption::Ended => return failed("ended"),
            Adoption::Failed(failure, _) => return failed(failure),
        }
        let Ok(mut registry) = self.registry.lock() else {
            return failed("registry");
        };
        if !registry.serve_adopted(generation) {
            drop(registry);
            return failed("lost");
        }
        match registry.node_handle(machine) {
            Some(handle) => Ok(handle),
            None => {
                drop(registry);
                failed("lost")
            }
        }
    }
}

impl RemoteNodes for Nodes {
    fn reach(
        &self,
        machine: &WorkbenchMachineId,
        known: Option<&WorkerId>,
    ) -> Option<WorkerRequestHandle> {
        let machine = MachineId::new(machine.as_str()).ok()?;
        if let Some(handle) = self.serving(&machine) {
            return Some(handle);
        }
        let start = Arc::clone(self.starts.lock().ok()?.entry(machine.clone()).or_default());
        let _start = start.lock().ok()?;
        if let Some(handle) = self.serving(&machine) {
            return Some(handle);
        }
        let worker = self.worker(&machine, known)?;
        let started = self.start(&machine, &worker, Instant::now() + START);
        match started {
            Ok(handle) => {
                log_event(LogLevel::Info, "remote-node-started", &[]);
                Some(handle)
            }
            Err(failure) => {
                log_event(
                    LogLevel::Warning,
                    "remote-node-not-started",
                    &[("failure", LogValue::Token(failure))],
                );
                None
            }
        }
    }
}

/// Sixteen random bytes, never all zero.
fn fresh() -> io::Result<[u8; 16]> {
    let mut bytes = [0; 16];
    while bytes == [0; 16] {
        getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
    }
    Ok(bytes)
}

fn hex(bytes: [u8; 16]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}
