//! The new side of a Server restart that keeps terminals: the successor Server the
//! `orchbee` requesting the restart started suspended and named in the Session record's `successor`
//! entry. It checks that the running Server and its Terminal Host can hand the Session over, starts
//! its own Worker on the Worker endpoint the restart's ticket names, and asks the running Server to
//! `prepare`. From `prepared` it has 25 seconds to take the Session store and the exact capture,
//! let its Worker adopt the Hosts, or adopt nothing when none runs, write the binding record and
//! commit under the record's writer lock. After the commit it ends the replaced Server and opens the
//! Session as any start does. Until `prepared` a refusal ends its Worker and names the reason in its
//! exit code; afterwards a failure ends its Worker and asks the replaced Server to take the Session
//! back.
//!
//! A running Server that lost its Worker and does not get one back holds no terminal to hand over and
//! refuses to `prepare`. This Server ends it instead and takes over what it last saved, as a start
//! after a crash does; should it fail then, no Server serves, and the next start recovers the
//! Session.
//!
//! A macOS or Linux successor first catches stop signals and leaves the requester's session, as a
//! start there does, and removes the socket files the replaced Server left before it opens the
//! Session. It records `handover-successor`.

use super::{
    Admitting, admit_worker, adoption, checkpoint,
    gone_host::{self, KeeperSeen},
    stop,
};
use crate::{
    agent_service::{AgentPolicy, AgentService},
    session_shutdown::SessionShutdown,
    worker_registry::WorkerRegistry,
};
use orchbee_connection_handshake::{
    CapabilitySet, ConnectionKind, EnvironmentName, Extensions, GenerationRange, HandoverOutcome,
    HandoverRefusal, HandoverStep, HandoverTicket, ProcessRole, ProcessState, QueryResult,
    RECONNECT,
};
use orchbee_local_client_protocol::{
    HandoverReply, exchange_handover_before, exchange_query_before,
};
use orchbee_local_ipc::LocalListener;
use orchbee_local_runtime::{
    Cohort, CohortArtifact, DataRoot, ExactProcess, HostPresence, HostSlotPresence, LockAttempt,
    LogField, LogLevel, LogValue, ModeCheckedLocalSessionRendezvous as Rendezvous,
    ModeCheckedSessionLock, RestartRefusal, RetainedChild, RetainedSessionRecord, SuccessorRecord,
};
use orchbee_local_worker_protocol::WorkerId;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::{
    ffi::OsStr,
    fmt, io,
    path::Path,
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

/// What the checks, the Worker start and its admission get together.
const CHECK: Duration = Duration::from_secs(30);
/// How long one `query` of the running Server may take.
const QUERY: Duration = Duration::from_secs(5);
/// How long one `query` of a Host may take, which a slow one is asked again.
const HOST_QUERY: Duration = Duration::from_secs(2);
/// How long the running Server may take to answer `prepare`; it answers within 40 seconds or not
/// at all.
const PREPARE: Duration = Duration::from_secs(45);
/// What the restart has from `prepared` to the commit, inside the replaced Server's 30-second
/// lease.
const COMMIT: Duration = Duration::from_secs(25);
/// How long the replaced Server may take to answer `commit` or `abort`.
const STEP: Duration = Duration::from_secs(10);
/// How long the replaced Server may take to leave after the commit before it is ended.
const LEAVE: Duration = Duration::from_secs(30);
/// How long the Session lifetime lock may stay held by the leaving Server.
const LIFETIME: Duration = Duration::from_secs(10);
/// What the opened Session's restored launches get, as at any start.
const OPEN: Duration = Duration::from_secs(20);
/// How long a Worker this Server ends may take to exit, or a replaced Server without one.
const END: Duration = Duration::from_secs(5);
/// How long the running Server may take to answer and to settle what it is about: to get a lost
/// Worker back, whose adoption of the Hosts may last 18 seconds, or to start, end or recover a Host.
const SETTLE: Duration = Duration::from_secs(20);
/// How often it is looked at meanwhile.
const SETTLE_LOOK: Duration = Duration::from_millis(500);

/// The `query` extension that lists what each connected Client offered.
const CLIENTS: &str = "clients";
/// The `query` extension that counts the background programs the running Worker runs.
const BACKGROUND_PROGRAMS: &str = "background-programs";

const RECORD: &str = "handover-successor";

/// A refusal before the replaced Server prepared, which this Server's exit code names.
#[derive(Debug)]
pub(crate) struct Refused(pub(crate) RestartRefusal);

impl fmt::Display for Refused {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "restart refused: {}", self.0.name())
    }
}

