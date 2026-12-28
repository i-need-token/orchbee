//! One carrier: the child that carries a Machine's `machine-link` connection on its standard input
//! and output, started inside a Job only the hub holds on Windows, and as the leader of its own
//! process group elsewhere. Its owner thread starts it, waits for its root process, settles the Job
//! or group and reaps it, and reports the end after its reader, writer and
//! standard-error threads have ended. The reader hands each link event to the Machine, and each
//! channel frame to the relay, under the hub state's lock and pauses while 256 frames other than
//! `data` wait to be written; the writer writes the offer at once and then the link's frames. A
//! copy carrier first places a Client of the release it installs on the remote, later sends that
//! release on the link's `install` channel, and then starts the release on the same login: after
//! the copied helper's `bye` its copy line runs the installed release's helper, which the writer
//! offers a new link. A copy carrier whose remote has no release here may first download one;
//! ending the carrier gives that download up. An online link may also be sent a release on its
//! `install` channel, a followed version staged there while the link serves its other channels.
//! `docs/machines.md#the-carrier-child` owns the rules.

use super::super::{
    askpass::{Pairing, TICKET_BYTES, VARIABLE},
    shared_carrier::{frames, source_commit, with_pages},
};
use super::{
    environment::{Environment, StandIn},
    machine::{End, Failure, Program, Route, refusal},
    sources::{Downloads, Releases, Source},
    state::Shared,
};
use orchbee_connection_handshake::{
    AcceptorMessage, Build, CAPACITY, ConnectionKind, InitiatorMessage, NODE, Offer,
    ProductVersion, ReadError, TCP, encode_initiator_frame, read_acceptor_message,
};
use orchbee_local_runtime::SessionName as LocalSession;
use orchbee_machine_protocol::{
    ByeReason, Connection, Count, Delivery, Frame, FrameDecoder, Gates, MachineId, Message,
    ResetReason, Token,
    hub::OfflineCause,
    link::{self, Channel, InstallOpen, Link},
};
use orchbee_workbench_client::application::machine_ssh::{self, RemoteInstall};
use std::{
    ffi::OsString,
    io::{self, PipeReader, PipeWriter, Read, Write},
    path::PathBuf,
    process::Command,
    sync::{
        Arc, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::Duration,
};

mod copy;
mod install;
#[cfg(unix)]
#[path = "carrier/unix.rs"]
mod platform;
#[cfg(windows)]
#[path = "carrier/windows.rs"]
mod platform;
mod stage;

/// The one argument a stand-in runs with.
const LINK_ENTRY: &str = "--machine-link";
/// The most standard-error bytes kept to classify an end.
const STDERR_TAIL: usize = 4 * 1024;
/// One read of the link.
const READ_BUFFER_BYTES: usize = 64 * 1024;
/// The reader stops reading while this many frames other than `data` wait to be written.
const BACKLOG: usize = 256;
/// The most bytes of whole frames one write carries.
const WRITE_BATCH_BYTES: usize = 64 * 1024;
/// How long one wait for the root process lasts before the owner waits again.
const ROOT_WAIT: Duration = Duration::from_secs(3600);
/// The `DISPLAY` an `ssh` older than 8.4 needs before it runs an askpass program. Such an `ssh`
/// still carries typed answers; it is never given a remembered one, see [`Launch::recalls`].
const DISPLAY: &str = "orchbee:0";

/// One link's state under its own lock, and the signal that wakes its writer.
pub(super) type LinkLine = super::super::shared_carrier::Shared<LinkWire>;

pub(super) struct LinkWire {
    pub(super) connection: Connection<Link>,
    /// False once the carrier is ending; its writer stops and closes the child's input.
    pub(super) open: bool,
    /// The `install` channel once opened.
    install: Option<u32>,
    /// `ping` payloads given out, so each differs.
    pings: u64,
    /// What follows this link on the carrier's login.
    follow: Follow,
}

impl LinkWire {
    /// Starts the link that follows a copy carrier's once the copied helper answered the hub's
    /// `bye` with its own `done`, its last frame, after which it reads nothing: a new connection,
    /// which the writer opens with the offer to the installed release's helper. False when no
    /// link follows.
    fn follow_installed(&mut self) -> bool {
        if !self.open || self.follow != Follow::Installed {
            return false;
        }
        self.connection = Connection::<Link>::initiator();
        self.install = None;
        self.follow = Follow::Offer;
        true
    }
}

/// What follows a link on its carrier's login.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Follow {
    /// Nothing: once `bye` is written the child's input closes.
    Nothing,
    /// The install settled and the hub said `bye`: the copy line starts the installed release's
    /// helper once the copied one exits.
    Installed,
    /// That helper follows: the writer sends it the offer.
    Offer,
}

