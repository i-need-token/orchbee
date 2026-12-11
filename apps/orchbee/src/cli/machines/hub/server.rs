//! The hub process: the lock before the endpoint, the listener, the admission of each candidate
//! under the candidate deadline, the askpass endpoint, the supervisor that owns the expiry, the Session reads, each
//! Machine's timed transitions and the start of each carrier, and the closing that ends with
//! `bye`, every carrier ended, the endpoint closed and the lock released.

use super::super::{
    capacity::Sampler,
    shared_carrier::{acceptor_profile, answer, query},
};
use super::{
    askpass,
    carrier::{self, Launch},
    catalog::{Machines, saved_everywhere},
    draft_ledger::DraftLedger,
    environment::Environment,
    lifetime::{Lifetime, Moment, ReadDue},
    machine, peer, relay,
    sources::{self, Downloads, Finder},
    state::{CANDIDATES, CONTROLS, Hub, Line, PEERS, Releasing, Shared, shows_offers},
};
use orchbee_connection_handshake::{
    AcceptorLoad, AcceptorMessage, AcceptorProfile, CANDIDATE_DEADLINE, CapabilityName,
    ConnectionKind, Decision, DrainResult, ExitResult, Extensions, InitiatorMessage, ProcessRole,
    ProcessState, ReadError, RejectionReason, RequestKind, Unsupported, read_initiator_message,
};
use orchbee_local_runtime::{
    DataRoot, HeldLock, LogRole, SessionName, create_private_directory, install_diagnostic_log,
    log_panicked, machine_hub_endpoint, panic_thread_token,
};
use orchbee_machine_hub_client::{
    self as machine_hub, Holding, LocalListener, LocalStream, bind_locked, hold_folder,
};
use orchbee_machine_protocol::ByeReason;
use std::{
    cell::Cell,
    fs::TryLockError,
    io::{self, Read},
    panic::PanicHookInfo,
    path::Path,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// The status after closing, or when another hub holds the lock.
const CLOSED: u8 = 0;
/// The status when the hub cannot serve: no data root, no lock, no endpoint, or no askpass
/// endpoint.
const CANNOT_SERVE: u8 = 1;
/// The expiry: a hub nothing holds closes this soon, so closing every window and Session leaves no
/// process behind.
const EXPIRY: Duration = Duration::from_secs(10);
/// One Session read covers every Session within this.
const SESSION_READ: Duration = Duration::from_secs(5);
/// How long a name the hub cannot take is retried.
const BIND_RETRY: Duration = Duration::from_secs(2);
const RETRY_PAUSE: Duration = Duration::from_millis(20);
/// The listener's pause between accept attempts.
const ACCEPT_PAUSE: Duration = Duration::from_millis(10);
/// How often closing looks again at the routes and reads it waits for.
const CLOSING_LOOK: Duration = Duration::from_millis(100);
/// How long closing lets the writers finish with `bye`.
const FAREWELL: Duration = Duration::from_secs(2);
/// A bound on writing one refusal to a candidate.
const REFUSAL_WRITE: Duration = Duration::from_secs(1);
/// How long the supervisor sleeps with nothing due.
const IDLE_WAKE: Duration = Duration::from_secs(60);
/// How long closing waits for ended carriers to be reaped; each settles within 5 seconds.
const CARRIERS_END: Duration = Duration::from_secs(10);
/// Bounded OS credential-store cleanup on normal shutdown and explicit `exit`.
const CLOSE_FORGET_BOUND: Duration = Duration::from_secs(3);
const EXIT_FORGET_BOUND: Duration = Duration::from_secs(2);

/// Runs the hub until it closes and returns its exit status.
pub(super) fn serve() -> u8 {
    install_diagnostic_log(LogRole::Client);
    end_on_panic();
    // A Unix hub leaves the session and process group of the client that started it, so the
    // terminal that client runs in signals it neither at an interrupt nor when it closes. A hub
    // already leading a group, as one a shell starts by hand, stays where it is.
    #[cfg(unix)]
    let _left = nix::unistd::setsid();
    let environment = Environment::take();
    let Ok(root) = DataRoot::resolve(|name| environment.get(name)) else {
        return CANNOT_SERVE;
    };
    let lock = match take_lock(&root) {
        Ok(Some(lock)) => lock,
        Ok(None) => return CLOSED,
        Err(_) => return CANNOT_SERVE,
    };
    let Ok(endpoint) = machine_hub_endpoint(&root) else {
        return CANNOT_SERVE;
    };
    // A socket folder holds the Unix endpoints, kept until the hub has closed them; Windows pipes
    // need none.
    let Ok(_folder) = hold_folder() else {
        return CANNOT_SERVE;
    };
    // Bound at once, so a starting client finds the endpoint instead of starting more hubs; its
    // connection waits in the endpoint until the listener accepts it after the reads below.
    let Some(listener) = bind(&endpoint) else {
        return CANNOT_SERVE;
    };
    let mut drafts = DraftLedger::open(&root);
    // `default`'s catalog is read before the first connection, another Session's when a
    // connection first names it. A draft a crash left behind is settled against every Session's
    // catalog, and stays while any of them cannot be read.
    let machines = Machines::read(&root, &SessionName::default_session(), 0)
        .unwrap_or_else(|_| Machines::empty());
    let startup_sweep = if drafts.has_orphans() {
        saved_everywhere(&root).map_or_else(Vec::new, |saved| {
            drafts.reconcile_catalog(|id| saved.contains(id))
        })
    } else {
        Vec::new()
    };
    let persister = drafts.persister();
    let base = machine_hub::runtime_base(|name| environment.get(name));
    let held = holding(base.as_deref()) == Holding::Held;
    let lifetime = Lifetime::start(environment.expiry().unwrap_or(EXPIRY), held, Moment::now());
    // Every carrier's `ssh` asks through this endpoint, so none starts without it.
    let Some((asking, questions)) = askpass::bind() else {
        return CANNOT_SERVE;
    };
    // The releases of this build's version a copy sends, found once, where the hub finds those of a
    // version it comes to follow, and where it downloads one it lacks. The hub holds its lock, so
    // what an earlier hub downloaded is removed.
    let downloads = Downloads::new(environment.download_feed(), &root.machines()).map(Arc::new);
    let finder = Arc::new(Finder::new(
        environment.releases(),
        environment.store(),
        environment.remote_install().is_some(),
        downloads.is_some(),
    ));
    let releasing = Releasing {
        own: Arc::new(finder.find(sources::own())),
        finder,
        downloads: downloads.clone(),
    };
    let Some(launch) = Launch::new(&environment, asking, downloads).map(Arc::new) else {
        return CANNOT_SERVE;
    };
    let question = environment.question().unwrap_or(machine::QUESTION);
    let shared = Arc::new_cyclic(|this| {
        Shared::new(Hub::new(
            root,
            lifetime,
            machines,
            drafts,
            question,
            releasing,
            this.clone(),
        ))
    });
    // This computer's `capacity` answers come from a reading taken once a second from now on.
    shared.lock().capacities.sample(Sampler::start());
    let profile = Arc::new(acceptor_profile(ConnectionKind::MachineHub));
    let stop = Arc::new(AtomicBool::new(false));
    let mut draft_writer = persister.spawn_writer();
    let listening = {
        let (shared, profile, stop) = (shared.clone(), profile.clone(), stop.clone());
        thread::Builder::new()
            .name("orchbee-hub-listener".into())
            .spawn(move || listen(&shared, &profile, &listener, &stop))
    };
    let Ok(listening) = listening else {
        return CANNOT_SERVE;
    };
    let answering = {
        let (shared, launch, stop) = (shared.clone(), launch.clone(), stop.clone());
        thread::Builder::new()
            .name("orchbee-hub-askpass-listener".into())
            .spawn(move || askpass::listen(&shared, &launch, &questions, &stop))
    };
    let Ok(answering) = answering else {
        stop.store(true, Ordering::Release);
        let _listener_ended = listening.join();
        return CANNOT_SERVE;
    };
    // Sweep orphaned draft credentials only after listeners are running, off every shared lock.
    DraftLedger::spawn_sweep(shared.clone(), startup_sweep);
    supervise(&shared, &launch, base.as_deref());
    close(&shared);
    stop.store(true, Ordering::Release);
    // The endpoint closes before the lock is released, so a successor binds a free name.
    let _listener_ended = listening.join();
    let _askpass_ended = answering.join();
    if let Some(writer) = draft_writer.as_mut() {
        writer.stop_and_join();
    }
    drop(lock);
    CLOSED
}

/// Whether a Session in the runtime base holds this hub, one that lives while its Server is not
/// newer than this hub, or every live Session moved past it, within the read's bound; a read that
/// cannot tell finds no holder, an accepted limit of the lifetime.
fn holding(base: Option<&Path>) -> Holding {
    base.map_or(Holding::Unheld, |base| {
        machine_hub::read_holding_sessions(base, Instant::now() + SESSION_READ)
    })
}

thread_local! {
    static ROLE_OVERRIDE: Cell<Option<&'static str>> = const { Cell::new(None) };
}

struct PeerRoleGuard(&'static str);

impl PeerRoleGuard {
    fn enter() -> Self {
        ROLE_OVERRIDE.with(|slot| slot.set(Some("orchbee-hub-peer-reader")));
        Self("orchbee-hub-peer-reader")
    }
}

impl Drop for PeerRoleGuard {
    fn drop(&mut self) {
        let expected = self.0;
        ROLE_OVERRIDE.with(|slot| {
            if slot.get() == Some(expected) {
                slot.set(None);
            }
        });
    }
}

fn record_panic(panic: &PanicHookInfo<'_>) {
    let current = thread::current();
    let thread = ROLE_OVERRIDE
        .with(Cell::get)
        .unwrap_or_else(|| match current.name() {
            Some("main") | None => "orchbee-hub-supervisor",
            name => panic_thread_token(name),
        });
    log_panicked(Some(thread), panic.location(), None);
}

/// Makes a panic in any of the hub's threads write one structured `panicked` record naming the
/// panicking thread's role and source site, then end the process after the usual report, as a kill
/// would. Unwinding one thread would leave the rest serving wrongly: a listener's panic drops the
/// endpoint while the lock stays held, and a reader's leaves its `presence` counted for ever.
fn end_on_panic() {
    let report = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |panic| {
        record_panic(panic);
        report(panic);
        std::process::abort();
    }));
}

