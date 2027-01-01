//! The Session's remote nodes: for each machine a launch names, the machine hub's `node` channel to
//! it, the node's Worker admitted over that channel, and the carrier the Session's jobs use there.
//! The Server attaches to the hub as one of its clients and holds it; a node starts when placement
//! first needs it, and a machine that is not online is connected first, as a command that answers
//! no sign-in question connects it. A node whose channel ends keeps its terminals running on the
//! machine: the Server reaches it again until one of its Workers serves, and that Worker adopts the
//! node's Host with the Session's bindings, recovers them from the node's Keeper when the Host is
//! gone and the Keeper kept their programs, or leaves them unavailable when nothing kept them. A
//! machine a person disconnected is never connected for a node: its node returns once someone
//! connects the machine. While a node serves none of its terminals, the Session's terminal runtime
//! names its machine: reconnecting, disconnected while a person disconnected it, updating while
//! Orchbee is installed there, needs-update or local-needs-update while the hub reads the
//! machine's Orchbee or this computer's too old, local-needs-update too once the machine's helper
//! refused this Session's older release, until the hub is attached again, held-by-session or
//! hub-elevated while an older Session or an Orchbee running as administrator keeps the hub from
//! this Server, or given up once nothing reaches the node again until a terminal is created there.
//! Before it serves, a returning node's Worker carries out the stops that Closes recorded while the
//! machine was unreachable and those a Session stop left there, for as long as they may keep it
//! waiting; the terminal service goes on with the rest. No terminal of a gone Host is restored.
//! Once it serves and none of those stops waits, the Session starts there again each terminal its
//! stop ended, unless the Host it adopted keeps a terminal no binding names, which may be one of
//! them. A Server that starts after its predecessor ended, by the Session's stop or not, reaches
//! each node whose terminals or recorded stops it restored from the binding record, or whose
//! terminals it starts there again, as after a loss, since that predecessor's channel ended with
//! it. While a node serves, the commands its terminals run reach the Session through `relay`
//! channels. A machine whose person reclaimed the node ended all of its
//! terminals there and refuses to start it again until a start says the Session recorded that:
//! every Presentation that would start there again is recorded stopped, nothing reaches the node
//! again on its own, and once a saved checkpoint holds the stops the next start a terminal created
//! there makes says so, which starts the node afresh. A machine a person removes from the Session
//! is released first: every Presentation that ran there or would start there again is recorded
//! stopped by the removal, a node that serves ends the Session's terminals there and leaves, and
//! nothing reaches the machine again while this Server runs. A node that does not serve keeps its
//! terminals running there until its person reclaims them or the machine restarts. A start that
//! finds the machine gone from the hub's catalog takes in the removal the same way. The Session's
//! managed machines follow this computer's version through the same hub attachment, which the
//! `follow` module owns.

mod commands;
mod files;
mod follow;
mod naming;
mod saved;

use naming::Reading;