/// A carrier as the hub state knows it, from its start until its owner reports its end.
pub(super) struct Handle {
    /// The local Session whose catalog holds the Machine.
    pub(super) session: LocalSession,
    pub(super) machine: MachineId,
    /// What it runs on the remote.
    program: Program,
    /// The releases of the version a copy installs, or that a staging on its link sends.
    releases: Option<Arc<Releases>>,
    /// The ticket its askpass helpers bring; all zeros, with which the carrier does not start, when
    /// no random bytes could be drawn.
    pub(super) ticket: [u8; TICKET_BYTES],
    /// The helper serves `node` channels: its answer listed `node`.
    pub(super) node: bool,
    /// The helper serves `tcp`, `listen` and `inbound` channels: its answer listed `tcp`.
    pub(super) tcp: bool,
    /// The release a copy carrier sends, once its copy line named the remote system, until the
    /// remote installed it, or the release a staging sends on the link.
    source: Option<Arc<Source>>,
    /// Set once the carrier ends, which gives up a download its copy line waits for.
    ended: Arc<AtomicBool>,
    /// Set once the staging under way is given up or the carrier ends, which gives up its download
    /// and keeps its release from being sent.
    staging: Option<Arc<AtomicBool>>,
    line: Arc<LinkLine>,
    /// The root process, held to end it; set once the child exists and cleared before it is
    /// reaped, after which its ID may be given away.
    root: Option<platform::Root>,
    ending: bool,
}

impl Handle {
    pub(super) fn new(
        session: LocalSession,
        machine: MachineId,
        program: Program,
        releases: Option<Arc<Releases>>,
    ) -> Self {
        let mut ticket = [0; TICKET_BYTES];
        if getrandom::fill(&mut ticket).is_err() {
            ticket = [0; TICKET_BYTES];
        }
        Self {
            session,
            machine,
            program,
            releases,
            ticket,
            node: false,
            tcp: false,
            source: None,
            ended: Arc::new(AtomicBool::new(false)),
            staging: None,
            line: Arc::new(LinkLine::new(LinkWire {
                connection: Connection::<Link>::initiator(),
                open: true,
                install: None,
                pings: 0,
                follow: Follow::Nothing,
            })),
            root: None,
            ending: false,
        }
    }

    /// Ends the carrier: its writer stops and its root process is terminated, after which the
    /// owner ends the rest of the Job or group. A carrier still starting is ended once its child
    /// exists.
    pub(super) fn end(&mut self) {
        self.ending = true;
        self.ended.store(true, Ordering::Release);
        self.give_up_staging();
        self.line.lock().open = false;
        self.line.wake();
        if let Some(root) = &self.root {
            platform::end(root);
        }
    }

    /// Stops the writer, which closes the child's input, and leaves the root process to exit by
    /// itself; its owner then reports the end with the root's own exit status.
    pub(super) fn finish(&self) {
        self.ended.store(true, Ordering::Release);
        self.give_up_staging();
        self.line.lock().open = false;
        self.line.wake();
    }

    /// The link's state and its writer's signal.
    pub(super) const fn line(&self) -> &Arc<LinkLine> {
        &self.line
    }