/// Opens `hub.lock` and takes it, or `None` when another hub holds it. The file is created when
/// missing and never removed; the directories that pin it are released once it is open.
fn take_lock(root: &DataRoot) -> io::Result<Option<HeldLock>> {
    let pins = create_private_directory(&root.machines())?;
    let path = root.machine_hub_lock();
    let file = match orchbee_local_runtime::private_filesystem::open_file(&path, false, true) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            match orchbee_local_runtime::private_filesystem::open_file(&path, true, true) {
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
                    orchbee_local_runtime::private_filesystem::open_file(&path, false, true)
                }
                opened => opened,
            }
        }
        opened => opened,
    }?;
    drop(pins);
    match HeldLock::try_exclusive(file) {
        Ok(lock) => Ok(Some(lock)),
        Err(TryLockError::WouldBlock) => Ok(None),
        Err(TryLockError::Error(error)) => Err(error),
    }
}

/// Binds the endpoint under the lock, retrying a name a killed predecessor's pipe still holds for a
/// moment; a socket file a killed predecessor left is removed first.
fn bind(endpoint: &Path) -> Option<LocalListener> {
    let deadline = Instant::now() + BIND_RETRY;
    loop {
        match bind_locked(endpoint) {
            Ok(listener) => return listener.set_nonblocking(true).ok().map(|()| listener),
            Err(_) if Instant::now() < deadline => thread::sleep(RETRY_PAUSE),
            Err(_) => return None,
        }
    }
}