impl std::error::Error for Refused {}

/// Runs the successor Server of the restart `ticket` names for the Session at `runtime`, which
/// began while the store's active version was `began`, when its requester read one.
pub(in crate::local_worker_service) fn run(
    runtime: &Path,
    ticket: HandoverTicket,
    began: Option<String>,
    #[cfg(windows)] configuration: orchbee_local_runtime::UserSettingsLoad,
    #[cfg(unix)] configuration: super::super::startup_configuration::Location,
) -> io::Result<()> {
    // First, so a stop signal that arrives during the restart waits for the signal thread.
    #[cfg(unix)]
    let signals = super::signals::catch()?;
    // Out of the requester's session, so its terminal's signals no longer reach this Server.
    #[cfg(unix)]
    nix::unistd::setsid()?;
    #[cfg(unix)]
    let configuration =
        super::super::read_configuration(configuration, runtime).map_err(io::Error::other)?;
    let started = Instant::now();
    let deadline = started + CHECK;
    let cohort = Cohort::current(deadline)?;
    let session = Rendezvous::from_runtime_directory(runtime).map_err(io::Error::other)?;
    // What the Session chose for itself, such as the plugins it enables, is read for it.
    if let Ok(name) = session.session_name() {
        orchbee_server::serve_session(name);
    }
    let root = DataRoot::resolve(|name| std::env::var_os(name))
        .map_err(|_| io::Error::from(io::ErrorKind::NotFound))?;
    let environment = orchbee_local_runtime::environment_name();
    let mut record = match SuccessorRecord::open(&root, &session, *ticket.as_bytes()) {
        Ok(record) => record,
        Err(_) => return Err(refused(RestartRefusal::NotRecorded, started)),
    };
    let replaced = match (session.activation_started(), record.open_replaced()) {
        (Ok(true), Ok(Some(replaced))) => replaced,
        _ => return Err(refused(RestartRefusal::NotServing, started)),
    };
    let host_program = cohort.executable(CohortArtifact::TerminalHost);
    let Checked {
        worker_id,
        worker_serves,
    } = check(
        &root,
        &session,
        &record,
        &environment,
        &host_program,
        deadline,
    )
    .map_err(|refusal| refused(refusal, started))?;

    // The Worker connects to the endpoint the ticket names: the running Server still serves the
    // Session's own until it leaves.
    let endpoint = session.successor_worker_socket_path(*ticket.as_bytes());
    let listener = LocalListener::bind(&endpoint)?;
    #[cfg(unix)]
    let mut bound = BoundEndpoint(Some(endpoint));
    #[cfg(unix)]
    if let Some(path) = &bound.0 {
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
    }
    listener.set_nonblocking(true)?;
    let agents = Arc::new(AgentService::open_observing(
        AgentPolicy {
            read: true,
            manage: true,
        },
        None,
    )?);
    let shutdown = Arc::new(SessionShutdown::default());
    #[cfg(unix)]
    let own = super::own_stop_identity()?;
    #[cfg(unix)]
    signals.forward(Arc::clone(&shutdown), own)?;
    #[cfg(unix)]
    let socket_root = session.hold_socket_root()?;
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let executable = cohort.executable(CohortArtifact::Worker);
    let worker_argument = format!("{:032x}", u128::from_be_bytes(worker_id.as_bytes()));
    let ticket_argument = ticket.to_string();
    let arguments = [
        OsStr::new("--runtime-directory"),
        runtime.as_os_str(),
        OsStr::new("--worker-id"),
        OsStr::new(&worker_argument),
        OsStr::new("--ticket"),
        OsStr::new(&ticket_argument),
    ];
    let mut worker = record
        .spawn_worker(&executable, &arguments, deadline)
        .inspect_err(|_| failed("start", started))?;
    let mut carrier = None;
    let admitted = admit_worker(
        &listener,
        &mut worker,
        Admitting {
            registry: &registry,
            cohort: cohort.identity(),
            agents: &agents,
            replacing: Some(worker_id),
            shutdown: &shutdown,
        },
        deadline,
        &mut carrier,
    );
    if let Err(error) = admitted {
        failed("start", started);
        return Err(checkpoint::abort_before_launch(worker, carrier, error));
    }
    let Some(carrier) = carrier else {
        failed("start", started);
        return Err(checkpoint::abort_before_launch(
            worker,
            None,
            io::Error::other("Worker wire owner did not start"),
        ));
    };

    let prepared = if worker_serves {
        exchange_handover_before(
            session.client_socket_path(),
            environment.clone(),
            HandoverStep::Prepare,
            ticket,
            Instant::now() + PREPARE,
            None,
        )
    } else {
        if record
            .end_replaced(&replaced, Instant::now() + END)
            .is_err()
        {
            end_worker(worker);
            return Err(refused(RestartRefusal::WorkerUnavailable, started));
        }
        Ok(HandoverReply::Result(HandoverOutcome::Prepared))
    };
    match prepared {
        Ok(HandoverReply::Result(HandoverOutcome::Prepared)) => {}
        Ok(HandoverReply::Result(HandoverOutcome::Refused(reason))) => {
            end_worker(worker);
            return Err(refused(refusal_of(reason), started));
        }
        Ok(HandoverReply::Unsupported) => {
            end_worker(worker);
            return Err(refused(RestartRefusal::Unsupported, started));
        }
        Err(error) if !error.submitted => {
            end_worker(worker);
            return Err(refused(RestartRefusal::NotServing, started));
        }
        // The running Server may hold the Session for this ticket.
        Ok(HandoverReply::Result(_)) | Err(_) => {
            end_worker(worker);
            abort(&session, &environment, ticket);
            failed("prepare", started);
            return Err(io::Error::other("the running Server did not prepare"));
        }
    }

    let commit_deadline = Instant::now() + COMMIT;
    let taken = take_over(
        &root,
        &session,
        &mut record,
        &registry,
        worker_id,
        &configuration,
        commit_deadline,
    );
    let (kept, handle, terminals, mut pending) = match taken {
        Ok(taken) => taken,
        Err((phase, error)) => {
            end_worker(worker);
            abort(&session, &environment, ticket);
            failed(phase, started);
            return Err(error);
        }
    };

    // The record names this Server: the replaced one leaves on `commit`, or once its lease ends.
    let _ = exchange_handover_before(
        session.client_socket_path(),
        environment,
        HandoverStep::Commit,
        ticket,
        Instant::now() + STEP,
        None,
    );
    leave(&replaced);
    let opened = (|| {
        let lifetime = lifetime_lock(&session)?;
        // The replaced Server leaves its socket files, which no listener serves once it ended; the
        // Worker endpoint of this restart stays, where this successor's Worker connects.
        #[cfg(unix)]
        session.remove_endpoints_beside(&lifetime, *ticket.as_bytes())?;
        let activation = session.retain_active_record()?;
        let session_record = RetainedSessionRecord::retain(&root, &session)?;
        kept.committed(RetainedSessionRecord::retain(&root, &session)?)?;
        Ok::<_, io::Error>((lifetime, activation, session_record))
    })();
    let (lifetime, activation, session_record) = match opened {
        Ok(opened) => opened,
        Err(error) => {
            failed("open", started);
            return Err(error);
        }
    };
    record_outcome(
        LogLevel::Info,
        &[
            ("outcome", LogValue::Token("committed")),
            ("elapsedMs", LogValue::Count(milliseconds(started))),
        ],
    );
    // The Session's stop removes the endpoint from here on.
    #[cfg(unix)]
    bound.0.take();
    super::configure_nodes(
        &terminals,
        &shutdown,
        &root,
        &session_record,
        &session,
        &cohort,
        &registry,
        pending.take_restored_nodes(),
        Some(kept.node_turns()),
    );
    stop::run(
        stop::Owners {
            session,
            lifetime,
            #[cfg(unix)]
            socket_root,
            record: activation,
            worker,
            carrier,
            handle,
            adopted: true,
            listener,
            registry,
            waker: Arc::downgrade(&shutdown),
            worker_executable: executable,
            serving: crate::local_client_service::ServingWorker::default(),
            ingress: None,
            terminals,
            agents,
            checkpoint: Some(kept),
            automatic_updates: None,
            update_job: Arc::default(),
            session_record,
            worker_ticket: Some(ticket),
            began_active: began,
        },
        shutdown,
        #[cfg(unix)]
        own,
        cohort.identity(),
        pending,
        Instant::now() + OPEN,
        configuration,
    )
}