    /// Opens `install` on the carrier's link for the release it holds, which a copy line placed
    /// the Client of or a staging picked, and starts the thread that sends the release's records;
    /// false when the link is ending or the carrier holds no release.
    pub(super) fn install(&self, shared: &Arc<Shared>, carrier: u64) -> bool {
        let Some(source) = self.source.clone() else {
            return false;
        };
        let (Ok(platform), Ok(files), Ok(bytes)) = (
            Token::new(source.platform()),
            Count::new(source.files().len() as u64),
            Count::new(source.listed_bytes()),
        ) else {
            return false;
        };
        let open = InstallOpen {
            version: source.version().clone(),
            platform,
            files,
            bytes,
        };
        let mut wire = self.line.lock();
        if !wire.open {
            return false;
        }
        let Ok(channel) = wire.connection.open(Channel::Install(open)) else {
            return false;
        };
        wire.install = Some(channel);
        drop(wire);
        self.line.wake();
        // A copy already counted the Client it placed; a staging sends the listed files alone.
        let placed = match self.program {
            Program::Copy { .. } => source.client().1,
            Program::Launch => 0,
        };
        // A staging's sender stops reporting once the staging is given up; a copy's, once the
        // carrier ends.
        let given_up = self.staging.clone().unwrap_or_else(|| self.ended.clone());
        let (shared, line) = (shared.clone(), self.line.clone());
        thread::Builder::new()
            .name("orchbee-hub-install".into())
            .spawn(move || {
                install::send(
                    &shared,
                    &line,
                    (carrier, channel),
                    &source,
                    placed,
                    &given_up,
                );
            })
            .is_ok()
    }

    /// Starts staging the release of `releases` for a remote of `platform` and `architecture` on
    /// this carrier's online link, downloading it first where none is held here; false when its
    /// thread could not start.
    pub(super) fn stage(
        &mut self,
        shared: &Arc<Shared>,
        carrier: u64,
        releases: Arc<Releases>,
        downloads: Option<Arc<Downloads>>,
        remote: (Token, Token),
    ) -> bool {
        self.give_up_staging();
        let given_up = Arc::new(AtomicBool::new(false));
        self.staging = Some(given_up.clone());
        stage::start(shared, carrier, releases, downloads, remote, &given_up)
    }

    /// Gives up the staging under way, if any: its download stops and its release is not sent.
    fn give_up_staging(&self) {
        if let Some(given_up) = &self.staging {
            given_up.store(true, Ordering::Release);
        }
    }

    /// Ends a staging: it is given up, its `install` channel, when still open, is reset and its
    /// release dropped, and a downloaded one leaves this computer's disk.
    pub(super) fn unstage(&mut self) {
        self.give_up_staging();
        self.staging = None;
        self.source = None;
        let mut wire = self.line.lock();
        if let Some(channel) = wire.install.take() {
            let _reset = wire.connection.reset(channel, ResetReason::Cancelled);
        }
        drop(wire);
        self.line.wake();
    }

    /// Sends `ping`; a link already waiting for a `pong` sends none.
    pub(super) fn ping(&self) {
        let mut wire = self.line.lock();
        wire.pings += 1;
        let payload = wire.pings.to_be_bytes();
        let _sent = wire.connection.ping(payload);
        drop(wire);
        self.line.wake();
    }

    /// Ends a copy carrier's link with `bye` `done` once its install settled, so that the copy line
    /// starts the installed release's helper on the same login and the link starts again with it.
    /// The release is no longer needed, and a downloaded one leaves this computer's disk.
    pub(super) fn start_installed(&mut self) {
        self.source = None;
        let mut wire = self.line.lock();
        if wire.open && wire.connection.bye(ByeReason::Done).is_ok() {
            wire.follow = Follow::Installed;
        }
        drop(wire);
        self.line.wake();
    }

    /// Queues `bye` `stopping` as the link's last frame.
    pub(super) fn farewell(&self) {
        let _queued = self.line.lock().connection.bye(ByeReason::Stopping);
        self.line.wake();
    }
}

/// How every carrier starts: the program, the child environment, the askpass settings, the working
/// folder, the offer, and the releases a copy sends or downloads.
pub(super) struct Launch {
    stand_in: StandIn,
    environment: Vec<(String, String)>,
    /// This program, which `ssh` runs as its askpass helper.
    askpass: PathBuf,
    /// The hub's askpass endpoint.
    endpoint: String,
    folder: Option<PathBuf>,
    offer: Vec<u8>,
    /// Whether the program is known to be OpenSSH 8.5 or later, once read.
    recalls: OnceLock<bool>,
    /// How a copy line has the remote install the release itself first.
    remote: Option<RemoteInstall>,
    /// Where a copy downloads the release for a remote's system the hub holds none for.
    downloads: Option<Arc<Downloads>>,
}