/// Accepts connections until closing ends; each proves its user before a byte is read.
fn listen(
    shared: &Arc<Shared>,
    profile: &Arc<AcceptorProfile>,
    listener: &LocalListener,
    stop: &AtomicBool,
) {
    while !stop.load(Ordering::Acquire) {
        match listener.accept() {
            Ok((stream, ())) => admit(shared, profile, stream),
            // Nothing waits, or a client failed the same-user proof and was dropped unread.
            Err(_) => thread::sleep(ACCEPT_PAUSE),
        }
    }
}

/// Hands an accepted connection to its own admission thread, or refuses it `capacity` unread.
fn admit(shared: &Arc<Shared>, profile: &Arc<AcceptorProfile>, stream: LocalStream) {
    let accepted = Instant::now();
    {
        let mut hub = shared.lock();
        if hub.candidates >= CANDIDATES {
            drop(hub);
            refuse(&stream, profile, RejectionReason::Capacity);
            return;
        }
        hub.candidates += 1;
    }
    let started = {
        let (shared, profile) = (shared.clone(), profile.clone());
        thread::Builder::new()
            .name("orchbee-hub-candidate".into())
            .spawn(move || candidate(&shared, &profile, stream, accepted))
    };
    if started.is_err() {
        shared.lock().candidates -= 1;
    }
}

fn refuse(stream: &LocalStream, profile: &AcceptorProfile, reason: RejectionReason) {
    let _bounded = stream.set_write_timeout(Some(REFUSAL_WRITE));
    answer(
        &mut &*stream,
        &AcceptorMessage::Rejection(profile.reject(reason)),
    );
}