/// What the checks found of the running Server.
struct Checked {
    /// The Session Worker id the binding record names, which this Server's Worker keeps.
    worker_id: WorkerId,
    /// Whether that Server's Worker serves, so it can prepare.
    worker_serves: bool,
}

/// What one look at the running Server and its Hosts found.
enum Look {
    /// They can hand the Session over.
    Settled(Checked),
    /// That Server or its Worker is about to change something here; the refusal says what if it
    /// does not.
    Changing(RestartRefusal),
}

/// Checks that the running Server and its Terminal Hosts can hand the Session over, and gives them
/// [`SETTLE`] to finish what they are about, since a refusal that ends by itself would leave the
/// Session on the old version until its next try, and a `host` one until a person acts.
fn check(
    root: &DataRoot,
    session: &Rendezvous,
    record: &SuccessorRecord,
    environment: &EnvironmentName,
    host_program: &Path,
    deadline: Instant,
) -> Result<Checked, RestartRefusal> {
    let until = deadline.min(Instant::now() + SETTLE);
    loop {
        let last = Instant::now() >= until;
        let seen = look(
            root,
            session,
            record,
            environment,
            host_program,
            deadline,
            last,
        )?;
        match seen {
            Look::Settled(checked) => return Ok(checked),
            Look::Changing(refusal) if last => return Err(refusal),
            Look::Changing(_) => thread::sleep(SETTLE_LOOK),
        }
    }
}