impl Launch {
    /// `None` when this program's own path is unknown, since no carrier may start without the
    /// askpass helper.
    pub(super) fn new(
        environment: &Environment,
        endpoint: String,
        downloads: Option<Arc<Downloads>>,
    ) -> Option<Self> {
        let mut offer = Offer::local(
            ConnectionKind::MachineLink,
            ProductVersion::new(env!("CARGO_PKG_VERSION"))
                .expect("the package version is printable ASCII"),
            Build {
                commit: source_commit(),
                cohort: None,
            },
            orchbee_local_runtime::environment_name(),
        );
        offer.capabilities = with_pages(offer.capabilities);
        Some(Self {
            stand_in: environment.stand_in(),
            environment: environment.child(),
            askpass: std::env::current_exe().ok()?,
            endpoint,
            folder: platform::folder(),
            offer: encode_initiator_frame(&InitiatorMessage::Offer(offer))
                .expect("this build's offer fits one frame"),
            recalls: OnceLock::new(),
            remote: environment.remote_install(),
            downloads,
        })
    }

    /// Whether a remembered answer may be recalled: the program carriers run, `ssh` or its
    /// stand-in, is known to be OpenSSH 8.5 or later. Before 8.5 a keyboard-interactive prompt
    /// arrives without its `(user@host)` prefix, so a remote could word it as `ssh`'s own password
    /// or passphrase sentence. The program is run once with `-V` alone, in the child environment;
    /// it contacts nothing, and a version it does not print reads as too old.
    pub(super) fn recalls(&self) -> bool {
        *self.recalls.get_or_init(|| {
            let program = match &self.stand_in {
                StandIn::Program(program) => program.clone(),
                StandIn::Unusable => return false,
                StandIn::None => match machine_ssh::executable() {
                    Ok(ssh) => ssh,
                    Err(_) => return false,
                },
            };
            let mut command = Command::new(program);
            command.env_clear();
            command.envs(self.environment.iter().map(|(name, value)| (name, value)));
            if let Some(folder) = &self.folder {
                command.current_dir(folder);
            }
            machine_ssh::version(command).is_some_and(machine_ssh::Version::remembers)
        })
    }

    /// The command toward `route` that runs `program` there and whose askpass helpers bring
    /// `ticket`, or the end it reads as when it cannot be built. With a stand-in this computer is
    /// the remote: the stand-in serves a launch, and this computer's own shell runs a copy line.
    fn command(
        &self,
        route: &Route,
        ticket: [u8; TICKET_BYTES],
        program: &Program,
    ) -> Result<Command, End> {
        // The launch line runs this build's own version's helper where the remote holds it.
        let remote = match program {
            Program::Launch => Some(machine_ssh::link_program(env!("CARGO_PKG_VERSION"))),
            Program::Copy { version, itself } => machine_ssh::copy_program(
                version.as_str(),
                self.remote.as_ref().filter(|_| *itself),
            ),
        };
        let mut command = match (&self.stand_in, program) {
            (StandIn::Program(program), Program::Launch) => {
                let mut command = Command::new(program);
                command.arg(LINK_ENTRY);
                command
            }
            // The stand-in runs this computer's own shell with the copy line, as `ssh` runs the
            // copy line on the remote, so a stand-in may set the remote's environment first.
            (StandIn::Program(program), Program::Copy { version, itself }) => {
                let system = self.view("SystemRoot").map(PathBuf::from);
                let copy = machine_ssh::local_copy(
                    system.as_deref(),
                    version.as_str(),
                    self.remote.as_ref().filter(|_| *itself),
                )
                .ok_or(End::NotStarted { missing: true })?;
                let mut command = Command::new(program);
                command.arg(copy.get_program()).args(copy.get_args());
                command
            }
            (StandIn::Unusable, _) => return Err(End::NotStarted { missing: true }),
            (StandIn::None, _) => {
                let remote = remote.ok_or(End::NotStarted { missing: false })?;
                let ssh = machine_ssh::executable().map_err(|error| End::NotStarted {
                    missing: error.kind() == io::ErrorKind::NotFound,
                })?;
                machine_ssh::carrier_command(&ssh, &route.options, &route.target, &remote)
            }
        };
        // The program's own settings, such as `ssh`'s askpass ones, win over the view.
        let own: Vec<(OsString, Option<OsString>)> = command
            .get_envs()
            .map(|(name, value)| (name.to_owned(), value.map(ToOwned::to_owned)))
            .collect();
        command.env_clear();
        command.envs(self.environment.iter().map(|(name, value)| (name, value)));
        for (name, value) in own {
            match value {
                Some(value) => command.env(name, value),
                None => command.env_remove(name),
            };
        }
        // The askpass helper is the only way a question reaches anyone; it wins over every view.
        let pairing = Pairing {
            endpoint: self.endpoint.clone(),
            ticket,
        };
        command
            .env("SSH_ASKPASS", &self.askpass)
            .env("SSH_ASKPASS_REQUIRE", "force")
            .env("DISPLAY", DISPLAY)
            .env(VARIABLE, pairing.encode());
        if let Some(folder) = &self.folder {
            command.current_dir(folder);
        }
        Ok(command)
    }