/// Reads one `OBHS` frame within the candidate deadline and answers it; an admitted connection's
/// reader then runs on this thread.
fn candidate(
    shared: &Arc<Shared>,
    profile: &AcceptorProfile,
    stream: LocalStream,
    accepted: Instant,
) {
    let admitted = decide(shared, profile, &stream, accepted + CANDIDATE_DEADLINE);
    shared.lock().candidates -= 1;
    if let Some((id, line)) = admitted {
        let _role = PeerRoleGuard::enter();
        peer::read(shared, &line, id, &stream);
    }
}

fn decide(
    shared: &Arc<Shared>,
    profile: &AcceptorProfile,
    stream: &LocalStream,
    deadline: Instant,
) -> Option<(u64, Arc<Line>)> {
    let message = match read_initiator_message(&mut Deadlined { stream, deadline }) {
        Ok(message) => message,
        Err(ReadError::Closed) => return None,
        Err(ReadError::Io(_)) => {
            refuse(stream, profile, RejectionReason::Timeout);
            return None;
        }
        Err(ReadError::ForeignProtocol | ReadError::Malformed(_)) => {
            refuse(stream, profile, RejectionReason::Malformed);
            return None;
        }
    };
    let mut hub = shared.lock();
    let state = if hub.lifetime.is_closing() {
        ProcessState::Stopping
    } else {
        ProcessState::Ready
    };
    let load = AcceptorLoad {
        session_slot_free: hub.peers.len() < PEERS,
        control_slot_free: hub.controls < CONTROLS,
        state,
    };
    // The slot is taken with the decision, so closing finds every admitted connection.
    let reply = match profile.decide(&message, load) {
        Decision::Accept(reply) => {
            // The reader waits without a bound; the candidate deadline ends here.
            if stream.set_read_timeout(None).is_err() {
                return None;
            }
            let shows_offers = match &message {
                InitiatorMessage::Offer(offer) => shows_offers(offer.product_version.as_str()),
                InitiatorMessage::Request(_) | InitiatorMessage::UnknownRequest(_) => false,
            };
            let (id, line) = hub.register(stream.clone(), shows_offers, &reply.capabilities);
            drop(hub);
            if answer(&mut &*stream, &AcceptorMessage::Answer(reply))
                && peer::start_writer(shared, &line, id, stream.clone())
            {
                return Some((id, line));
            }
            let mut hub = shared.lock();
            hub.close(id);
            hub.release(id);
            hub.release(id);
            shared.wake();
            return None;
        }
        Decision::Reject(rejection) => AcceptorMessage::Rejection(rejection),
        Decision::Unsupported(reply) => AcceptorMessage::Unsupported(reply),
        Decision::Serve(kind) => {
            hub.controls += 1;
            let reply = control(shared, &mut hub, profile, kind, state);
            drop(hub);
            answer(&mut &*stream, &reply);
            if matches!(kind, RequestKind::Exit) {
                let remaining = shared.lock().drafts.pending_ids();
                DraftLedger::forget_bounded(shared, &remaining, EXIT_FORGET_BOUND);
                // `exit` ends the process within the control wait; the system releases lock and pipe.
                std::process::exit(i32::from(CLOSED));
            }
            shared.lock().controls -= 1;
            return None;
        }
    };
    drop(hub);
    answer(&mut &*stream, &reply);
    None
}

fn control(
    shared: &Shared,
    hub: &mut Hub,
    profile: &AcceptorProfile,
    kind: RequestKind,
    state: ProcessState,
) -> AcceptorMessage {
    match kind {
        RequestKind::Query => query_extensions(hub)
            .and_then(|extensions| query(profile, ProcessRole::MachineHub, state, extensions))
            .map_or_else(
                || AcceptorMessage::Rejection(profile.reject(RejectionReason::Capacity)),
                AcceptorMessage::QueryResult,
            ),
        RequestKind::Drain => {
            if hub.lifetime.drain() {
                hub.announce();
                shared.wake();
            }
            AcceptorMessage::DrainResult(DrainResult {
                state: ProcessState::Stopping,
                extensions: Extensions::new(),
            })
        }
        RequestKind::Exit => AcceptorMessage::ExitResult(ExitResult::default()),
        RequestKind::Handover { .. } => AcceptorMessage::Unsupported(Unsupported {
            request: kind.into(),
            extensions: Extensions::new(),
        }),
    }
}

