//! The Session's remote nodes: for each machine a launch names, the machine hub's `node` channel to
//! it, the node's Worker admitted over that channel, and the carrier the Session's jobs use there.
//! The Server attaches to the hub as one of its clients and holds it; a node starts when placement
//! first needs it, and a machine that is not online is connected first, as a command that answers
//! no sign-in question connects it. A node whose channel ends keeps its terminals running on the
//! machine: the Server reaches it again until one of its Workers serves, and that Worker adopts the
//! node's Host with the Session's bindings, or leaves them unavailable when the Host is gone. A
//! machine a person disconnected is never connected for a node: its node returns once someone
//! connects the machine. While a node serves none of its terminals, the Session's terminal runtime
//! names its machine: reconnecting, disconnected while a person disconnected it, or given up once
//! nothing reaches the node again until a terminal is created there. Before it serves, a returning
//! node's Worker carries out the stops that Closes recorded while the machine was unreachable and
//! those a Session stop left there; no terminal of a gone Host is restored. Once it serves, the
//! Session starts there again each terminal its stop ended, unless the Host it adopted keeps a
//! terminal no binding names, which may be one of them. A Server that starts after its
//! predecessor ended, by the Session's stop or not, reaches each node whose terminals or recorded
//! stops it restored from the binding record, or whose terminals it starts there again, as after
//! a loss, since that predecessor's channel ended with it. While a node serves, the commands its
//! terminals run reach the Session through `relay` channels. A machine whose person reclaimed the
//! node ended all of its terminals there and refuses to start it again until a start says the
//! Session recorded that: every Presentation that would start there again is recorded stopped,
//! nothing reaches the node again on its own, and once a saved checkpoint holds the stops the
//! next start a terminal created there makes says so, which starts the node afresh.

mod commands;
mod files;