    /// A variable of the child environment, its name compared without letter case, as Windows
    /// compares it.
    fn view(&self, name: &str) -> Option<&str> {
        self.environment
            .iter()
            .find(|(candidate, _)| candidate.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.as_str())
    }
}

/// Starts the owner of the carrier `carrier`, whose handle the hub state already holds.
pub(super) fn start(shared: &Arc<Shared>, launch: &Arc<Launch>, carrier: u64, route: Route) {
    let (owner_shared, launch) = (shared.clone(), launch.clone());
    let started = thread::Builder::new()
        .name("orchbee-hub-carrier".into())
        .spawn(move || {
            let end = carry(&owner_shared, &launch, carrier, &route);
            finish(&owner_shared, carrier, &end);
        });
    if started.is_err() {
        finish(shared, carrier, &End::NotStarted { missing: false });
    }
}

/// Runs the carrier until it ends and returns how it ended.
fn carry(shared: &Arc<Shared>, launch: &Launch, carrier: u64, route: &Route) -> End {
    let Some((line, ended, ticket, program, releases)) =
        shared.lock().carriers.get(&carrier).map(|handle| {
            (
                handle.line.clone(),
                handle.ended.clone(),
                handle.ticket,
                handle.program.clone(),
                handle.releases.clone(),
            )
        })
    else {
        return End::NotStarted { missing: false };
    };
    // Without a ticket the hub could not tell this carrier's helpers apart, nor end the carrier
    // of one that cannot ask, so it does not start.
    if ticket == [0; TICKET_BYTES] {
        return End::NotStarted { missing: false };
    }
    let command = match launch.command(route, ticket, &program) {
        Ok(command) => command,
        Err(end) => return end,
    };
    let Ok(((child_input, input), (output, child_output), (errors, child_errors))) =
        io::pipe().and_then(|a| Ok((a, io::pipe()?, io::pipe()?)))
    else {
        return End::NotStarted { missing: false };
    };
    let stand_in = matches!(launch.stand_in, StandIn::Program(_));
    let mut child =
        match platform::spawn(command, (child_input, child_output, child_errors), stand_in) {
            Ok(child) => child,
            Err(failure) => {
                return End::NotStarted {
                    missing: !failure.created && failure.error.kind() == io::ErrorKind::NotFound,
                };
            }
        };
    let Some(root) = platform::root(&child) else {
        let code = child.settle().ok().and_then(|status| status.code());
        return End::Exited {
            code,
            stderr: Vec::new(),
        };
    };
    register(shared, carrier, root);
    let threads = start_threads(
        shared,
        launch,
        carrier,
        (&program, releases),
        (&line, &ended),
        (input, output, errors),
    );
    if threads.as_ref().is_none_or(|threads| threads.ending)
        && let Some(handle) = shared.lock().carriers.get_mut(&carrier)
    {
        handle.end();
    }
    while matches!(child.wait_root_exit(ROOT_WAIT), Ok(false)) {}
    // Settling reaps the root, after which its ID may be given away; the hub no longer ends it.
    if let Some(handle) = shared.lock().carriers.get_mut(&carrier) {
        handle.root = None;
    }
    let code = child.settle().ok().and_then(|status| status.code());
    line.lock().open = false;
    line.wake();
    let stderr = threads.map_or_else(Vec::new, Threads::join);
    End::Exited { code, stderr }
}