use super::replacement::{Adoption, Class, send_pages};
use crate::{
    fault_records::io_token,
    local_terminal_service::{
        LocalTerminalService, MachineReleased, MachineUpdates, NodeUnreached, RemoteNodes,
        SavedMachine, TerminalPathRules,
    },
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
    CohortArtifact, DataRoot, HostSlot, LogLevel, LogValue, RELEASE_VERSIONS,
    RetainedSessionRecord, log_event,
};
use orchbee_machine_hub_client::{
    AttachFailure, Attachment, ChannelDelivery, ChannelFailure, ChannelHandle, HubClient,
    Incompatible, Notice, PortForward, RequestFailure, Target, carry, pair,
};
use orchbee_machine_protocol::{
    DisplayName, InstallationId, MachineId, Node, Relay, ResetReason, SessionId,
    WorkerId as NodeWorkerId,
    hub::{
        CapacityOutcome, Catalog, Channel, Connect, ConnectFailure, ConnectOutcome, Event,
        MachineEvent, MachineState, MachineStateName, Origin, Reply, Request,
    },
};
use orchbee_workbench_protocol::{
    TerminalRuntimeHolder, TerminalRuntimeStopReason, WorkbenchMachineId, WorkerId,
};
use std::{
    collections::{BTreeMap, BTreeSet},
    io,
    num::NonZeroU16,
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
/// How a node start fails on a machine a person removed from the Session.
const REMOVED: &str = "removed";
/// How a node start fails when the machine's helper runs another release than this Session's. The
/// hub runs its own release there, and an attached hub is never older than this Server, so this
/// Session is the older side, which a hub of its own release alone serves.
const VERSION_MISMATCH: &str = "version-mismatch";
/// How long a reclaim waits for a saved checkpoint to hold the terminals it stopped; one that waits
/// longer is told to the machine at a later start.
const RECORDING: Duration = Duration::from_secs(10);
/// How often a start looks whether the node's previous Worker retired; its channel's carry notices
/// its end within 100 milliseconds.
const RETIRE_POLL: Duration = Duration::from_millis(20);
/// How long the hub may take to say where a machine's home folder is.
const HOME_ASK: Duration = Duration::from_secs(3);
/// How long a connection to a forwarded port waits for the hub to be attached.
const FORWARD_ATTACH: Duration = Duration::from_secs(5);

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
    /// The Worker on which each machine's node still owes the Session its terminals that no longer
    /// run there. Whoever takes one out starts them.
    reopening: Mutex<BTreeMap<MachineId, WorkerPlacement>>,
    /// Each machine's home folder, as it last reported it to the hub.
    homes: Mutex<BTreeMap<MachineId, String>>,
    /// The path rules of each machine's platform, as its link last reported it to the hub.
    platforms: Mutex<BTreeMap<MachineId, TerminalPathRules>>,
    /// The state of each machine, as the hub's notices last told it.
    states: Mutex<BTreeMap<MachineId, MachineStateName>>,
    /// What the hub's notices and the starts it refused last said of each machine they named, and
    /// what the last attach found keeping the hub from this Server. Every change of what the
    /// terminal runtime says of a machine is made under this lock, so a late notice or loss never
    /// names a node that serves again; the locks of `served` and of the runtime are taken under
    /// it, and it is taken under the lock of `hub`.
    readings: Mutex<Readings>,
    /// How often a machine read `online` or the hub was attached again, which wakes the nodes that
    /// wait to be reached again.
    returns: Mutex<u64>,
    returned: Condvar,
    /// The machines whose person reclaimed the node there, which a saved checkpoint records: the
    /// node's next start says so, until a machine accepts one.
    acknowledging: Mutex<BTreeSet<MachineId>>,
    /// The machines a person removed from the Session while this Server runs, as a release or the
    /// hub's catalog said: none is reached again. Changed under the lock of `served`, so a start
    /// either serves before a removal, which then takes its Worker, or sees it before it serves.
    removed: Mutex<BTreeSet<MachineId>>,
    /// The revision and machines of the Session's catalog as the hub's notices last told it whole.
    catalog: Mutex<Option<(u64, BTreeSet<MachineId>)>>,
    /// What ends the channel of each machine's node that served last.
    channels: Mutex<BTreeMap<MachineId, Arc<AtomicBool>>>,
    /// The managed machines' follow of this computer's version.
    follow: Arc<follow::Follow>,
    /// The move turns of each node's Worker that adopted the node's Hosts, where the Session keeps
    /// a binding record, with the Session's own Worker id, whose record they write.
    moves: Option<(Arc<super::checkpoint::NodeTurns>, WorkerId)>,
}

/// What names the nodes of the Session's machines besides their channels.
#[derive(Debug, Default)]
struct Readings {
    /// Whether a person disconnected each machine the hub named, and whether it waits on an
    /// update.
    machines: BTreeMap<MachineId, Reading>,
    /// What keeps the hub from this Server, an older Session or an Orchbee running as
    /// administrator, while the last attach found it so: a lost node waits for it.
    kept: Option<naming::Kept>,
    /// The machines whose helper refused this Session's release since the hub was last attached:
    /// a lost node there reads local-needs-update and is not reached again before the next
    /// attach, which may find a hub of another release.
    refused: BTreeSet<MachineId>,
}

impl Readings {
    /// What names `machine`'s lost node: what the hub last said of the machine, with its helper
    /// refusing this Session's release where it did.
    fn of(&self, machine: &MachineId) -> Reading {
        let reading = self.machines.get(machine).copied().unwrap_or_default();
        if self.refused.contains(machine) {
            reading.refusing()
        } else {
            reading
        }
    }
}

/// A change of what the Session's terminal runtime says of one machine's node.
#[derive(Clone, Copy, Debug)]
enum RuntimeNaming {
    /// The channel of the Worker that served the node ended: named by what the hub last said of
    /// the machine, reconnecting when it said nothing that names the node otherwise.
    Lost(WorkerPlacement),
    /// The hub's notice, or a start the hub refused, says whether a person disconnected the
    /// machine and whether it waits on an update; a node named as lost follows it.
    Read(Reading),
    /// The Server stopped reaching the node whose terminals that Worker served.
    GivenUp(WorkerPlacement),
    /// The machine's helper refused this Session's release for the node whose terminals that
    /// Worker served: nothing reaches it again before the hub is attached again.
    Refused(WorkerPlacement),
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

/// How a node start fails when the hub could not be attached, or its owner ended, by why.
const fn hub_failure(failure: &AttachFailure) -> &'static str {
    match failure {
        AttachFailure::DataRoot => "hub-data-root",
        AttachFailure::Unavailable => "hub-unavailable",
        AttachFailure::Denied => "hub-denied",
        AttachFailure::Elevated => "hub-elevated",
        AttachFailure::Closing => "hub-closing",
        AttachFailure::Incompatible(Incompatible::Held { .. }) => "hub-held",
        AttachFailure::Incompatible(Incompatible::Asking { .. }) => "hub-asking",
        AttachFailure::Incompatible(Incompatible::Carrying { .. }) => "hub-carrying",
        AttachFailure::Incompatible(Incompatible::Environment { .. }) => "hub-environment",
        AttachFailure::Incompatible(Incompatible::Protocol) => "hub-incompatible",
        AttachFailure::Lost => "hub-lost",
        AttachFailure::Timeout => "hub-timed-out",
    }
}