use super::replacement::{Adoption, Class, adoptable, send_pages};
use crate::{
    fault_records::io_token,
    local_terminal_service::{LocalTerminalService, NodeUnreached, RemoteNodes},
    session_shutdown::SessionShutdown,
    terminal_coordinator::WorkerPlacement,
    terminal_runtime::MachineRuntimeState,
    worker_obcn_carrier::WorkerRequestHandle,
    worker_registry::WorkerRegistry,
};
use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptHostKind, AdoptHostSlot, AdoptHostTarget, TerminalId,
};
use orchbee_connection_handshake::{ProductVersion, SourceCommit};
use orchbee_local_runtime::{
    DataRoot, HostSlot, LogLevel, LogValue, RetainedSessionRecord, log_event,
};
use orchbee_machine_hub_client::{
    Attachment, ChannelDelivery, ChannelFailure, ChannelHandle, HubClient, Notice, Target, carry,
    pair,
};
use orchbee_machine_protocol::{
    DisplayName, InstallationId, MachineId, Node, Relay, ResetReason, SessionId,
    WorkerId as NodeWorkerId,
    hub::{
        CapacityOutcome, Channel, Connect, ConnectFailure, ConnectOutcome, Event, MachineState,
        Origin, Reply, Request,
    },
};
use orchbee_workbench_protocol::{TerminalRuntimeStopReason, WorkbenchMachineId, WorkerId};
use std::{
    collections::{BTreeMap, BTreeSet},
    io,
    path::{Path, PathBuf},
    sync::{
        Arc, Condvar, Mutex, Weak,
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
/// The wait before reaching a node again after its channel ended; it doubles after each failure.
const RETURN_FIRST: Duration = Duration::from_secs(1);
/// The longest wait between two attempts to reach a node again. No attempt count or overall time
/// ends them while the Session runs and keeps terminals there.
const RETURN_MOST: Duration = Duration::from_secs(30);
/// The longest wait for a machine a person disconnected to read `online` before its node is tried
/// again, in case the hub's notices ended with its owner.
const RETURN_HELD: Duration = Duration::from_secs(300);
/// How a node start fails on a machine a person disconnected.
const DISCONNECTED: &str = "disconnected";
/// How a node start fails on a machine whose person reclaimed the node.
const RECLAIMED: &str = "reclaimed";
/// How long a reclaim waits for a saved checkpoint to hold the terminals it stopped; one that waits
/// longer is told to the machine at a later start.
const RECORDING: Duration = Duration::from_secs(10);
/// How often a start looks whether the node's previous Worker retired; its channel's carry notices
/// its end within 100 milliseconds.
const RETIRE_POLL: Duration = Duration::from_millis(20);
/// How long the hub may take to say where a machine's home folder is.
const HOME_ASK: Duration = Duration::from_secs(3);

pub(super) struct Nodes {
    target: Target,
    /// The Session's own Client endpoint, which the commands of the nodes' terminals reach.
    commands: PathBuf,
    registry: Arc<Mutex<WorkerRegistry>>,
    terminals: Weak<LocalTerminalService>,
    shutdown: Weak<SessionShutdown>,
    /// This owner, for the threads that reach a node again.
    own: Weak<Self>,
    installation: InstallationId,
    session: SessionId,
    version: ProductVersion,
    commit: Option<SourceCommit>,
    hub: Mutex<Option<Arc<HubClient>>>,
    /// One start at a time per machine.
    starts: Mutex<BTreeMap<MachineId, Arc<Mutex<()>>>>,
    /// The Worker id each machine's node connects with, once this Server chose or read one.
    workers: Mutex<BTreeMap<MachineId, NodeWorkerId>>,
    /// The Worker each machine's node served last, whose terminals its next Worker adopts.
    served: Mutex<BTreeMap<MachineId, WorkerPlacement>>,
    /// Each machine's home folder, as it last reported it to the hub.
    homes: Mutex<BTreeMap<MachineId, String>>,
    /// The machines a person disconnected, as the hub's notices and the starts it refused last
    /// said. Every change of what the terminal runtime says of a machine is made under this lock,
    /// so a late notice or loss never names a node that serves again; the locks of `served` and of
    /// the runtime are taken under it.
    disconnected: Mutex<BTreeSet<MachineId>>,
    /// How often a machine read `online` or the hub was attached again, which wakes the nodes that
    /// wait to be reached again.
    returns: Mutex<u64>,
    returned: Condvar,
    /// The machines whose person reclaimed the node there, which a saved checkpoint records: the
    /// node's next start says so, until a machine accepts one.
    acknowledging: Mutex<BTreeSet<MachineId>>,
}

/// A change of what the Session's terminal runtime says of one machine's node.
#[derive(Clone, Copy, Debug)]
enum RuntimeNaming {
    /// The channel of the Worker that served the node ended: reconnecting, or disconnected while a
    /// person disconnected the machine.
    Lost(WorkerPlacement),
    /// The hub's notice, or a start the hub refused, says whether a person disconnected the
    /// machine; a machine named reconnecting or disconnected follows it.
    Disconnected(bool),
    /// The Server stopped reaching the node whose terminals that Worker served.
    GivenUp(WorkerPlacement),
    /// The node serves its terminals again, or keeps none there.
    Unnamed,
}

/// Why a node did not start, and whether reaching it again may serve.
struct NotStarted {
    failure: &'static str,
    again: bool,
}

impl From<&'static str> for NotStarted {
    fn from(failure: &'static str) -> Self {
        Self {
            failure,
            again: true,
        }
    }
}

/// The Worker a node's channel served, once it did, and whether the channel ended. Whichever comes
/// second reaches the node again, once for each channel, so one that ends as it starts serving is
/// not missed.
#[derive(Default)]
struct ChannelLife {
    served: Option<WorkerPlacement>,
    ended: bool,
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
        commands: PathBuf,
        registry: &Arc<Mutex<WorkerRegistry>>,
        terminals: &Arc<LocalTerminalService>,
        shutdown: &Arc<SessionShutdown>,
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
        Some(Arc::new_cyclic(|own| Self {
            target: Target {
                root: root.clone(),
                session: name,
                program,
            },
            commands,
            registry: Arc::clone(registry),
            terminals: Arc::downgrade(terminals),
            shutdown: Arc::downgrade(shutdown),
            own: own.clone(),
            installation,
            session,
            version,
            commit: option_env!("ORCHBEE_SOURCE_COMMIT")
                .and_then(|commit| SourceCommit::parse(commit).ok()),
            hub: Mutex::default(),
            starts: Mutex::default(),
            workers: Mutex::default(),
            served: Mutex::default(),
            homes: Mutex::default(),
            disconnected: Mutex::default(),
            returns: Mutex::default(),
            returned: Condvar::new(),
            acknowledging: Mutex::default(),
        }))
    }

    /// The name the machine shows for this Session beside the node's terminals: its display name,
    /// read again for each start so a rename reaches the next one, or else its Session name; none
    /// for `default` without a display name, which the machine words itself.
    fn label(&self) -> Option<DisplayName> {
        let session = &self.target.session;
        let label = orchbee_local_runtime::session_label(&self.target.root, session)
            .map(|label| label.as_str().to_owned())
            .or_else(|| (!session.is_default()).then(|| session.as_str().to_owned()))?;
        DisplayName::new(label).ok()
    }

    /// Whether the Session stops, or its Server's owners ended, so no node is reached again.
    fn ending(&self) -> bool {
        self.shutdown
            .upgrade()
            .is_none_or(|shutdown| shutdown.ending())
    }

    fn serving(&self, machine: &MachineId) -> Option<WorkerRequestHandle> {
        self.registry.lock().ok()?.node_handle(machine)
    }

    fn served(&self, machine: &MachineId) -> Option<WorkerPlacement> {
        self.served.lock().ok()?.get(machine).copied()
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
            watch: true,
        };
        let (client, _attached) =
            HubClient::open(self.target.clone(), attachment, deadline).map_err(|_| "hub")?;
        let client = Arc::new(client);
        // A machine that reads `online`, or a hub attached again, wakes the nodes waiting to be
        // reached again, and each machine's event says whether a person disconnected it; every
        // other notice is taken and dropped, which keeps the owner from pausing on a full queue.
        let notices = Arc::clone(&client);
        let own = self.own.clone();
        thread::Builder::new()
            .name("orchbee-node-hub".to_owned())
            .spawn(move || {
                loop {
                    match notices.next(Instant::now() + NOTICES) {
                        Some(Notice::Ended(_)) => return,
                        Some(Notice::Event(Event::Machine(event))) => {
                            if let Some(nodes) = own.upgrade() {
                                let disabled = event.state == MachineState::Disabled;
                                nodes.name(&event.machine, RuntimeNaming::Disconnected(disabled));
                            }
                            if event.state == MachineState::Online {
                                Self::woken(&own);
                            }
                        }
                        Some(Notice::Reattached(_)) => Self::woken(&own),
                        _ => {}
                    }
                }
            })
            .map_err(|_| "thread")?;
        *hub = Some(Arc::clone(&client));
        Ok(client)
    }

    /// Opens `machine`'s `node` channel, connecting the machine once when it is not online unless a
    /// person disconnected it, and waits for the helper to accept it, which it does once the node's
    /// Worker connected there.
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
                Some(ChannelDelivery::Reset(ResetReason::Reclaimed)) => return Err(RECLAIMED),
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
                install: false,
            });
            match hub.request(connect, deadline) {
                Ok(Reply::Connect(result)) => match result.outcome {
                    ConnectOutcome::Online { .. } => {}
                    // A person disconnected it, saving it disabled: no node connects it.
                    ConnectOutcome::NotOnline(ConnectFailure::DisabledMachine) => {
                        return Err(DISCONNECTED);
                    }
                    ConnectOutcome::NotOnline(_) => return Err("not-online"),
                },
                _ => return Err("not-online"),
            }
        }
    }

    /// Starts `machine`'s node with the Worker id `worker` and returns the carrier it serves
    /// through once its Worker adopted the node's Host with the terminals the Worker before it
    /// served, or none when no Worker served the node yet.
    fn start(
        &self,
        machine: &MachineId,
        worker: &NodeWorkerId,
        deadline: Instant,
    ) -> Result<WorkerRequestHandle, NotStarted> {
        let reclaimed = self
            .acknowledging
            .lock()
            .is_ok_and(|acknowledging| acknowledging.contains(machine));
        let channel = Channel::Node {
            machine: machine.clone(),
            node: Node {
                installation: self.installation.clone(),
                session: self.session.clone(),
                worker: worker.clone(),
                version: self.version.clone(),
                commit: self.commit,
                computer: orchbee_local_runtime::computer_name()
                    .and_then(|name| DisplayName::new(name).ok()),
                label: self.label(),
                reclaimed,
            },
        };
        let (hub, handle) = self
            .open_channel(machine, &channel, deadline)
            .map_err(|failure| NotStarted {
                failure,
                again: failure != RECLAIMED,
            })?;
        // The machine took the reclaim as recorded, or had none to take.
        if reclaimed && let Ok(mut acknowledging) = self.acknowledging.lock() {
            acknowledging.remove(machine);
        }
        let Ok((carried, served)) = pair() else {
            hub.cancel(handle);
            return Err("endpoint".into());
        };
        let stop = Arc::new(AtomicBool::new(false));
        let life = Arc::new(Mutex::new(ChannelLife::default()));
        let carrying = {
            let hub = Arc::clone(&hub);
            let stop = Arc::clone(&stop);
            let life = Arc::clone(&life);
            let own = self.own.clone();
            let machine = machine.clone();
            thread::Builder::new()
                .name("orchbee-node-channel".to_owned())
                .spawn(move || {
                    carry(&hub, handle, &carried, &stop);
                    // The stream's end retires the Worker's carrier before the node is reached
                    // again.
                    drop(carried);
                    if let Some(served) = ended(&life) {
                        Self::channel_ended(&own, machine, served);
                    }
                })
        };
        if carrying.is_err() {
            hub.cancel(handle);
            return Err("thread".into());
        }
        // Ending the carry closes the stream the Worker's wire reads, which retires its carrier.
        let failed = |failure: NotStarted| {
            stop.store(true, Ordering::Release);
            Err(failure)
        };
        let Some(id) = u128::from_str_radix(worker.as_str(), 16)
            .ok()
            .map(|id| orchbee_local_worker_protocol::WorkerId::from_bytes(id.to_be_bytes()))
        else {
            return failed("worker".into());
        };
        let Some(generation) =
            super::super::admit_node(served, &self.registry, machine.clone(), id)
        else {
            return failed("admission".into());
        };
        let adopting = self
            .registry
            .lock()
            .ok()
            .and_then(|registry| registry.adopting_handle_at(generation));
        let (Some(adopting), Some(terminals)) = (adopting, self.terminals.upgrade()) else {
            return failed("admission".into());
        };
        let Some(placement) = WorkerPlacement::of(&adopting) else {
            return failed("admission".into());
        };
        let lost = self.served(machine);
        let bindings = match lost.map(|lost| terminals.adoption_bindings(lost)) {
            None => Vec::new(),
            Some(Ok(bindings)) => bindings,
            Some(Err(_)) => return failed("unavailable".into()),
        };
        let (target, bindings) = node_target(bindings);
        let (sent, outcome) = match send_pages(&adopting, target, bindings, || self.ending()) {
            Adoption::Adopted { sent, outcome } => (sent, outcome),
            Adoption::Ended => return failed("ended".into()),
            Adoption::Failed(failure, class) => {
                let again = match (class, lost) {
                    (Class::HostGone, Some(lost)) => {
                        if self.lose(machine, lost, &terminals) {
                            // A Worker with nothing to adopt serves the terminals the Session
                            // starts there again, so one starts at once, after this one retired:
                            // the node admits one Worker at a time. It adopts no Host, so it finds
                            // none gone.
                            stop.store(true, Ordering::Release);
                            if self.await_retired(machine, deadline) {
                                return self.start(machine, worker, deadline);
                            }
                            return Err(NotStarted {
                                failure,
                                again: true,
                            });
                        }
                        true
                    }
                    (Class::GiveUp, _) => false,
                    _ => true,
                };
                return failed(NotStarted { failure, again });
            }
        };
        if let Some(lost) = lost {
            // A binding closed since the loss keeps nothing to rebind.
            for moved in &outcome.moved {
                let _ = terminals.rebind_moved(lost, moved.terminal_id, moved.from, moved.to);
            }
            // The stops made while the node was unreachable end their terminals before its Worker
            // serves anything else.
            if !terminals.carry_out_recorded_stops(&adopting, lost, &outcome.missing) {
                log_event(LogLevel::Warning, "remote-node-stop-unfinished", &[]);
            }
        }
        let serves = match lost {
            Some(lost) => matches!(
                terminals.serve_replacement(lost, generation, &sent, &outcome.missing),
                Ok(Some(_))
            ),
            None => self
                .registry
                .lock()
                .is_ok_and(|mut registry| registry.serve_adopted(generation)),
        };
        if !serves {
            return failed("lost".into());
        }
        // The terminals are this Worker's from here on, so a channel that ends now is reached again
        // with them.
        if let Ok(mut served) = self.served.lock() {
            served.insert(machine.clone(), placement);
        }
        // A stop recorded while the Worker adopted is carried out before the machine reads served.
        if !terminals.carry_out_recorded_stops(&adopting, placement, &[]) {
            log_event(LogLevel::Warning, "remote-node-stop-unfinished", &[]);
        }
        self.name(machine, RuntimeNaming::Unnamed);
        if began_serving(&life, placement) {
            Self::channel_ended(&self.own, machine.clone(), placement);
        }
        self.keep_relays(machine, &life);
        let handle = self
            .serving(machine)
            .filter(|handle| WorkerPlacement::of(handle) == Some(placement))
            .ok_or("lost")?;
        // The terminals a stop of the Session ended there start again, before the node takes
        // anything else this start was for. A terminal the adopted Host keeps that no binding
        // names may be the one an unbound Presentation showed, which a binding record written
        // before that terminal settled leaves out, so none starts again while that Host runs.
        if outcome.quarantined > 0 {
            log_event(
                LogLevel::Warning,
                "remote-node-reopen-withheld",
                &[("terminals", LogValue::Count(u64::from(outcome.quarantined)))],
            );
        } else if !self.ending() {
            let reopened = workbench_machine(machine)
                .map_or(0, |id| terminals.reopen_node_terminals(&id, &handle));
            if reopened > 0 {
                log_event(
                    LogLevel::Info,
                    "remote-node-reopened",
                    &[(
                        "terminals",
                        LogValue::Count(u64::try_from(reopened).unwrap_or(u64::MAX)),
                    )],
                );
            }
        }
        Ok(handle)
    }

    /// Keeps `relay` channels waiting at `machine`'s node until the channel whose `life` this is
    /// ends or the Session stops, so the commands its terminals run reach the Session.
    fn keep_relays(&self, machine: &MachineId, life: &Arc<Mutex<ChannelLife>>) {
        let hub = self.own.clone();
        let own = self.own.clone();
        let life = Arc::clone(life);
        commands::keep(commands::Standby {
            hub: Box::new(move || hub.upgrade()?.hub(Instant::now() + START, false).ok()),
            machine: machine.clone(),
            relay: Relay {
                installation: self.installation.clone(),
                session: self.session.clone(),
            },
            endpoint: self.commands.clone(),
            ended: Box::new(move || {
                life.lock().map_or(true, |life| life.ended)
                    || own.upgrade().is_none_or(|nodes| nodes.ending())
            }),
        });
    }

    /// Leaves the terminals of `lost` unavailable once the node's Host is gone, as the machine's
    /// restart leaves it, so the node's next Worker starts with none to adopt. Whether the Session
    /// keeps terminals to start there again, for which the node is still reached.
    fn lose(
        &self,
        machine: &MachineId,
        lost: WorkerPlacement,
        terminals: &LocalTerminalService,
    ) -> bool {
        let gone: Vec<TerminalId> = terminals
            .adoption_bindings(lost)
            .unwrap_or_default()
            .iter()
            .map(|binding| binding.terminal_id)
            .collect();
        let _ = terminals.lose_unadopted(lost, &gone);
        log_event(LogLevel::Warning, "remote-node-host-gone", &[]);
        if workbench_machine(machine).is_some_and(|id| terminals.reopens_on(&id, lost.worker_id)) {
            return true;
        }
        if let Ok(mut served) = self.served.lock() {
            served.remove(machine);
        }
        self.name(machine, RuntimeNaming::Unnamed);
        false
    }

    /// Takes in that `machine`'s person reclaimed the Session's node there, whose Worker connects as
    /// `worker`, which ended every terminal of the Session there: the terminals its last Worker
    /// served become unavailable, the machine is no longer named, every Presentation that would
    /// start there again is recorded stopped, and nothing reaches the node again on its own. Once a
    /// saved checkpoint holds the stops, the node's next start says the Session recorded the
    /// reclaim; a wait past [`RECORDING`] leaves that to a later reclaim's.
    fn reclaimed(&self, machine: &MachineId, worker: &NodeWorkerId) {
        let (Some(terminals), Ok(id)) = (
            self.terminals.upgrade(),
            WorkbenchMachineId::parse(machine.as_str()),
        ) else {
            return;
        };
        if let Some(lost) = self.served(machine) {
            let gone: Vec<TerminalId> = terminals
                .adoption_bindings(lost)
                .unwrap_or_default()
                .iter()
                .map(|binding| binding.terminal_id)
                .collect();
            let _ = terminals.lose_unadopted(lost, &gone);
        }
        // The stops reach Clients no later than the machine's naming ends, so none of them tries
        // to reach those terminals again.
        let stopped = u128::from_str_radix(worker.as_str(), 16)
            .ok()
            .and_then(|worker| {
                orchbee_capability_node_protocol::WorkerId::from_bytes(worker.to_be_bytes()).ok()
            })
            .ok_or_else(|| io::Error::other("node Worker identity invalid"))
            .and_then(|worker| {
                terminals.stop_node_terminals(worker, &id, TerminalRuntimeStopReason::Reclaimed)
            });
        if let Ok(mut served) = self.served.lock() {
            served.remove(machine);
        }
        self.name(machine, RuntimeNaming::Unnamed);
        log_event(LogLevel::Info, "remote-node-reclaimed", &[]);
        let recorded = match stopped {
            Ok(count) => terminals.await_machine_stops_saved(count, Instant::now() + RECORDING),
            Err(error) => {
                log_event(
                    LogLevel::Warning,
                    "remote-node-reclaim-unrecorded",
                    &[("error", LogValue::Token(io_token(error.kind())))],
                );
                false
            }
        };
        if recorded && let Ok(mut acknowledging) = self.acknowledging.lock() {
            acknowledging.insert(machine.clone());
        }
    }

    /// Whether the node's next start on `machine` says the Session recorded its person's reclaim.
    fn acknowledges(&self, machine: &MachineId) -> bool {
        self.acknowledging
            .lock()
            .is_ok_and(|acknowledging| acknowledging.contains(machine))
    }

    /// Waits until no Worker of `machine`'s node is admitted, as once the carrier of a channel
    /// that was told to end retired, until `deadline`; whether none is.
    fn await_retired(&self, machine: &MachineId, deadline: Instant) -> bool {
        loop {
            match self.registry.lock() {
                Ok(registry) if !registry.admits_node(machine) => return true,
                Ok(_) if Instant::now() < deadline => {}
                _ => return false,
            }
            thread::sleep(RETIRE_POLL);
        }
    }

    /// The serving carrier of `machine`'s node, started when none serves, one start at a time.
    fn reach_machine(
        &self,
        machine: &MachineId,
        known: Option<&WorkerId>,
    ) -> Result<WorkerRequestHandle, NotStarted> {
        if let Some(handle) = self.serving(machine) {
            return Ok(handle);
        }
        let start = Arc::clone(
            self.starts
                .lock()
                .map_err(|_| "registry")?
                .entry(machine.clone())
                .or_default(),
        );
        let _start = start.lock().map_err(|_| "registry")?;
        if let Some(handle) = self.serving(machine) {
            return Ok(handle);
        }
        let worker = self.worker(machine, known).ok_or("worker")?;
        let started = self.start(machine, &worker, Instant::now() + START);
        match &started {
            Ok(_) => log_event(LogLevel::Info, "remote-node-started", &[]),
            Err(not_started) => {
                log_event(
                    LogLevel::Warning,
                    "remote-node-not-started",
                    &[("failure", LogValue::Token(not_started.failure))],
                );
                if not_started.failure == DISCONNECTED {
                    self.name(machine, RuntimeNaming::Disconnected(true));
                } else if not_started.failure == RECLAIMED {
                    self.reclaimed(machine, &worker);
                } else if !not_started.again
                    && let Some(lost) = self.served(machine)
                {
                    // Terminals the node's last Worker served stay there, and nothing reaches it
                    // again until a terminal is created there.
                    self.name(machine, RuntimeNaming::GivenUp(lost));
                }
            }
        }
        started
    }

    /// Reaches `machine`'s node again on a thread of its own after the channel of `lost`, the
    /// Worker that served it, ended, unless the Session stops or the node's terminals are no
    /// longer that Worker's.
    fn channel_ended(own: &Weak<Self>, machine: MachineId, lost: WorkerPlacement) {
        let Some(nodes) = own.upgrade() else {
            return;
        };
        if nodes.ending() || nodes.served(&machine) != Some(lost) {
            return;
        }
        log_event(LogLevel::Info, "remote-node-lost", &[]);
        nodes.reach_again_later(machine, lost);
    }

    /// Reaches `machine`'s node again for the terminals this Server restored onto `lost`, a
    /// generation no Worker is admitted with, or starts there again, as after a loss: the channel
    /// of the Server before it ended with that Server. The node's Workers connect with `lost`'s
    /// Worker id.
    pub(super) fn resume(&self, machine: &WorkbenchMachineId, lost: WorkerPlacement) {
        let (Some(nodes), Ok(machine), Ok(worker)) = (
            self.own.upgrade(),
            MachineId::new(machine.as_str()),
            NodeWorkerId::new(hex(lost.worker_id.as_bytes())),
        ) else {
            return;
        };
        if let Ok(mut workers) = self.workers.lock() {
            workers.insert(machine.clone(), worker);
        }
        if let Ok(mut served) = self.served.lock() {
            served.insert(machine.clone(), lost);
        }
        log_event(LogLevel::Info, "remote-node-restored", &[]);
        nodes.reach_again_later(machine, lost);
    }

    /// Names `machine`'s node reconnecting and reaches it again on a thread of its own.
    fn reach_again_later(self: Arc<Self>, machine: MachineId, lost: WorkerPlacement) {
        self.name(&machine, RuntimeNaming::Lost(lost));
        let spawned = thread::Builder::new()
            .name("orchbee-node-return".to_owned())
            .spawn(move || self.reach_again(&machine, lost));
        if spawned.is_err() {
            log_event(
                LogLevel::Warning,
                "remote-node-not-started",
                &[("failure", LogValue::Token("thread"))],
            );
        }
    }

    /// Reaches `machine`'s node until a Worker after `lost` serves it, waiting twice as long after
    /// each attempt up to [`RETURN_MOST`], while the Session runs, keeps terminals of `lost` or
    /// terminals to start there again, and no other Worker served the node since. A machine that
    /// reads `online` ends a wait early; one a person disconnected is tried again only then, or
    /// after [`RETURN_HELD`].
    fn reach_again(&self, machine: &MachineId, lost: WorkerPlacement) {
        let mut backoff = RETURN_FIRST;
        let mut wait = RETURN_FIRST;
        let mut seen = self.returns();
        loop {
            self.await_return(wait, seen);
            seen = self.returns();
            backoff = (backoff * 2).min(RETURN_MOST);
            wait = backoff;
            let Some(terminals) = self.terminals.upgrade() else {
                return;
            };
            if self.ending() || self.served(machine) != Some(lost) {
                return;
            }
            match terminals.adoption_bindings(lost) {
                Ok(bindings) if !bindings.is_empty() => {}
                // The Session starts terminals there again once the node serves.
                Ok(_)
                    if workbench_machine(machine)
                        .is_some_and(|id| terminals.reopens_on(&id, lost.worker_id)) => {}
                // Every terminal there closed meanwhile.
                Ok(_) => {
                    self.name(machine, RuntimeNaming::Unnamed);
                    return;
                }
                Err(_) => {
                    self.name(machine, RuntimeNaming::GivenUp(lost));
                    return;
                }
            }
            match self.reach_machine(machine, None) {
                // The lost Worker's carrier has not retired yet.
                Ok(handle) if WorkerPlacement::of(&handle) == Some(lost) => {}
                Ok(_) => {
                    log_event(LogLevel::Info, "remote-node-returned", &[]);
                    return;
                }
                Err(NotStarted { again: false, .. }) => return,
                Err(NotStarted {
                    failure: DISCONNECTED,
                    ..
                }) => wait = RETURN_HELD,
                Err(_) => {}
            }
        }
    }

    /// How often a machine read `online` or the hub was attached again.
    fn returns(&self) -> u64 {
        self.returns.lock().map_or(0, |returns| *returns)
    }

    /// Waits `wait`, or less once a machine reads `online` or the hub is attached again after the
    /// count `seen`.
    fn await_return(&self, wait: Duration, seen: u64) {
        match self.returns.lock() {
            Ok(returns) => {
                let _woken = self
                    .returned
                    .wait_timeout_while(returns, wait, |returns| *returns == seen);
            }
            Err(_) => thread::sleep(wait),
        }
    }

    /// Wakes the nodes of `own` that wait to be reached again.
    fn woken(own: &Weak<Self>) {
        let Some(nodes) = own.upgrade() else {
            return;
        };
        if let Ok(mut returns) = nodes.returns.lock() {
            *returns = returns.wrapping_add(1);
        }
        nodes.returned.notify_all();
    }

    /// Changes what the Session's terminal runtime says of `machine`'s node, under
    /// [`Self::disconnected`]. A loss or a give-up names the node only while the Worker it
    /// concerns is still the one that served it last: a node another Worker serves since is not
    /// named.
    fn name(&self, machine: &MachineId, naming: RuntimeNaming) {
        let (Some(terminals), Ok(id)) = (
            self.terminals.upgrade(),
            WorkbenchMachineId::parse(machine.as_str()),
        ) else {
            return;
        };
        let Ok(mut disconnected) = self.disconnected.lock() else {
            return;
        };
        if let RuntimeNaming::Lost(lost) | RuntimeNaming::GivenUp(lost) = naming
            && self.served(machine) != Some(lost)
        {
            return;
        }
        let runtime = terminals.terminal_runtime();
        let state = match naming {
            RuntimeNaming::Lost(_) => Some(if disconnected.contains(machine) {
                MachineRuntimeState::Disconnected
            } else {
                MachineRuntimeState::Reconnecting
            }),
            RuntimeNaming::Disconnected(now) => {
                if now {
                    disconnected.insert(machine.clone());
                } else {
                    disconnected.remove(machine);
                }
                match runtime.machine(&id) {
                    Some(MachineRuntimeState::Reconnecting | MachineRuntimeState::Disconnected) => {
                        Some(if now {
                            MachineRuntimeState::Disconnected
                        } else {
                            MachineRuntimeState::Reconnecting
                        })
                    }
                    // A node given up on stays so until a terminal created there reaches it, and
                    // one that serves is not named.
                    named => named,
                }
            }
            RuntimeNaming::GivenUp(_) => Some(MachineRuntimeState::GivenUp),
            RuntimeNaming::Unnamed => None,
        };
        runtime.set_machine(&id, state);
    }
}