/// Gives the hub the root process to end, or ends it at once when the carrier is already ending.
fn register(shared: &Shared, carrier: u64, root: platform::Root) {
    let mut hub = shared.lock();
    match hub.carriers.get_mut(&carrier) {
        Some(handle) if !handle.ending => handle.root = Some(root),
        _ => platform::end(&root),
    }
}

/// A carrier's threads: its standard error's tail, and the link's writer and reader once the link
/// runs.
struct Threads {
    link: Option<(thread::JoinHandle<()>, thread::JoinHandle<()>)>,
    tail: thread::JoinHandle<Vec<u8>>,
    /// A link thread could not start, so the carrier ends.
    ending: bool,
}

impl Threads {
    /// Waits for every thread and returns the standard error's last bytes. A panic aborts the hub,
    /// so a join ends only after the thread returned.
    fn join(self) -> Vec<u8> {
        if let Some((writer, reader)) = self.link {
            let _written = writer.join();
            let _read = reader.join();
        }
        self.tail.join().unwrap_or_default()
    }
}

/// Starts the carrier's threads, the standard error's tail first, so a child that writes much there
/// never blocks while a copy carrier places the Client in this thread before its link starts.
/// `None` when the tail could not start.
fn start_threads(
    shared: &Arc<Shared>,
    launch: &Launch,
    carrier: u64,
    (program, releases): (&Program, Option<Arc<Releases>>),
    (line, ended): (&Arc<LinkLine>, &Arc<AtomicBool>),
    (input, output, errors): (PipeWriter, PipeReader, PipeReader),
) -> Option<Threads> {
    let tail = thread::Builder::new()
        .name("orchbee-hub-link-stderr".into())
        .spawn(move || tail(errors))
        .ok()?;
    let placed = match program {
        Program::Launch => Some((input, output)),
        Program::Copy { version, itself } => copy::place(
            shared,
            launch,
            carrier,
            (version, *itself, releases.as_deref()),
            (line, ended),
            input,
            output,
        ),
    };
    // A copy that ended first, or failed here, leaves the child to exit or the Machine to end it.
    let Some((input, output)) = placed else {
        return Some(Threads {
            link: None,
            tail,
            ending: false,
        });
    };
    let link = start_link(shared, carrier, line, launch.offer.clone(), input, output);
    Some(Threads {
        ending: link.is_none(),
        link,
        tail,
    })
}

/// Starts the link's writer and reader.
fn start_link(
    shared: &Arc<Shared>,
    carrier: u64,
    line: &Arc<LinkLine>,
    offer: Vec<u8>,
    input: PipeWriter,
    output: PipeReader,
) -> Option<(thread::JoinHandle<()>, thread::JoinHandle<()>)> {
    let writer = {
        let line = line.clone();
        thread::Builder::new()
            .name("orchbee-hub-link-writer".into())
            .spawn(move || write(&line, input, &offer))
            .ok()?
    };
    let reader = {
        let (shared, line) = (shared.clone(), line.clone());
        thread::Builder::new()
            .name("orchbee-hub-link-reader".into())
            .spawn(move || read(&shared, carrier, &line, output))
            .ok()?
    };
    Some((writer, reader))
}

/// Reports the end of the carrier `carrier` and forgets its handle.
fn finish(shared: &Shared, carrier: u64, end: &End) {
    let mut hub = shared.lock();
    hub.carrier_ended(carrier);
    if let Some(handle) = hub.carriers.remove(&carrier) {
        hub.machine(&handle.session, &handle.machine, |machine, cx| {
            machine.ended(carrier, end, cx)
        });
    }
    drop(hub);
    shared.wake();
}