/// How a node start fails when the hub would not open its channel.
const fn channel_failure(failure: &ChannelFailure) -> &'static str {
    match failure {
        ChannelFailure::Ended(failure) => hub_failure(failure),
        ChannelFailure::Unsendable => "hub-unsendable",
        ChannelFailure::Closed => "hub-lost",
        ChannelFailure::Timeout => "hub-timed-out",
    }
}

/// How a node start fails when its `connect` got no reply.
const fn request_failure(failure: &RequestFailure) -> &'static str {
    match failure {
        RequestFailure::Ended(failure) => hub_failure(failure),
        RequestFailure::Unsendable => "hub-unsendable",
        RequestFailure::Lost => "hub-lost",
        RequestFailure::Unsupported => "unsupported",
        RequestFailure::Timeout => "timed-out",
    }
}

/// How a node start fails when the machine did not come online: the hub's `connect` failure, the
/// side that needs an update for `version-incompatible` when the Machine's state says it.
const fn connect_failure(failure: ConnectFailure, state: Option<MachineStateName>) -> &'static str {
    match (failure, state) {
        (ConnectFailure::VersionIncompatible, Some(MachineStateName::NeedsUpdate)) => {
            "needs-update"
        }
        (ConnectFailure::VersionIncompatible, Some(MachineStateName::LocalNeedsUpdate)) => {
            "local-needs-update"
        }
        (failure, _) => failure.as_str(),
    }
}