/// The `query-result` extensions that let a client newer than this hub leave it running: whether
/// a sign-in question `ssh` asked waits for its answer, and each local Session whose Server
/// carries remote nodes through this hub, with the oldest version they run.
fn query_extensions(hub: &Hub) -> Option<Extensions> {
    let node_sessions: Vec<_> = hub
        .node_sessions()
        .into_iter()
        .map(|(session, version)| serde_json::json!({ "session": session, "version": version }))
        .collect();
    let mut extensions = Extensions::new();
    extensions
        .insert(
            CapabilityName::new(machine_hub::LOGIN_QUESTION).ok()?,
            hub.asking().into(),
        )
        .ok()?;
    extensions
        .insert(
            CapabilityName::new(machine_hub::NODE_SESSIONS).ok()?,
            node_sessions.into(),
        )
        .ok()?;
    Some(extensions)
}

/// A candidate's reads, each bounded by what remains of the candidate deadline.
struct Deadlined<'a> {
    stream: &'a LocalStream,
    deadline: Instant,
}

impl Read for Deadlined<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let remaining = self.deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(io::ErrorKind::TimedOut.into());
        }
        self.stream.set_read_timeout(Some(remaining))?;
        let mut stream = self.stream;
        stream.read(buffer)
    }
}

/// Owns the Session reads, the one at the expiry deadline included, each Machine's timed
/// transitions, and the start of each carrier, until the hub enters `closing`.
fn supervise(shared: &Arc<Shared>, launch: &Arc<Launch>, base: Option<&Path>) {
    let mut hub = shared.lock();
    loop {
        if hub.lifetime.is_closing() {
            return;
        }
        let starting = std::mem::take(&mut hub.starting);
        if !starting.is_empty() {
            // Each owner starts its child on its own thread, outside the lock.
            drop(hub);
            for (number, route) in starting {
                carrier::start(shared, launch, number, route);
            }
            hub = shared.lock();
            continue;
        }
        hub.every_machine(|machine, cx| machine.tick(cx));
        if !hub.starting.is_empty() {
            continue;
        }
        let now = Moment::now();
        // A route ending wakes the supervisor, so an expired hub closes once the last one ends.
        let due = hub.lifetime.read_due(hub.relays.routes());
        let read_now = match due {
            Some(ReadDue::Now) => true,
            Some(ReadDue::At(at)) => at <= now.at,
            None => false,
        };
        if read_now {
            let ticket = hub.lifetime.begin_read();
            drop(hub);
            let found = holding(base);
            hub = shared.lock();
            let routes = hub.relays.routes();
            if hub
                .lifetime
                .finish_read(ticket, found, routes, Moment::now())
            {
                hub.announce();
            }
            continue;
        }
        let read_at = match due {
            Some(ReadDue::At(at)) => at,
            _ => now.at + IDLE_WAKE,
        };
        hub.expire_capacity(Instant::now());
        let wake_at = [hub.machines.next_wake(), hub.capacities.next_wake()]
            .into_iter()
            .flatten()
            .fold(read_at, Instant::min);
        hub = shared.wait_until(hub, wake_at);
    }
}

/// Answers every waiting `connect` `stopping`, lets catalog reads in flight finish, sends `bye`
/// `stopping` on every connection and link and gives the writers their bound, then ends every
/// carrier and waits for their reaping.
fn close(shared: &Shared) {
    let began = Instant::now();
    let mut hub = shared.lock();
    hub.every_machine(|machine, _| machine.closing());
    hub.end_capacity_closing();
    for (number, _) in std::mem::take(&mut hub.starting) {
        hub.carriers.remove(&number);
    }
    // Session channels end now; routes and catalog reads may finish within the allowance.
    loop {
        let now = Instant::now();
        hub.close_relays(began, now);
        if relay::closing_done(hub.relays.routes(), hub.reloads, began, now) {
            break;
        }
        hub = shared.wait_until(hub, (began + relay::ALLOWANCE).min(now + CLOSING_LOOK));
    }
    for peer in hub.peers.values() {
        let mut wire = peer.line.lock();
        if wire.open {
            let _farewell = wire.connection.bye(ByeReason::Stopping);
            drop(wire);
            peer.line.wake();
        }
    }
    for handle in hub.carriers.values() {
        handle.farewell();
    }
    let farewell = Instant::now() + FAREWELL;
    while hub.peers.values().any(|peer| !peer.writer_done) && Instant::now() < farewell {
        hub = shared.wait_until(hub, farewell);
    }
    for handle in hub.carriers.values_mut() {
        handle.end();
    }
    // A carrier still running when the process exits ends with it through its Job.
    let reaped = Instant::now() + CARRIERS_END;
    while !hub.carriers.is_empty() && Instant::now() < reaped {
        hub = shared.wait_until(hub, reaped);
    }
    let remaining = hub.drafts.pending_ids();
    let persister = hub.drafts.persister();
    drop(hub);
    DraftLedger::forget_bounded(shared, &remaining, CLOSE_FORGET_BOUND);
    persister.flush();
}