/// Looks once. A Session with no running Host hands over with nothing to adopt. `host_program` is
/// this build's Terminal Host, which this Server's Worker keeps as its own Host wherever one runs it.
///
/// The `last` look takes what does not settle and this Server's Worker can deal with. A Server that
/// lost its Worker may have lost it to a Host that ended or hangs, which that Worker recovers from
/// the Session's Keeper, so beside a Keeper neither refuses; nor does a Host that does not end or
/// answer and runs no recorded terminal, which that Worker ends.
fn look(
    root: &DataRoot,
    session: &Rendezvous,
    record: &SuccessorRecord,
    environment: &EnvironmentName,
    host_program: &Path,
    deadline: Instant,
    last: bool,
) -> Result<Look, RestartRefusal> {
    let changing = |refusal| Ok(Look::Changing(refusal));
    let answered = match running_server(session, record, environment, deadline) {
        Err(refusal @ RestartRefusal::NotServing) => return changing(refusal),
        answered => answered?,
    };
    let worker_serves = answered
        .processes()
        .iter()
        .any(|entry| entry.role == ProcessRole::Worker);
    if !worker_serves && !last {
        return changing(RestartRefusal::WorkerUnavailable);
    }
    // A count the running Worker did not give in time reads as not idle.
    let programs = answered
        .extensions()
        .get(BACKGROUND_PROGRAMS)
        .and_then(serde_json::Value::as_u64);
    match programs {
        Some(0) => {}
        Some(_) => return Err(RestartRefusal::BackgroundPrograms),
        None if worker_serves => return changing(RestartRefusal::WorkerUnavailable),
        None => {}
    }
    if !clients_rejoin(answered.extensions()) {
        return Err(RestartRefusal::Clients);
    }
    let retained =
        RetainedSessionRecord::retain(root, session).map_err(|_| RestartRefusal::Records)?;
    // A start under way holds the record. One that ended without a process left its slot spawning,
    // and until that is freed the running Server can neither write what this restart takes over nor
    // start a Worker again should this restart fail.
    if retained
        .release_ended_starts(Instant::now() + SETTLE_LOOK)
        .is_err()
    {
        return changing(RestartRefusal::Busy);
    }
    let mut slots = retained.hosts().map_err(|_| RestartRefusal::Records)?;
    let keeper = gone_host::session_keeper(&retained) != KeeperSeen::None;
    let mut hosts = Vec::new();
    for slot in &slots {
        match slot.presence {
            HostPresence::NotStarted | HostPresence::Gone => {}
            HostPresence::Running(Some(host)) => hosts.push((slot.slot, host)),
            HostPresence::Spawning => return changing(RestartRefusal::Busy),
            HostPresence::Running(None) | HostPresence::Unknown => {
                return changing(RestartRefusal::Host);
            }
        }
    }
    // This Server's Worker starts a Host of its own unless one already runs its program. With a Host
    // in every slot it first takes one over whose programs the Session's Keeper holds, so only
    // without a Keeper is there no room.
    if !keeper
        && hosts.len() == orchbee_local_runtime::MAXIMUM_HOSTS
        && !hosts
            .iter()
            .any(|(_, host)| runs_program(*host, host_program))
    {
        return Err(RestartRefusal::HostsFull);
    }
    let Some(bindings) = orchbee_local_runtime::read_session_bindings(root, session)
        .ok()
        .flatten()
        .and_then(|bytes| crate::binding_record::decode(&bytes))
    else {
        return changing(RestartRefusal::Records);
    };
    for slot in &mut slots {
        bindings.name_epoch(slot);
    }
    let epochs: Vec<_> = bindings
        .terminals
        .iter()
        .map(|terminal| terminal.binding.identity.host_epoch())
        .collect();
    let bound = |slot: &HostSlotPresence| gone_host::served_one(slot, &slots, &epochs);
    let recovers = keeper && !worker_serves;
    // A Host that ended while no recorded terminal ran in it, as an empty Host ends with its
    // Worker, is freed by the adoption; one that ended with terminals is not handed over. The
    // running Worker recovers those the Keeper holds, or finds them ended.
    let mut gone = slots
        .iter()
        .filter(|slot| slot.presence == HostPresence::Gone);
    if gone.any(bound) && !recovers {
        return changing(if keeper {
            RestartRefusal::Busy
        } else {
            RestartRefusal::Host
        });
    }
    for (slot, host) in hosts {
        let endpoint = Rendezvous::slot_endpoint_path(session.runtime_directory(), slot);
        let answered = exchange_query_before(
            &endpoint,
            environment.clone(),
            (Instant::now() + HOST_QUERY).min(deadline),
            None,
        );
        match answered.map(|answered| served(&answered, host)) {
            Ok(Served::Adoptable) => {}
            Ok(Served::Incompatible) => return Err(RestartRefusal::Host),
            _ if last && !slots.iter().any(|other| other.slot == slot && bound(other)) => {}
            Err(_) if recovers => {}
            // It ends, another Host takes its slot, or it is slow.
            Ok(Served::Changing) | Err(_) => return changing(RestartRefusal::Busy),
        }
    }
    Ok(Look::Settled(Checked {
        worker_id: WorkerId::from_bytes(bindings.worker_id.as_bytes()),
        worker_serves,
    }))
}