/// The writer: the offer at once, then the link's frames until the carrier ends, and the offer
/// again to a helper that [follows](Follow) on the same login.
fn write(line: &LinkLine, mut input: PipeWriter, offer: &[u8]) {
    if input.write_all(offer).is_err() {
        return;
    }
    loop {
        let bytes = {
            let mut wire = line.lock();
            loop {
                let mut bytes = Vec::new();
                if wire.open && wire.follow == Follow::Offer {
                    wire.follow = Follow::Nothing;
                    bytes.extend_from_slice(offer);
                }
                while wire.open && bytes.len() < WRITE_BATCH_BYTES {
                    match wire.connection.poll_transmit() {
                        Some(frame) => bytes.extend_from_slice(&frame.encode()),
                        None => break,
                    }
                }
                if !bytes.is_empty() {
                    break Some(bytes);
                }
                // After `bye` the input closes, unless another helper follows on this login.
                if !wire.open || (wire.connection.is_finished() && wire.follow == Follow::Nothing) {
                    break None;
                }
                wire = line.wait(wire);
            }
        };
        // A reader paused at the backlog may read again.
        line.wake();
        let Some(bytes) = bytes else {
            return;
        };
        if input.write_all(&bytes).is_err() {
            // Nothing will drain the queue, so a reader paused at the backlog stops too.
            line.lock().open = false;
            line.wake();
            return;
        }
    }
}

/// The reader: the helper's `OBHS` answer, then the link's frames until its output ends, and so
/// again for a helper that follows on the same login. It pauses while the replies the helper
/// provoked wait to be written, so a helper that stops reading cannot grow the link's queue.
fn read(shared: &Shared, carrier: u64, line: &LinkLine, mut output: PipeReader) {
    while admitted(shared, carrier, line, &mut output) {
        if !link(shared, carrier, line, &mut output) {
            shared
                .lock()
                .machine_of(carrier, |machine, cx| machine.broken(carrier, cx));
            shared.wake();
            return;
        }
    }
}

/// Reads the helper's `OBHS` answer and tells the Machine; false when no link runs, which the
/// Machine has heard.
fn admitted(shared: &Shared, carrier: u64, line: &LinkLine, output: &mut PipeReader) -> bool {
    let answer = read_acceptor_message(output);
    // The records the answer negotiated decode from the link's first frame on.
    if let Ok(AcceptorMessage::Answer(answer)) = &answer {
        line.lock()
            .connection
            .set_gates(Gates::of(&answer.capabilities));
    }
    let answered = {
        let mut hub = shared.lock();
        match answer {
            Ok(AcceptorMessage::Answer(answer)) => {
                hub.capacities
                    .answered(carrier, answer.capabilities.contains(CAPACITY));
                if let Some(handle) = hub.carriers.get_mut(&carrier) {
                    handle.node = answer.capabilities.contains(NODE);
                    handle.tcp = answer.capabilities.contains(TCP);
                }
                let (version, commit) = (answer.product_version, answer.build.commit);
                hub.machine_of(carrier, |machine, _| {
                    machine.answered(carrier, version, commit)
                });
                true
            }
            Ok(AcceptorMessage::Rejection(rejection)) => {
                hub.machine_of(carrier, |machine, cx| {
                    machine.failed(carrier, refusal(rejection.reason), cx)
                });
                false
            }
            Err(ReadError::Closed | ReadError::Io(_)) => {
                hub.machine_of(carrier, |machine, cx| machine.closed(carrier, cx));
                false
            }
            Ok(_) | Err(ReadError::ForeignProtocol | ReadError::Malformed(_)) => {
                hub.machine_of(carrier, |machine, cx| {
                    machine.failed(carrier, Failure::Offline(OfflineCause::RemoteProtocol), cx)
                });
                false
            }
        }
    };
    shared.wake();
    answered
}

/// Reads the link's frames until its output ends, the carrier ends or the helper says `bye`; true
/// when the installed release's helper follows on the same output, which the writer now offers a
/// new link.
fn link(shared: &Shared, carrier: u64, line: &LinkLine, output: &mut PipeReader) -> bool {
    let mut decoder = FrameDecoder::new();
    let mut buffer = vec![0; READ_BUFFER_BYTES];
    let mut farewell = None;
    loop {
        {
            let mut wire = line.lock();
            while wire.open && wire.connection.queued_frames() >= BACKLOG {
                wire = line.wait(wire);
            }
            // The carrier is ending; its owner reports the end.
            if !wire.open {
                break;
            }
        }
        let read = match output.read(&mut buffer) {
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Ok(read) => read,
            Err(_) => 0,
        };
        if read == 0 {
            break;
        }
        let bytes = buffer.get(..read).unwrap_or_default();
        match frames(&mut decoder, bytes, |frame| {
            receive(shared, carrier, line, frame, &mut farewell)
        }) {
            Ok(true) => {}
            Ok(false) => break,
            Err(_) => {
                let _violation = line.lock().connection.frame_failed();
                line.wake();
                return false;
            }
        }
    }
    let follows = farewell == Some(ByeReason::Done) && line.lock().follow_installed();
    line.wake();
    follows
}