impl RemoteNodes for Nodes {
    fn files(
        &self,
        machine: &WorkbenchMachineId,
        endpoint: &Path,
        deadline: Instant,
    ) -> Option<String> {
        let machine = MachineId::new(machine.as_str()).ok()?;
        let hub = self.hub(deadline, false).ok()?;
        let relay = Relay {
            installation: self.installation.clone(),
            session: self.session.clone(),
        };
        files::tunnel(hub, machine, relay, endpoint, deadline)
    }

    fn reach(
        &self,
        machine: &WorkbenchMachineId,
        known: Option<&WorkerId>,
    ) -> Result<WorkerRequestHandle, NodeUnreached> {
        let machine = MachineId::new(machine.as_str()).map_err(|_| NodeUnreached::Unavailable)?;
        let mut reached = self.reach_machine(&machine, known);
        // A reclaim this start learned of and recorded lets the node start afresh at once.
        if matches!(&reached, Err(not_started) if not_started.failure == RECLAIMED)
            && self.acknowledges(&machine)
        {
            reached = self.reach_machine(&machine, known);
        }
        reached.map_err(|not_started| match not_started.failure {
            DISCONNECTED => NodeUnreached::Disconnected,
            _ => NodeUnreached::Unavailable,
        })
    }

    fn home(&self, machine: &WorkbenchMachineId) -> Option<String> {
        let machine = MachineId::new(machine.as_str()).ok()?;
        if let Some(home) = self.homes.lock().ok()?.get(&machine) {
            return Some(home.clone());
        }
        // The volume a machine's capacity reports is the one that holds its home folder.
        let deadline = Instant::now() + HOME_ASK;
        let request = Request::Capacity {
            machine: Some(machine.clone()),
        };
        let Ok(Reply::Capacity(CapacityOutcome::Sampled { capacity, .. })) =
            self.hub(deadline, false).ok()?.request(request, deadline)
        else {
            return None;
        };
        let home = capacity.disk?.path.as_str().to_owned();
        self.homes.lock().ok()?.insert(machine, home.clone());
        Some(home)
    }
}