/// What the Server this restart replaces answers, once it is ready and says its restart keeps
/// terminals.
fn running_server(
    session: &Rendezvous,
    record: &SuccessorRecord,
    environment: &EnvironmentName,
    deadline: Instant,
) -> Result<QueryResult, RestartRefusal> {
    let answered = exchange_query_before(
        session.client_socket_path(),
        environment.clone(),
        (Instant::now() + QUERY).min(deadline),
        None,
    )
    .map_err(|_| RestartRefusal::NotServing)?;
    if answered.restart_keeps_terminals() != Some(true) {
        return Err(RestartRefusal::Unsupported);
    }
    match answered.processes() {
        [server, ..]
            if server.role == ProcessRole::Server
                && server.pid.get() == record.replaced_process_id() =>
        {
            if server.state == ProcessState::Ready {
                Ok(answered)
            } else {
                Err(RestartRefusal::Busy)
            }
        }
        _ => Err(RestartRefusal::NotServing),
    }
}

/// What a Host's endpoint answered.
enum Served {
    /// The Host asked for is ready and shares a `worker-host` generation with this build.
    Adoptable,
    /// It is ready, but shares none.
    Incompatible,
    /// It is not ready, as while it ends, or another process answered.
    Changing,
}

/// What `answered` says of the Host `host`, a process ID and start or creation time.
fn served(answered: &QueryResult, host: (u32, u64)) -> Served {
    let ours = ConnectionKind::WorkerHost.supported_generations();
    let Some(entry) = answered.processes().first().filter(|entry| {
        entry.role == ProcessRole::TerminalHost
            && entry.pid.get() == host.0
            && entry.state == ProcessState::Ready
    }) else {
        return Served::Changing;
    };
    let shares = entry.connections.iter().any(|connection| {
        connection.kind.as_str() == ConnectionKind::WorkerHost.name()
            && connection.generations.highest_common(ours).is_some()
    });
    if shares {
        Served::Adoptable
    } else {
        Served::Incompatible
    }
}