/// Connects `machine` through `hub` by `deadline`, as a command that answers no sign-in question.
/// An install the hub has under way there, as its follow makes on a managed machine found behind
/// this computer's version or moved past it, brings the machine online by itself: the `connect`
/// that found it reads `installing`, so one more `connect` waits for that install instead of the
/// start failing while the machine updates.
fn connect(hub: &HubClient, machine: &MachineId, deadline: Instant) -> Result<(), &'static str> {
    let mut waited = false;
    loop {
        let request = Request::Connect(Connect {
            machine: machine.clone(),
            origin: Origin::Command { answers: false },
            draft: None,
            install: false,
        });
        let result = match hub.request(request, deadline) {
            Ok(Reply::Connect(result)) => result,
            Ok(_) => return Err("protocol"),
            Err(failure) => return Err(request_failure(&failure)),
        };
        match result.outcome {
            ConnectOutcome::Online { .. } => return Ok(()),
            // A person disconnected it, saving it disabled: no node connects it.
            ConnectOutcome::NotOnline(ConnectFailure::DisabledMachine) => {
                return Err(DISCONNECTED);
            }
            ConnectOutcome::NotOnline(_)
                if !waited && result.state == Some(MachineStateName::Installing) =>
            {
                waited = true;
            }
            ConnectOutcome::NotOnline(failure) => {
                return Err(connect_failure(failure, result.state));
            }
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
    /// The Session's remote nodes: named on each machine by `root`'s installation ID and the
    /// Session's ID, drawn now when either is unnamed, and reached through the hub `program`
    /// starts. None where a name cannot be read, which the log records. A node's Worker that
    /// adopted the node's Hosts gets `moves`' turns.
    #[expect(
        clippy::too_many_arguments,
        reason = "each argument is a separate owner of the starting Session that the nodes borrow"
    )]
    pub(super) fn open(
        root: &DataRoot,
        record: &RetainedSessionRecord,
        program: PathBuf,
        commands: PathBuf,
        registry: &Arc<Mutex<WorkerRegistry>>,
        terminals: &Arc<LocalTerminalService>,
        shutdown: &Arc<SessionShutdown>,
        moves: Option<Arc<super::checkpoint::NodeTurns>>,
    ) -> Option<Arc<Self>> {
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
        let worker = registry
            .lock()
            .ok()
            .and_then(|registry| registry.request_handle())
            .and_then(|handle| super::stop::checkpoint_worker(&handle).ok());
        let nodes = Arc::new_cyclic(|own| Self {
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
            reopening: Mutex::default(),
            homes: Mutex::default(),
            platforms: Mutex::default(),
            states: Mutex::default(),
            readings: Mutex::default(),
            returns: Mutex::default(),
            returned: Condvar::new(),
            acknowledging: Mutex::default(),
            removed: Mutex::default(),
            catalog: Mutex::default(),
            channels: Mutex::default(),
            follow: Arc::new(follow::Follow::new(orchbee_local_runtime::PRODUCT_VERSION)),
            moves: moves.zip(worker),
        });
        follow::Follow::serve(&nodes);
        Some(nodes)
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

    /// Keeps the platform `event` reports for its machine, by whose rules the Server reads the
    /// directories of the terminals there.
    fn note_platform(&self, event: &MachineEvent) {
        let rules = event
            .remote
            .as_ref()
            .and_then(|remote| remote.platform())
            .and_then(|platform| TerminalPathRules::of_platform(platform.as_str()));
        if let (Some(rules), Ok(mut platforms)) = (rules, self.platforms.lock()) {
            platforms.insert(event.machine.clone(), rules);
        }
    }

    /// Keeps the state `event` reports for its machine, and asks one that is online now for its
    /// home folder where none is known, so an answer that names the machine names both.
    fn note_state(&self, event: &MachineEvent) {
        let state = event.state.name();
        if let Ok(mut states) = self.states.lock() {
            states.insert(event.machine.clone(), state);
        }
        let known = |homes: &BTreeMap<_, _>| homes.contains_key(&event.machine);
        if state != MachineStateName::Online || self.homes.lock().is_ok_and(|homes| known(&homes)) {
            return;
        }
        let (own, machine) = (self.own.clone(), workbench_machine(&event.machine));
        // Without the thread the home folder stays unknown until something needs it.
        let _asked = thread::Builder::new()
            .name("orchbee-machine-home".to_owned())
            .spawn(move || {
                if let (Some(nodes), Some(machine)) = (own.upgrade(), machine) {
                    let _home = nodes.home(&machine);
                }
            });
    }

    /// The attached hub, attaching first when none is, which starts one from this Server's own
    /// Client when none runs; a hub owner that ended is replaced.
    fn hub(&self, deadline: Instant, replace: bool) -> Result<Arc<HubClient>, &'static str> {
        self.attach(self.target.clone(), deadline, replace)
    }

    /// The hub a follow of `version`, newer than this Server, tells: the attached one, or one
    /// attached now, which starts from the store's Client of `version` when none runs, never from
    /// this Server's own older Client, so no hub of the release the Session leaves stays behind.
    fn follow_hub(
        &self,
        version: &str,
        deadline: Instant,
        replace: bool,
    ) -> Result<Arc<HubClient>, &'static str> {
        let program = crate::automatic_updates::own_store(&self.target.program)
            .ok_or("store")?
            .join(RELEASE_VERSIONS)
            .join(version)
            .join(CohortArtifact::Client.file_name());
        let target = Target {
            program,
            ..self.target.clone()
        };
        self.attach(target, deadline, replace)
    }

    /// The attached hub, attaching to `target`'s first when none is; a hub owner that ended is
    /// replaced.
    fn attach(
        &self,
        target: Target,
        deadline: Instant,
        replace: bool,
    ) -> Result<Arc<HubClient>, &'static str> {
        let mut hub = self.hub.lock().map_err(|_| "hub-poisoned")?;
        if let Some(current) = hub.as_ref().filter(|_| !replace) {
            return Ok(Arc::clone(current));
        }
        let attachment = Attachment {
            presence: true,
            asks: false,
            watch: true,
            session_server: true,
        };
        let opened = HubClient::open(target, attachment, deadline);
        self.hold(match &opened {
            Err(AttachFailure::Incompatible(Incompatible::Carrying { version, session })) => {
                TerminalRuntimeHolder::new(version, session.as_deref()).map(naming::Kept::Session)
            }
            Err(AttachFailure::Elevated) => Some(naming::Kept::Elevated),
            _ => None,
        });
        let (client, _attached) = opened.map_err(|failure| hub_failure(&failure))?;
        let client = Arc::new(client);
        // A machine that reads `online`, or a hub attached again, wakes the nodes waiting to be
        // reached again, each machine's event says whether a person disconnected it, and the
        // catalog says which machines the Session keeps; every other notice is taken and dropped,
        // which keeps the owner from pausing on a full queue.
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
                                nodes.note_platform(&event);
                                nodes.note_state(&event);
                                nodes
                                    .name(&event.machine, RuntimeNaming::Read(Reading::of(&event)));
                                nodes.follow.machine(&event);
                            }
                            if event.state == MachineState::Online {
                                Self::woken(&own);
                            }
                        }
                        Some(Notice::Event(Event::Catalog(catalog))) => {
                            if let Some(nodes) = own.upgrade() {
                                nodes.catalog_read(&catalog);
                                nodes
                                    .follow
                                    .catalog(u64::from(catalog.revision()), catalog.machines());
                            }
                        }
                        Some(Notice::Reattached(_)) => {
                            if let Some(nodes) = own.upgrade() {
                                nodes.follow.attached();
                                nodes.attached_again();
                            }
                            Self::woken(&own);
                        }
                        _ => {}
                    }
                }
            })
            .map_err(|_| "thread")?;
        *hub = Some(Arc::clone(&client));
        // Every attach tells the hub the version the managed machines follow.
        self.follow.attached();
        self.attached_again();
        Ok(client)
    }

    /// Reaches again each lost node whose machine's helper refused this Session's release, now
    /// that the hub was attached again, possibly to a hub of another release.
    fn attached_again(&self) {
        let refused = self
            .readings
            .lock()
            .map(|mut readings| std::mem::take(&mut readings.refused))
            .unwrap_or_default();
        let Some(nodes) = self.own.upgrade() else {
            return;
        };
        for machine in refused {
            if let Some(lost) = self.served(&machine) {
                Arc::clone(&nodes).reach_again_later(machine, lost);
            }
        }
    }

    /// Opens `machine`'s `node` channel, [connecting](connect) the machine when it is not online
    /// unless a person disconnected it, and waits for the helper to accept it, which it does once
    /// the node's Worker connected there.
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
                Err(failure) => return Err(channel_failure(&failure)),
            };
            match hub.receive(handle, deadline) {
                Some(ChannelDelivery::Accepted) => return Ok((hub, handle)),
                Some(ChannelDelivery::Reset(ResetReason::NotOnline)) if !connected => {}
                Some(ChannelDelivery::Reset(ResetReason::Reclaimed)) => return Err(RECLAIMED),
                Some(ChannelDelivery::Reset(ResetReason::NotFound))
                    if self.catalog_lacks(machine) =>
                {
                    return Err(REMOVED);
                }
                Some(ChannelDelivery::Reset(ResetReason::VersionMismatch)) => {
                    return Err(VERSION_MISMATCH);
                }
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
            connect(&hub, machine, deadline)?;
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
                again: ![RECLAIMED, REMOVED, VERSION_MISMATCH].contains(&failure),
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
        // A machine removed meanwhile is served no more; whatever runs there keeps running.
        let (lost, removed) = match self.served.lock() {
            Ok(served) => (served.get(machine).copied(), self.removes(machine)),
            Err(_) => return failed("registry".into()),
        };
        if removed {
            return failed(NotStarted {
                failure: REMOVED,
                again: false,
            });
        }
        let bindings = match lost.map(|lost| terminals.adoption_bindings(lost)) {
            None => Vec::new(),
            Some(Ok(bindings)) => bindings,
            Some(Err(_)) => return failed("unavailable".into()),
        };
        let (target, bindings) = node_target(bindings);
        let adopts = !target.is_none();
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
                    (Class::Wait, _) => false,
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
        // with them, unless the machine was removed meanwhile: then the Worker ends them.
        let removed = match self.served.lock() {
            Ok(mut served) => {
                let removed = self.removes(machine);
                if !removed {
                    served.insert(machine.clone(), placement);
                }
                removed
            }
            Err(_) => false,
        };
        if removed {
            self.end_removed(machine, placement, &terminals);
            return failed(NotStarted {
                failure: REMOVED,
                again: false,
            });
        }
        if let Ok(mut channels) = self.channels.lock() {
            channels.insert(machine.clone(), Arc::clone(&stop));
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
        } else {
            if let Ok(mut reopening) = self.reopening.lock() {
                reopening.insert(machine.clone(), placement);
            }
            // The last of the stops still waiting there to end starts them instead.
            if !terminals.recorded_stops_wait(placement.worker_id) {
                self.reopen(machine, placement);
            }
        }
        // A Host the Worker adopted may be older than it, as this computer's update leaves one, so
        // its terminals move into the Worker's own Host and it drains, as on this computer.
        if adopts && let Some((moves, session_worker)) = &self.moves {
            moves.start(
                machine.as_str(),
                &handle,
                &terminals,
                session_worker.clone(),
            );
        }
        Ok(handle)
    }

    /// Starts again on `machine`'s node each terminal of the Session that no longer runs there, if
    /// it still owes them on `worker` and that Worker serves it.
    fn reopen(&self, machine: &MachineId, worker: WorkerPlacement) {
        let owed = self.reopening.lock().is_ok_and(|mut reopening| {
            reopening.get(machine) == Some(&worker) && reopening.remove(machine).is_some()
        });
        let handle = self
            .serving(machine)
            .filter(|handle| WorkerPlacement::of(handle) == Some(worker));
        let (true, Some(handle), Some(terminals), Some(id)) = (
            owed && !self.ending(),
            handle,
            self.terminals.upgrade(),
            workbench_machine(machine),
        ) else {
            return;
        };
        let reopened = terminals.reopen_node_terminals(&id, &handle);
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
        let stopped = capability_worker(worker)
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

    /// Releases `machine` before a person removes it from the Session: takes in the removal, then
    /// has the node's Worker, while one serves, end every terminal of the Session there and stop
    /// its Host, and ends the node's channel. How many of the Session's terminals ran there, and
    /// whether none runs there any more.
    fn release_node(&self, machine: &MachineId) -> MachineReleased {
        let (Some(terminals), Ok(id)) = (
            self.terminals.upgrade(),
            WorkbenchMachineId::parse(machine.as_str()),
        ) else {
            return MachineReleased::default();
        };
        let count = terminals
            .machine_terminals()
            .into_iter()
            .find(|(counted, ..)| counted == &id)
            .map_or(0, |(_, count, _)| count);
        let (_, prior) = self.remove(machine);
        let served = prior.is_some();
        let kept = self.forget(machine, prior, &terminals);
        let ended = match self.serving(machine) {
            Some(handle) => {
                fresh().is_ok_and(|operation| super::stop::dispose_node(&handle, operation))
            }
            // Without a Worker that served the node since this Server started, the terminals an
            // earlier one served may still run there.
            None => count == 0 || (served && !kept),
        };
        // The node's Worker leaves with its channel.
        if let Some(stop) = self
            .channels
            .lock()
            .ok()
            .and_then(|mut channels| channels.remove(machine))
        {
            stop.store(true, Ordering::Release);
        }
        log_event(
            LogLevel::Info,
            "remote-node-released",
            &[
                ("terminals", LogValue::Count(u64::from(count))),
                ("ended", LogValue::Flag(ended)),
            ],
        );
        MachineReleased {
            terminals: count,
            ended,
        }
    }

    /// Records that a person removed `machine` from the Session, so nothing reaches its node again
    /// while this Server runs, and takes the Worker that served the node last: whether the removal
    /// is new, and that Worker.
    fn remove(&self, machine: &MachineId) -> (bool, Option<WorkerPlacement>) {
        let Ok(mut served) = self.served.lock() else {
            return (false, None);
        };
        let new = self
            .removed
            .lock()
            .is_ok_and(|mut removed| removed.insert(machine.clone()));
        (new, served.remove(machine))
    }

    /// Whether a person removed `machine` from the Session while this Server runs.
    fn removes(&self, machine: &MachineId) -> bool {
        self.removed
            .lock()
            .is_ok_and(|removed| removed.contains(machine))
    }

    /// Takes in a removal of `machine` after [`Self::remove`] took `prior`, the Worker that served
    /// its node last: the terminals it served become unavailable, every Presentation that ran there
    /// or would start there again is recorded stopped by the removal, and the machine is no longer
    /// named. Whether the Session kept terminals there, which run on until a Worker ends them.
    fn forget(
        &self,
        machine: &MachineId,
        prior: Option<WorkerPlacement>,
        terminals: &LocalTerminalService,
    ) -> bool {
        let Ok(id) = WorkbenchMachineId::parse(machine.as_str()) else {
            return false;
        };
        let kept = prior
            .map(|prior| terminals.adoption_bindings(prior).unwrap_or_default())
            .unwrap_or_default();
        if let Some(prior) = prior {
            let gone: Vec<TerminalId> = kept.iter().map(|binding| binding.terminal_id).collect();
            let _ = terminals.lose_unadopted(prior, &gone);
        }
        // A machine the Session never placed anything on names no Worker and keeps nothing to stop.
        // The stops reach Clients no later than the machine's naming ends.
        let worker = self
            .workers
            .lock()
            .ok()
            .and_then(|workers| workers.get(machine).cloned())
            .or_else(|| NodeWorkerId::new(terminals.machine_worker(&id)?.as_str()).ok());
        if let Some(worker) = worker.as_ref().and_then(capability_worker)
            && let Err(error) =
                terminals.stop_node_terminals(worker, &id, TerminalRuntimeStopReason::Removed)
        {
            log_event(
                LogLevel::Warning,
                "remote-node-removal-unrecorded",
                &[("error", LogValue::Token(io_token(error.kind())))],
            );
        }
        self.name(machine, RuntimeNaming::Unnamed);
        log_event(LogLevel::Info, "remote-node-removed", &[]);
        !kept.is_empty()
    }

    /// Ends what the Worker `placement` serves on `machine`, which a person removed while that
    /// Worker started: its terminals are recorded stopped by the removal, and it ends them there.
    fn end_removed(
        &self,
        machine: &MachineId,
        placement: WorkerPlacement,
        terminals: &LocalTerminalService,
    ) {
        self.forget(machine, Some(placement), terminals);
        if let Some(handle) = self
            .serving(machine)
            .filter(|handle| WorkerPlacement::of(handle) == Some(placement))
        {
            let _ended =
                fresh().is_ok_and(|operation| super::stop::dispose_node(&handle, operation));
        }
    }

    /// Takes in the Session's catalog of machines, as a hub notice told it whole.
    fn catalog_read(&self, catalog: &Catalog) {
        if let Ok(mut seen) = self.catalog.lock() {
            *seen = Some((
                u64::from(catalog.revision()),
                catalog.machines().iter().cloned().collect(),
            ));
        }
    }

    /// Whether the Session's catalog, as the hub last told it, lacks `machine`, which a person then
    /// removed. The catalog of revision 0 the hub serves while it cannot read the Session's list
    /// says nothing.
    fn catalog_lacks(&self, machine: &MachineId) -> bool {
        self.catalog.lock().is_ok_and(|seen| {
            seen.as_ref()
                .is_some_and(|(revision, machines)| *revision > 0 && !machines.contains(machine))
        })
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
        // A removed machine is reached no more, not even through a node that still serves.
        let removed = || NotStarted {
            failure: REMOVED,
            again: false,
        };
        if self.removes(machine) {
            return Err(removed());
        }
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
        if self.removes(machine) {
            return Err(removed());
        }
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
                    self.name(machine, RuntimeNaming::Read(Reading::DISCONNECTED));
                } else if not_started.failure == RECLAIMED {
                    self.reclaimed(machine, &worker);
                } else if not_started.failure == REMOVED {
                    // The hub's catalog lacks the machine, unless a release removed it meanwhile.
                    if let (Some(terminals), (true, prior)) =
                        (self.terminals.upgrade(), self.remove(machine))
                    {
                        self.forget(machine, prior, &terminals);
                    }
                } else if not_started.failure == VERSION_MISMATCH {
                    // Nothing reaches the node again before the hub is attached again, or a
                    // terminal is created there; the Session's update reaches it at once.
                    if let Some(lost) = self.served(machine) {
                        self.name(machine, RuntimeNaming::Refused(lost));
                    }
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
        if let Some(terminals) = nodes.terminals.upgrade() {
            terminals.note_node_loss(lost);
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
    /// [`Self::readings`]. A loss or a give-up names the node only while the Worker it concerns is
    /// still the one that served it last: a node another Worker serves since is not named.
    fn name(&self, machine: &MachineId, naming: RuntimeNaming) {
        let (Some(terminals), Ok(id)) = (
            self.terminals.upgrade(),
            WorkbenchMachineId::parse(machine.as_str()),
        ) else {
            return;
        };
        let Ok(mut readings) = self.readings.lock() else {
            return;
        };
        if let RuntimeNaming::Lost(lost)
        | RuntimeNaming::GivenUp(lost)
        | RuntimeNaming::Refused(lost) = naming
            && self.served(machine) != Some(lost)
        {
            return;
        }
        let runtime = terminals.terminal_runtime();
        let state = match naming {
            RuntimeNaming::Lost(_) => Some(readings.of(machine).lost()),
            RuntimeNaming::Read(reading) => {
                if reading == Reading::default() {
                    readings.machines.remove(machine);
                } else {
                    readings.machines.insert(machine.clone(), reading);
                }
                readings.of(machine).follows(runtime.machine(&id))
            }
            RuntimeNaming::Refused(_) => {
                readings.refused.insert(machine.clone());
                Some(readings.of(machine).lost())
            }
            RuntimeNaming::GivenUp(_) => Some(MachineRuntimeState::GivenUp),
            RuntimeNaming::Unnamed => {
                readings.refused.remove(machine);
                None
            }
        };
        runtime.set_machine(&id, naming::held(state, readings.kept.as_ref()));
    }

    /// Records what keeps the hub from this Server, an older Session or an Orchbee running as
    /// administrator, as an attach found it, or, with `None`, that nothing does, and renames each
    /// node named as lost by it, under [`Self::readings`]: once an attach succeeds or fails another
    /// way, a held node reads as it did before.
    fn hold(&self, kept: Option<naming::Kept>) {
        let Some(terminals) = self.terminals.upgrade() else {
            return;
        };
        let Ok(mut readings) = self.readings.lock() else {
            return;
        };
        if readings.kept == kept {
            return;
        }
        readings.kept = kept;
        let runtime = terminals.terminal_runtime();
        for (id, named) in runtime.current().machines {
            let reading = MachineId::new(id.as_str())
                .map(|machine| readings.of(&machine))
                .unwrap_or_default();
            let state = naming::held(reading.follows(Some(named)), readings.kept.as_ref());
            runtime.set_machine(&id, state);
        }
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
        // A removed machine is reached for nothing.
        if self.removes(&machine) {
            return None;
        }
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

    fn known_home(&self, machine: &WorkbenchMachineId) -> Option<String> {
        let machine = MachineId::new(machine.as_str()).ok()?;
        self.homes.lock().ok()?.get(&machine).cloned()
    }

    fn saved(&self) -> Vec<SavedMachine> {
        let states = self.states.lock().map(|states| states.clone());
        let states = states.unwrap_or_default();
        saved::named(&self.target.root, &self.target.session)
            .into_iter()
            .filter_map(|(id, label)| {
                let machine = workbench_machine(&id)?;
                Some(SavedMachine {
                    label,
                    state: states.get(&id).copied(),
                    home: self.known_home(&machine),
                    machine,
                })
            })
            .collect()
    }

    fn path_rules(&self, machine: &WorkbenchMachineId) -> Option<TerminalPathRules> {
        let machine = MachineId::new(machine.as_str()).ok()?;
        self.platforms.lock().ok()?.get(&machine).copied()
    }

    fn serving(&self, machine: &WorkbenchMachineId) -> Option<WorkerRequestHandle> {
        Self::serving(self, &MachineId::new(machine.as_str()).ok()?)
    }

    fn forward(
        &self,
        machine: &WorkbenchMachineId,
        port: NonZeroU16,
        wanted: NonZeroU16,
        exactly: bool,
    ) -> io::Result<PortForward> {
        // The hub carries a connection to a machine's port only where it carries a page's.
        if !orchbee_local_runtime::web_pages_live() {
            return Err(io::ErrorKind::Unsupported.into());
        }
        let machine = MachineId::new(machine.as_str()).map_err(io::Error::other)?;
        let listed = self.catalog.lock().is_ok_and(|catalog| {
            catalog
                .as_ref()
                .is_none_or(|(_, machines)| machines.contains(&machine))
        });
        if !listed || self.removes(&machine) {
            return Err(io::ErrorKind::NotFound.into());
        }
        let own = self.own.clone();
        PortForward::start(
            move |anew| {
                own.upgrade()?
                    .hub(Instant::now() + FORWARD_ATTACH, anew)
                    .ok()
            },
            machine,
            port,
            wanted,
            exactly,
        )
    }

    fn node_workers(&self) -> Vec<(WorkbenchMachineId, WorkerId)> {
        let workers = self
            .workers
            .lock()
            .map_or_else(|_| BTreeMap::new(), |workers| workers.clone());
        workers
            .iter()
            .filter(|(machine, _)| !self.removes(machine))
            .filter_map(|(machine, worker)| {
                Some((
                    workbench_machine(machine)?,
                    WorkerId::parse(worker.as_str()).ok()?,
                ))
            })
            .collect()
    }

    fn stops_ended(&self, worker: WorkerPlacement) {
        let owing = self.reopening.lock().ok().and_then(|reopening| {
            reopening
                .iter()
                .find(|(_, owed)| **owed == worker)
                .map(|(machine, _)| machine.clone())
        });
        let (Some(machine), Some(nodes)) = (owing, self.own.upgrade()) else {
            return;
        };
        // Each launch waits for the node's Worker, which the caller cannot.
        let spawned = thread::Builder::new()
            .name("orchbee-node-reopen".to_owned())
            .spawn(move || nodes.reopen(&machine, worker));
        if spawned.is_err() {
            log_event(
                LogLevel::Warning,
                "remote-node-not-reopened",
                &[("failure", LogValue::Token("thread"))],
            );
        }
    }

    fn release(&self, machine: &WorkbenchMachineId) -> MachineReleased {
        MachineId::new(machine.as_str()).map_or_else(
            |_| MachineReleased::default(),
            |machine| self.release_node(&machine),
        )
    }

    fn machine_updates(&self) -> Option<MachineUpdates> {
        self.follow.updates()
    }

    fn follow(&self, version: &str, settled_by: Instant) {
        self.follow.follow(version, settled_by);
    }

    fn machines_hold(&self, now: Instant) -> bool {
        self.follow.holds(now)
    }

    fn record_move_wait(&self, waited: Duration) {
        self.follow.record_wait(waited);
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

/// What a node's next Worker adopts of `bindings`, the terminals the Worker before it served:
/// every Host the node registers, which only that Worker can read, so every slot is named with no
/// process and no epoch, or nothing when no terminal is left to adopt. A node's Worker after this
/// computer's update holds the older Host its predecessor ran beside its own, in another slot.
fn node_target(bindings: Vec<AdoptBinding>) -> (AdoptHostTarget, Vec<AdoptBinding>) {
    if bindings.is_empty() {
        return (AdoptHostTarget::none(), bindings);
    }
    let slots = HostSlot::ALL
        .into_iter()
        .map(|slot| AdoptHostSlot {
            slot: slot.index(),
            kind: AdoptHostKind::Host { process: None },
            epoch: None,
        })
        .collect();
    match AdoptHostTarget::new(slots, None) {
        Ok(target) => (target, bindings),
        Err(_) => (AdoptHostTarget::none(), Vec::new()),
    }
}

/// `machine` as the Workbench names it.
fn workbench_machine(machine: &MachineId) -> Option<WorkbenchMachineId> {
    WorkbenchMachineId::parse(machine.as_str()).ok()
}

/// The capability-node identity of the node Worker id `worker`.
fn capability_worker(worker: &NodeWorkerId) -> Option<orchbee_capability_node_protocol::WorkerId> {
    let worker = u128::from_str_radix(worker.as_str(), 16).ok()?;
    orchbee_capability_node_protocol::WorkerId::from_bytes(worker.to_be_bytes()).ok()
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