/// Takes one frame, keeping the reason of the helper's `bye` in `farewell`; false once the link
/// stops reading.
fn receive(
    shared: &Shared,
    carrier: u64,
    line: &LinkLine,
    frame: &Frame,
    farewell: &mut Option<ByeReason>,
) -> bool {
    let (delivery, install) = {
        let mut wire = line.lock();
        match wire.connection.receive(frame) {
            Ok(receipt) => (receipt.delivery, wire.install),
            Err(_) => {
                drop(wire);
                line.wake();
                return false;
            }
        }
    };
    // The state machine may owe the helper a `pong` or credit, and an install's sender may write
    // again.
    line.wake();
    let Some(delivery) = delivery else {
        return true;
    };
    let mut hub = shared.lock();
    let reading = match delivery {
        Delivery::Message(Message::Event {
            event: link::Event::Facts(facts),
            ..
        }) => {
            hub.machine_of(carrier, |machine, cx| {
                machine.facts(
                    carrier,
                    facts.platform,
                    facts.architecture,
                    facts.install,
                    cx,
                )
            });
            true
        }
        Delivery::Close {
            channel, outcome, ..
        } if Some(channel) == install => {
            hub.machine_of(carrier, |machine, cx| {
                machine.installed(carrier, outcome, cx)
            });
            true
        }
        Delivery::Reset { channel, .. } if Some(channel) == install => {
            hub.machine_of(carrier, |machine, cx| machine.install_reset(carrier, cx));
            true
        }
        // The install's sender reads its own credit from the link's state.
        Delivery::Accept { channel, .. } | Delivery::Writable { channel }
            if Some(channel) == install =>
        {
            true
        }
        Delivery::Pong => {
            hub.machine_of(carrier, |machine, _| machine.pong(carrier));
            true
        }
        Delivery::Message(Message::Bye { reason, .. }) => {
            *farewell = Some(reason);
            false
        }
        Delivery::Message(Message::Reply {
            id,
            reply: link::Reply::Capacity(capacity),
            ..
        }) => {
            hub.capacity_result(carrier, id, Some(capacity));
            true
        }
        Delivery::Message(Message::Unsupported { id, .. }) => {
            hub.capacity_result(carrier, id, None);
            true
        }
        Delivery::Accept { channel, .. } => {
            hub.link_accepted(carrier, channel);
            true
        }
        Delivery::Data { channel, bytes } => {
            hub.link_data(carrier, channel, bytes);
            true
        }
        Delivery::Writable { channel } => {
            hub.link_writable(carrier, channel);
            true
        }
        Delivery::End { channel } => {
            hub.link_end(carrier, channel);
            true
        }
        Delivery::Close {
            channel, outcome, ..
        } => {
            hub.link_closed(carrier, channel, outcome);
            true
        }
        Delivery::Reset {
            channel, reason, ..
        } => {
            hub.link_reset(carrier, channel, reason);
            true
        }
        _ => true,
    };
    drop(hub);
    shared.wake();
    reading
}

/// Keeps the last bytes of the child's standard error until it ends.
fn tail(mut errors: PipeReader) -> Vec<u8> {
    let mut kept = Vec::with_capacity(STDERR_TAIL);
    let mut buffer = [0; 4096];
    loop {
        match errors.read(&mut buffer) {
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Ok(0) | Err(_) => return kept,
            Ok(read) => {
                kept.extend_from_slice(buffer.get(..read).unwrap_or_default());
                let excess = kept.len().saturating_sub(STDERR_TAIL);
                kept.drain(..excess);
            }
        }
    }
}