/// Whether the Host `host`, a process ID and start or creation time, runs `program`, as the Worker
/// judges its own Host: a program that cannot be read or resolved counts as `program`.
fn runs_program(host: (u32, u64), program: &Path) -> bool {
    let Some(running) = orchbee_local_runtime::running_program(host) else {
        return true;
    };
    match (
        std::fs::canonicalize(running),
        std::fs::canonicalize(program),
    ) {
        (Ok(running), Ok(program)) => running
            .as_os_str()
            .eq_ignore_ascii_case(program.as_os_str()),
        _ => true,
    }
}

/// Whether every connected Client reconnects to this Server by itself and can join it: it offered
/// `reconnect` and a `client-server` range that meets this build's.
fn clients_rejoin(extensions: &Extensions) -> bool {
    let Some(serde_json::Value::Array(clients)) = extensions.get(CLIENTS) else {
        return false;
    };
    let ours = ConnectionKind::ClientServer.supported_generations();
    clients.iter().all(|client| {
        let generations = client
            .get("generations")
            .and_then(|value| serde_json::from_value::<GenerationRange>(value.clone()).ok());
        let capabilities = client
            .get("capabilities")
            .and_then(|value| serde_json::from_value::<CapabilitySet>(value.clone()).ok());
        generations.is_some_and(|generations| generations.highest_common(ours).is_some())
            && capabilities.is_some_and(|capabilities| capabilities.contains(RECONNECT))
    })
}

type Taken = (
    checkpoint::Kept,
    crate::worker_obcn_carrier::WorkerRequestHandle,
    Arc<crate::local_terminal_service::LocalTerminalService>,
    crate::local_terminal_service::CheckpointRestore,
);

/// Takes the Session from the prepared Server: the store and its exact capture, the Host through
/// this Server's Worker, the binding record, and the commit, all by `deadline`. A failure names its
/// phase.
fn take_over(
    root: &DataRoot,
    session: &Rendezvous,
    record: &mut SuccessorRecord,
    registry: &Arc<Mutex<WorkerRegistry>>,
    worker_id: WorkerId,
    configuration: &orchbee_local_runtime::UserSettingsLoad,
    deadline: Instant,
) -> Result<Taken, (&'static str, io::Error)> {
    let (retained, kept, capture) =
        checkpoint::take(root, session).map_err(|error| ("take", error))?;
    let adopted = (|| {
        // A Session that runs no Host hands over with nothing to adopt: the Worker starts its own
        // Host at the next launch, and the remote nodes come back from the binding record.
        let adopting = match adoption::Adopting::find(&retained, Some(&kept))? {
            Some(adopting) => adopting,
            None => adoption::Adopting::nothing(&kept)?,
        };
        if adopting.worker_id() != worker_id {
            return Err(io::Error::other(
                "the exact capture names another Session Worker",
            ));
        }
        let (handle, mut terminals, pending) =
            adopting.restore(registry, Some(capture), configuration)?;
        terminals.configure_graphics_files(session.runtime_directory());
        kept.write_bindings_exact(&terminals, &stop::checkpoint_worker(&handle)?)?;
        Ok::<_, io::Error>((handle, Arc::new(terminals), pending))
    })();
    let (handle, terminals, pending) = adopted.map_err(|error| ("adopt", error))?;
    if Instant::now() >= deadline {
        return Err(("commit", io::ErrorKind::TimedOut.into()));
    }
    record.commit(deadline).map_err(|error| ("commit", error))?;
    Ok((kept, handle, terminals, pending))
}