/// Records the end of a node's channel; the Worker it served, so the node is reached again.
fn ended(life: &Mutex<ChannelLife>) -> Option<WorkerPlacement> {
    let mut life = life.lock().ok()?;
    life.ended = true;
    life.served
}

/// Records that a node's channel serves `worker`; whether it already ended, so the node is reached
/// again.
fn began_serving(life: &Mutex<ChannelLife>, worker: WorkerPlacement) -> bool {
    life.lock().is_ok_and(|mut life| {
        life.served = Some(worker);
        life.ended
    })
}

/// What a node's next Worker adopts of `bindings`, the terminals the Worker before it served: the
/// Host in the first slot, the only one a node's Worker starts, or nothing when no terminal is
/// left to adopt.
fn node_target(bindings: Vec<AdoptBinding>) -> (AdoptHostTarget, Vec<AdoptBinding>) {
    if bindings.is_empty() {
        return (AdoptHostTarget::none(), bindings);
    }
    let slot = AdoptHostSlot {
        slot: HostSlot::FIRST.index(),
        kind: AdoptHostKind::Host { process: None },
        epoch: None,
    };
    match AdoptHostTarget::new(vec![slot], None) {
        Ok(target) => adoptable(target, bindings),
        Err(_) => (AdoptHostTarget::none(), Vec::new()),
    }
}

/// `machine` as the Workbench names it.
fn workbench_machine(machine: &MachineId) -> Option<WorkbenchMachineId> {
    WorkbenchMachineId::parse(machine.as_str()).ok()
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