/// The socket file of the Worker endpoint a successor bound, which it removes when it fails before
/// it serves the Session; a socket file outlives its listener.
#[cfg(unix)]
struct BoundEndpoint(Option<std::path::PathBuf>);

#[cfg(unix)]
impl Drop for BoundEndpoint {
    fn drop(&mut self) {
        if let Some(path) = self.0.take() {
            let _ = std::fs::remove_file(path);
        }
    }
}

/// Ends the Worker this Server started; its connection's owner ends with it.
fn end_worker(mut worker: RetainedChild) {
    let _ = worker.terminate_before(Instant::now() + END);
}

/// Asks the replaced Server to take the Session back; its lease and the end of this Server's Worker
/// do the same when the request does not arrive.
fn abort(session: &Rendezvous, environment: &EnvironmentName, ticket: HandoverTicket) {
    let _ = exchange_handover_before(
        session.client_socket_path(),
        environment.clone(),
        HandoverStep::Abort,
        ticket,
        Instant::now() + STEP,
        None,
    );
}

/// Waits for the replaced Server to leave, and ends it once [`LEAVE`] has passed.
fn leave(replaced: &ExactProcess) {
    let deadline = Instant::now() + LEAVE;
    while Instant::now() < deadline {
        if replaced.exited().unwrap_or(false) {
            return;
        }
        thread::sleep(Duration::from_millis(50));
    }
    let _ = replaced.end_before(Instant::now() + END);
}

/// The Session lifetime lock, which the replaced Server holds until it ends.
fn lifetime_lock(session: &Rendezvous) -> io::Result<ModeCheckedSessionLock> {
    let deadline = Instant::now() + LIFETIME;
    loop {
        match orchbee_local_runtime::acquire_past_probes(|| {
            session.try_acquire_session_lifetime_lock()
        }) {
            Ok(LockAttempt::Acquired(lifetime)) => return Ok(lifetime),
            Ok(_) if Instant::now() < deadline => thread::sleep(Duration::from_millis(50)),
            Ok(_) => return Err(io::Error::other("Session lifetime is already owned")),
            Err(error) => return Err(io::Error::other(error)),
        }
    }
}

/// The refusal a `prepare` answer names.
fn refusal_of(reason: HandoverRefusal) -> RestartRefusal {
    match reason {
        HandoverRefusal::Busy => RestartRefusal::Busy,
        HandoverRefusal::BackgroundPrograms => RestartRefusal::BackgroundPrograms,
        HandoverRefusal::WorkerUnavailable => RestartRefusal::WorkerUnavailable,
        HandoverRefusal::Clients => RestartRefusal::Clients,
        HandoverRefusal::NotRecorded => RestartRefusal::NotRecorded,
        // `unavailable` answers only a relayed `restart`, never a `prepare`.
        HandoverRefusal::UnknownStep | HandoverRefusal::Unavailable | HandoverRefusal::Unknown => {
            RestartRefusal::Unsupported
        }
    }
}

fn refused(refusal: RestartRefusal, started: Instant) -> io::Error {
    record_outcome(
        LogLevel::Warning,
        &[
            ("outcome", LogValue::Token("refused")),
            ("reason", LogValue::Token(refusal.name())),
            ("elapsedMs", LogValue::Count(milliseconds(started))),
        ],
    );
    io::Error::other(Refused(refusal))
}

fn failed(phase: &'static str, started: Instant) {
    record_outcome(
        LogLevel::Error,
        &[
            ("outcome", LogValue::Token("failed")),
            ("phase", LogValue::Token(phase)),
            ("elapsedMs", LogValue::Count(milliseconds(started))),
        ],
    );
}

fn record_outcome(level: LogLevel, fields: &[LogField]) {
    orchbee_local_runtime::log_event(level, RECORD, fields);
}

fn milliseconds(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}
