//! Store start: a release or test Client outside the release store that finds no Session asks the
//! store's active version to start it, through that version's public `server start`, and then joins
//! through its own activation exactly as before; so does a Client in a store version folder lower
//! than the store's active version. The store's Client starts the Session's programs from its own
//! version folder, so a window's files stay replaceable while its terminals run, and a newer store
//! never loses the start to an older Client. Whatever the store's Client answers, the caller's own
//! activation stays the only verdict: it joins the Session that Client started, reports the refusal
//! it meets, or starts its own Server as before. Each start decision writes one
//! `session-start-source` record with tokens and counts only.
//!
//! A version a fallback holds never starts a Session: its Client, in the store or bundled in a
//! window, hands the start to the store's active version, which is lower, and first moves the
//! store's links and the window store there when an earlier build's fallback left them behind. A
//! store whose latest move went down keeps its version against a window's Client whose version is
//! not above the one it left, so a person's downgrade holds.
//!
//! The window application's bundled Client installs into the store: on macOS and Linux it is the
//! only installer a copy dragged from the macOS disk image, a Linux AppImage or a Debian package's
//! `/opt` folder has, and on Windows it completes what Setup's own install did not. Where no store
//! version is active, or the store's active version is lower than this window's, it first installs
//! its own release directory (`install` when no store version is active so new shells reach the
//! command, or `install --no-path` when upgrading a lower store so an existing store link and
//! `desktop/` advance without repeating the PATH step) and hands a fresh start to the version it
//! installed; when joining a Session that is already running, it starts the same store install in
//! the background without delaying the join. One `store-install` record says how that went. When
//! that install fails because another install of the store runs, the start waits for the store
//! within its share of the deadline, as a restart does. An install that fails or outlasts its share
//! of the deadline otherwise changes nothing about this start: the Client starts or joins with its
//! own cohort as before and tries again at the next start. A Linux AppImage's mount ends when its
//! window quits, so a Session never starts there: such a start goes to the store's active version
//! whatever it is, and without one it is refused as [`StartupFailure::StoreUnavailable`].
//!
//! On Linux a window's Client also notices a Debian package's `/opt/<stem>` whose version is above
//! the store's active one, and runs that package's own `install --no-path` in the background, which
//! stores its runtime and its window, so a package upgrade reaches the store, and the store's
//! single menu entry, at the next start.
use super::{ActivationFailure, StartupFailure};
use crate::client_version::CLIENT_VERSION;
use orchbee_local_ipc::ChildOutputReader;
use orchbee_local_runtime::{
    CohortArtifact, EnvironmentKind, LogLevel, LogValue, ModeCheckedLocalSessionRendezvous,
    RendezvousError, SessionScope, StoreStanding, private_filesystem,
};
#[cfg(unix)]
use orchbee_local_runtime::{DetachedChild, SpawnEnvironment};
#[cfg(unix)]
use std::os::fd::OwnedFd;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
use std::process::{Child, Stdio};
use std::{
    cmp::Ordering,
    fs::File,
    io::{self, Read},
    path::{Path, PathBuf},
    process::{Command, ExitStatus},
    thread,
    time::{Duration, Instant},
};

/// The most standard output kept from the store's Client; its `server start` document is far
/// smaller. Output past the bound is read and dropped, so the Client never blocks on a full pipe.
const OUTPUT_LIMIT: usize = 64 * 1024;
/// Further attempts after a pointer read fails other than by absence, and the wait before each:
/// a replacement holds the pointer for an instant while it renames the new one into place.
const POINTER_RETRIES: u32 = 3;
const POINTER_RETRY_PAUSE: Duration = Duration::from_millis(20);
/// How often the wait for the store's Client checks its exit and the deadline.
const POLL: Duration = Duration::from_millis(10);
/// `CREATE_NO_WINDOW`: the store's Client runs without a console window.
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// `CREATE_NEW_PROCESS_GROUP`: a background install receives no console interrupt meant for this
/// Client.
#[cfg(windows)]
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
/// The part of the start deadline an install of this Client's own release directory leaves for
/// the store Client's start and this Client's join; the install may use the rest.
const INSTALL_RESERVE: Duration = Duration::from_secs(8);
/// How long a restart waits for an install another start of this bundle already runs to make this
/// Client's version active, and how often it reads the pointer meanwhile.
const INSTALL_WAIT: Duration = Duration::from_secs(60);
const INSTALL_WAIT_PAUSE: Duration = Duration::from_millis(250);
/// The `error` codes an `orchbee.install` document names (`apps/orchbee/src/cli/schemas/
/// orchbee.install.json`), as the tokens its record carries; any other code, or another document,
/// records `other`.
const INSTALL_ERRORS: [&str; 24] = [
    "development-build",
    "not-release-directory",
    "not-staged",
    "signing-keys-unavailable",
    "signature-untrusted",
    "signature-invalid",
    "manifest-invalid",
    "download",
    "checksum",
    "storage",
    "install-location",
    "busy",
    "cohort-invalid",
    "version-conflict",
    "downgrade-refused",
    "version-held",
    "other-architecture",
    "smoke-failed",
    "activation",
    "activation-unknown",
    "cancelled",
    "timeout",
    "physical-unknown",
    "internal",
];

/// Why a Session start stays with this Client's own cohort; each token names the reason in the log.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum OwnStart {
    /// This Client runs from a store version folder, so it is the store's Client: one of the
    /// store's active version, or of a later one, never hands a start on, and a Client it starts
    /// cannot start another.
    StoreClient,
    /// A development build always starts its staged cohort.
    Development,
    NoStoreRoot,
    /// No pointer, or bytes that are no pointer record: no active version.
    NoPointer,
    PointerUnreadable,
    /// The active version is lower than this Client, which never starts a Server older than itself.
    StoreLower,
    ClientMissing,
}

impl OwnStart {
    const fn token(self) -> &'static str {
        match self {
            Self::StoreClient => "store-client",
            Self::Development => "development",
            Self::NoStoreRoot => "no-store-root",
            Self::NoPointer => "no-pointer",
            Self::PointerUnreadable => "pointer-unreadable",
            Self::StoreLower => "store-lower",
            Self::ClientMissing => "client-missing",
        }
    }

    /// The ordinary starts of an environment without a store are not warnings.
    const fn level(self) -> LogLevel {
        match self {
            Self::StoreClient | Self::Development | Self::NoStoreRoot | Self::NoPointer => {
                LogLevel::Info
            }
            Self::PointerUnreadable | Self::StoreLower | Self::ClientMissing => LogLevel::Warning,
        }
    }
}

/// Which cohort starts the Session: the store Client at this absolute path, the version this Client
/// installs first, or this Client's own.
#[derive(Debug, Eq, PartialEq)]
pub(super) enum Decision {
    Store(PathBuf),
    /// No store version is active (`no_path: false`) or the active store version is lower than this
    /// Client (`no_path: true`), and this Client may install its own release directory first.
    Install {
        no_path: bool,
    },
    Own(OwnStart),
}

/// What a start knows about this Client besides its environment: its own folder, which may be a
/// store version folder, its version, whether it installs its own release directory into the store
/// first, as a window application's bundled Client does, and whether its folder disappears while a
/// Session lives, as a Linux AppImage's mount does.
#[derive(Clone, Copy)]
pub(super) struct Own<'a> {
    pub(super) directory: &'a Path,
    pub(super) version: &'a str,
    pub(super) installs: bool,
    pub(super) disappears: bool,
}

/// The store start rule over the facts it reads, in order: the build's environment; this Client's
/// own folder; the store root; the store's pointer as [`StoreStanding`] reads it; this Client's
/// version; and whether the store's Client is present in the active version's folder. A fact is
/// read only when every earlier one allows the store, so a development build reads nothing. A
/// version the pointer holds hands the start to the active version. Otherwise a store Client hands
/// the start on only to an active version higher than its own, and keeps it whatever it could
/// read; a Client outside the store installs its own release directory first when `installs` says
/// so and the store has no active version, or one lower than its own that no downgrade keeps. A
/// store whose latest move went down from a version at or above this Client's keeps its version,
/// and so does a store lower than a Client whose folder disappears: such a start goes to the active
/// version.
pub(super) fn decide(
    kind: EnvironmentKind,
    own: Own<'_>,
    store_root: impl FnOnce() -> io::Result<PathBuf>,
    standing: impl FnOnce(&Path) -> io::Result<Option<StoreStanding>>,
    client_present: impl FnOnce(&Path) -> bool,
) -> Decision {
    if kind == EnvironmentKind::Development {
        return Decision::Own(OwnStart::Development);
    }
    let store_client = orchbee_local_runtime::is_release_version_directory(own.directory);
    let Ok(root) = store_root() else {
        return Decision::Own(if store_client {
            OwnStart::StoreClient
        } else {
            OwnStart::NoStoreRoot
        });
    };
    let standing = match standing(&root) {
        Ok(Some(standing)) => standing,
        _ if store_client => return Decision::Own(OwnStart::StoreClient),
        Ok(None) if own.installs => return Decision::Install { no_path: false },
        Ok(None) => return Decision::Own(OwnStart::NoPointer),
        Err(_) => return Decision::Own(OwnStart::PointerUnreadable),
    };
    let compare = orchbee_local_runtime::compare_product_versions;
    let order = compare(&standing.active.version, own.version);
    let held = standing.held.iter().any(|held| held == own.version);
    let kept_down = standing
        .left
        .as_deref()
        .is_some_and(|left| compare(own.version, left) != Ordering::Greater);
    if !held {
        if store_client && order != Ordering::Greater && !(order == Ordering::Less && kept_down) {
            return Decision::Own(OwnStart::StoreClient);
        }
        if order == Ordering::Less && !kept_down {
            if own.installs {
                return Decision::Install { no_path: true };
            }
            if !own.disappears {
                return Decision::Own(OwnStart::StoreLower);
            }
        }
    }
    // The Client's file name carries this build's environment stem, so a build only ever names a
    // Client of its own environment, in the store its own stem's root holds.
    let client = standing
        .active
        .directory
        .join(CohortArtifact::Client.file_name());
    if !client_present(&client) {
        return Decision::Own(OwnStart::ClientMissing);
    }
    Decision::Store(client)
}

/// Before this Client's own activation: when the selected Session's Client endpoint is absent and
/// the rule chooses the store, runs the store's Client and waits for it until `deadline`. When the
/// Session is already running and a window's Client is newer than the store (or the store has no
/// active version), starts a non-blocking background store install so the store and `desktop/`
/// catch up without delaying the join. Answers whether the store's Client reports it started the
/// Session. At the deadline the answer is `TimedOut` and the store's Client keeps running.
///
/// # Errors
/// `StoreUnavailable` when this Client's folder disappears while a Session lives and the store has
/// no version to start instead; `TimedOut` at the deadline.
pub(super) fn start_if_absent(
    base: &Path,
    scope: &str,
    explicit: Option<&str>,
    own_client: &Path,
    deadline: Instant,
) -> Result<bool, ActivationFailure> {
    let own_directory = own_client.parent().unwrap_or(own_client);
    let window = orchbee_local_runtime::window_of_cohort(own_directory);
    let own_facts = |installs: bool| Own {
        directory: own_directory,
        version: CLIENT_VERSION,
        installs,
        disappears: orchbee_local_runtime::cohort_disappears(own_directory),
    };
    let decide_now = |installs: bool| decide_here(own_facts(installs));
    let installs = window.is_some();
    follow_if_held();
    #[cfg(target_os = "linux")]
    if let Some(window) = window {
        package::install_if_newer(window);
    }
    if !session_absent(base, scope) {
        if installs && let Decision::Install { no_path } = decide_now(true) {
            spawn_install_own(own_client, no_path);
        }
        return Ok(false);
    }
    let decision = match decide_now(installs) {
        // The rule runs again over the store as the install left it, and never installs twice.
        Decision::Install { no_path } => {
            let until = deadline
                .checked_sub(INSTALL_RESERVE)
                .unwrap_or_else(Instant::now);
            if install_own(own_client, no_path, until) == Installed::Busy {
                wait_for_store(&decide_now, until);
            }
            decide_now(false)
        }
        decided => decided,
    };
    let client = match decision {
        Decision::Store(client) => client,
        // A Session started from a folder that goes away would lose its terminals with it.
        Decision::Own(reason)
            if reason != OwnStart::Development && own_facts(false).disappears =>
        {
            record(LogLevel::Warning, "refused", Some(reason.token()), None);
            return Err(ActivationFailure::bare(StartupFailure::StoreUnavailable));
        }
        Decision::Own(reason) => return Ok(own(reason)),
        Decision::Install { .. } => return Ok(own(OwnStart::NoPointer)),
    };
    match run(&client, explicit, deadline) {
        Run::Exited(status, output) if status.success() => {
            record(LogLevel::Info, "store", None, None);
            Ok(reports_started(&output))
        }
        Run::Exited(status, _) => {
            let code = status.code().map(|code| u64::from(code.cast_unsigned()));
            record(LogLevel::Warning, "own", Some("store-start-failed"), code);
            Ok(false)
        }
        Run::Failed => {
            record(LogLevel::Warning, "own", Some("store-start-failed"), None);
            Ok(false)
        }
        Run::Deadline => {
            record(LogLevel::Info, "store", None, None);
            Err(ActivationFailure::bare(StartupFailure::TimedOut))
        }
    }
}

/// The store version folder from which `server restart`, run by this Client from outside the
/// store, starts the new Server and Worker: the store's active version folder when that version is
/// this Client's own, so the Session keeps running from the store, as a store start leaves it, and
/// a window's files stay replaceable while its terminals run. A window's Client whose version the
/// store lacks first installs its own release directory, or, when another start of the window
/// already installs it in the background, waits up to [`INSTALL_WAIT`] for it to become active.
/// `None` leaves the restart to this Client's own cohort: a store Client, a development build, a
/// store without this version, or one this rule cannot read.
pub fn restart_cohort_directory(own_client: &Path, deadline: Instant) -> Option<PathBuf> {
    let own_directory = own_client.parent().unwrap_or(own_client);
    let decide_now = |installs: bool| {
        decide_here(Own {
            directory: own_directory,
            version: CLIENT_VERSION,
            installs,
            disappears: orchbee_local_runtime::cohort_disappears(own_directory),
        })
    };
    let installs = orchbee_local_runtime::window_of_cohort(own_directory).is_some();
    let mut decision = decide_now(installs);
    if let Decision::Install { no_path } = decision {
        let until = deadline
            .checked_sub(INSTALL_RESERVE)
            .unwrap_or_else(Instant::now);
        if install_own(own_client, no_path, until) != Installed::Yes {
            wait_for_store(&decide_now, deadline.min(Instant::now() + INSTALL_WAIT));
        }
        decision = decide_now(false);
    }
    let Decision::Store(client) = decision else {
        return None;
    };
    let directory = client.parent()?;
    let version = directory.file_name()?.to_str()?;
    (orchbee_local_runtime::compare_product_versions(version, CLIENT_VERSION) == Ordering::Equal)
        .then(|| directory.to_path_buf())
}

/// Whether the Session has no Client endpoint: its runtime folder is absent, or present without the
/// endpoint. Any other observation leaves the start to the caller's activation, which reports it.
/// The folder's handles close before the store's Client runs.
fn session_absent(base: &Path, scope: &str) -> bool {
    let Ok(scope) = SessionScope::parse(scope) else {
        return false;
    };
    match ModeCheckedLocalSessionRendezvous::validate_mode_checked(base, scope) {
        Ok(session) => matches!(session.client_socket_exists(), Ok(false)),
        Err(RendezvousError::System { source, .. }) => source.kind() == io::ErrorKind::NotFound,
        Err(_) => false,
    }
}

/// [`decide`] for this process: its environment, the store root its environment names, the
/// store's pointer read again after a failure other than absence, and the admission of the store's
/// Client.
fn decide_here(own: Own<'_>) -> Decision {
    decide(
        orchbee_local_runtime::environment_kind(),
        own,
        store_root,
        read_standing,
        |client| admit(client).is_ok(),
    )
}

fn store_root() -> io::Result<PathBuf> {
    orchbee_local_runtime::release_store_root(|name| std::env::var_os(name))
}

/// The store's pointer as a start reads it, read again after a failure other than absence.
fn read_standing(root: &Path) -> io::Result<Option<StoreStanding>> {
    let mut attempt = 0;
    loop {
        match orchbee_local_runtime::store_standing(root) {
            Err(_) if attempt < POINTER_RETRIES => {
                attempt += 1;
                thread::sleep(POINTER_RETRY_PAUSE);
            }
            read => return read,
        }
    }
}

/// Waits until `until` for the store to take the start, polling the rule without installing: an
/// install another start runs may make this Client's version active meanwhile.
fn wait_for_store(decide_now: &impl Fn(bool) -> Decision, until: Instant) {
    while Instant::now() < until && !matches!(decide_now(false), Decision::Store(_)) {
        thread::sleep(INSTALL_WAIT_PAUSE.min(until.saturating_duration_since(Instant::now())));
    }
}

/// When the store holds this Client's own version after a fallback, moves the store's links and the
/// window store to the active version, for a fallback an earlier build committed without moving
/// them. A store this rule cannot read, or a busy one, stays as it is.
fn follow_if_held() {
    if orchbee_local_runtime::environment_kind() == EnvironmentKind::Development {
        return;
    }
    if let Ok(root) = store_root()
        && read_standing(&root)
            .ok()
            .flatten()
            .is_some_and(|standing| standing.held.iter().any(|held| held == CLIENT_VERSION))
    {
        orchbee_local_runtime::follow_fallback(&root);
    }
}

/// Pins every folder down to the Client's version folder, which must be private, and the Client,
/// which must be a private regular file with one link. On Windows no folder on the path can be
/// renamed or replaced by a link while the handles live; on macOS the private rule keeps every
/// other account from doing so. Either way the program started is the admitted file inside
/// `<store root>/versions/<version>/`.
fn admit(client: &Path) -> io::Result<Vec<File>> {
    let directory = client.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let mut pins = private_filesystem::open_tree(directory)?;
    pins.push(private_filesystem::open_file(client, false, false)?);
    Ok(pins)
}

enum Run {
    Exited(ExitStatus, Vec<u8>),
    /// The Client could not be admitted, started or watched.
    Failed,
    Deadline,
}

/// Runs `[--session <name>] server start --format json` with the store's Client, pinned while it
/// starts, as [`wait_for`] runs a command.
fn run(client: &Path, explicit: Option<&str>, deadline: Instant) -> Run {
    let Ok(pins) = admit(client) else {
        return Run::Failed;
    };
    let mut command = Command::new(client);
    if let Some(name) = explicit {
        command.args(["--session", name]);
    }
    command.args(["server", "start", "--format", "json"]);
    wait_for(command, pins, deadline)
}

/// How this Client's own install came out.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Installed {
    Yes,
    /// It failed in a way another install of the store explains, so that install may make this
    /// version active meanwhile: `busy`, `activation` or `activation-unknown`.
    Busy,
    /// It failed otherwise, or its share of the deadline ran out first.
    No,
}

/// Runs this Client's own `install [--no-path] --format json`, as [`wait_for`] runs a command, and
/// waits for it until `until`. Answers whether it exited 0 with an `orchbee.install` document that
/// reports the version activated, and writes one `store-install` record: `installed`; `failed` with
/// the document's `error` token and the exit `status`, or with `start-failed` when it could not be
/// started or watched; or `unfinished` when its share of the deadline ran out first, in which case
/// it keeps running and completes on its own, as a store Client's start does. Its own folder needs
/// no admission: it is the program this process runs.
fn install_own(own_client: &Path, no_path: bool, until: Instant) -> Installed {
    let mut fields = Vec::with_capacity(3);
    let installed = match wait_for(install_command(own_client, no_path), Vec::new(), until) {
        Run::Exited(status, output) => {
            let document = serde_json::from_slice::<serde_json::Value>(&output).ok();
            let activated = status.success()
                && document.as_ref().is_some_and(|document| {
                    document["schema"] == "orchbee.install"
                        && document["result"]["activated"] == true
                });
            if activated {
                Installed::Yes
            } else {
                let error = document
                    .as_ref()
                    .and_then(|document| document["result"]["error"].as_str())
                    .and_then(|code| INSTALL_ERRORS.into_iter().find(|known| *known == code))
                    .unwrap_or("other");
                fields.push(("error", LogValue::Token(error)));
                if let Some(code) = status.code() {
                    fields.push(("status", LogValue::Count(u64::from(code.cast_unsigned()))));
                }
                if matches!(error, "busy" | "activation" | "activation-unknown") {
                    Installed::Busy
                } else {
                    Installed::No
                }
            }
        }
        Run::Failed => {
            fields.push(("error", LogValue::Token("start-failed")));
            Installed::No
        }
        Run::Deadline => {
            fields.insert(0, ("outcome", LogValue::Token("unfinished")));
            orchbee_local_runtime::log_event(LogLevel::Warning, "store-install", &fields);
            return Installed::No;
        }
    };
    let (level, outcome) = if installed == Installed::Yes {
        (LogLevel::Info, "installed")
    } else {
        (LogLevel::Warning, "failed")
    };
    fields.insert(0, ("outcome", LogValue::Token(outcome)));
    orchbee_local_runtime::log_event(level, "store-install", &fields);
    installed
}

/// `<client> install [--no-path] --format json`.
fn install_command(client: &Path, no_path: bool) -> Command {
    let mut command = Command::new(client);
    command.arg("install");
    if no_path {
        command.arg("--no-path");
    }
    command.args(["--format", "json"]);
    command
}

/// Starts this Client's `install [--no-path] --format json` in the background while joining an
/// already-running Session, so the store, its links and `desktop/` advance to this window's version
/// without delaying the join.
fn spawn_install_own(own_client: &Path, no_path: bool) {
    spawn_install(install_command(own_client, no_path));
}

/// Starts `command`, an install, in the background with null standard streams and a working folder
/// no version owns, without the relaunch protocol's variable, and writes one `store-install`
/// record: `started`, or `failed` with `start-failed`. On macOS and Linux it starts as a
/// `DetachedChild`, which inherits no descriptor but those three; on Windows without a console and
/// in a process group of its own. A thread reaps it.
fn spawn_install(mut command: Command) {
    command
        .env_remove(orchbee_local_runtime::RELAUNCH_PROTOCOL_VARIABLE.current)
        .env_remove(orchbee_local_runtime::RELAUNCH_PROTOCOL_VARIABLE.earlier);
    #[cfg(unix)]
    let spawned = {
        command.current_dir("/");
        null_streams().and_then(|streams| {
            DetachedChild::spawn_with_streams(command, SpawnEnvironment::Inherited, streams)
        })
    };
    #[cfg(windows)]
    let spawned = winsafe::GetSystemDirectory()
        .map_err(|_| io::Error::from(io::ErrorKind::NotFound))
        .and_then(|directory| {
            command
                .current_dir(directory)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP)
                .spawn()
        });
    match spawned {
        Ok(mut child) => {
            drop(thread::Builder::new().spawn(move || {
                let _ = child.wait();
            }));
            orchbee_local_runtime::log_event(
                LogLevel::Info,
                "store-install",
                &[("outcome", LogValue::Token("started"))],
            );
        }
        Err(_) => {
            orchbee_local_runtime::log_event(
                LogLevel::Warning,
                "store-install",
                &[
                    ("outcome", LogValue::Token("failed")),
                    ("error", LogValue::Token("start-failed")),
                ],
            );
        }
    }
}

/// The child `wait_for` watches: a `DetachedChild` on macOS and Linux and the standard library's
/// child on Windows.
#[cfg(unix)]
type Watched = DetachedChild;
#[cfg(windows)]
type Watched = Child;

/// Starts `command` with `output` as its standard output, null standard input and error, and no
/// console window. The command is consumed here, so the parent keeps no copy of `output`.
#[cfg(windows)]
fn start_watched(mut command: Command, output: Stdio) -> io::Result<Watched> {
    command
        .stdin(Stdio::null())
        .stdout(output)
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW);
    command.spawn()
}

/// Starts `command` as a `DetachedChild` with `output` as its standard output and null standard
/// input and error, so it inherits no descriptor but those three.
#[cfg(unix)]
fn start_watched(command: Command, output: OwnedFd) -> io::Result<Watched> {
    let streams = [null_device(false)?, output, null_device(true)?];
    DetachedChild::spawn_with_streams(command, SpawnEnvironment::Inherited, streams)
}

/// The null device, opened for reading or for writing as the standard library's `Stdio::null` opens
/// it for each standard stream.
#[cfg(unix)]
fn null_device(write: bool) -> io::Result<OwnedFd> {
    let device = File::options()
        .read(!write)
        .write(write)
        .open("/dev/null")?;
    Ok(OwnedFd::from(device))
}

/// Null standard input, output and error for a child that outlives this Client.
#[cfg(unix)]
fn null_streams() -> io::Result<[OwnedFd; 3]> {
    Ok([null_device(false)?, null_device(true)?, null_device(true)?])
}

/// Runs `command`, which inherits this process's environment, so it selects the same Session and
/// store, except the relaunch protocol's variable in either spelling, which no process a Client
/// starts receives, and waits for it until `deadline`; `pins` hold its program in place until it
/// exists. It gets null standard input and error, a bounded standard output, and a working folder
/// no version owns, since a Session it starts outlives this Client: the system folder on Windows,
/// where it also gets no console window, and `/` on macOS and Linux, where it leads a process group
/// of its own, so a terminal's interrupt meant for this Client never reaches it, and starts as a
/// `DetachedChild`, which inherits no descriptor but those three streams.
fn wait_for(mut command: Command, pins: Vec<File>, deadline: Instant) -> Run {
    #[cfg(windows)]
    let Ok(directory) = winsafe::GetSystemDirectory() else {
        return Run::Failed;
    };
    #[cfg(unix)]
    let directory = "/";
    #[cfg(windows)]
    let Ok((mut reader, writer)) = ChildOutputReader::pipe() else {
        return Run::Failed;
    };
    #[cfg(unix)]
    let Ok((mut reader, writer)) = ChildOutputReader::pipe_descriptor() else {
        return Run::Failed;
    };
    command
        .env_remove(orchbee_local_runtime::RELAUNCH_PROTOCOL_VARIABLE.current)
        .env_remove(orchbee_local_runtime::RELAUNCH_PROTOCOL_VARIABLE.earlier)
        .current_dir(directory);
    // The parent's copy of the output pipe's writer leaves with the start; the image is mapped once
    // the process exists, so the pins have done their part.
    let spawned = start_watched(command, writer);
    drop(pins);
    let Ok(mut child) = spawned else {
        return Run::Failed;
    };
    let mut output = Vec::new();
    loop {
        let drained = drain(&mut reader, &mut output);
        match child.try_wait() {
            Ok(Some(status)) => {
                let _ = drain(&mut reader, &mut output);
                return Run::Exited(status, output);
            }
            Ok(None) => {}
            Err(_) => return Run::Failed,
        }
        if drained.is_err() {
            return Run::Failed;
        }
        if Instant::now() >= deadline {
            // Ownership transfer: the child keeps its own budget, a store Client's 20-second start
            // or an install's own deadline, and exits by itself. Dropping `child` closes only this
            // process's handle; it is never killed, since it may be the one starting the Session or
            // completing an install.
            return Run::Deadline;
        }
        thread::sleep(POLL.min(deadline.saturating_duration_since(Instant::now())));
    }
}

/// Reads what the pipe holds now, keeping at most [`OUTPUT_LIMIT`] bytes. A bounded number of reads
/// per call keeps a Client that writes without pause from starving the deadline check.
fn drain(reader: &mut impl Read, output: &mut Vec<u8>) -> io::Result<()> {
    let mut bytes = [0; 8192];
    for _ in 0..16 {
        match reader.read(&mut bytes) {
            Ok(0) => return Ok(()),
            Ok(count) => {
                let room = OUTPUT_LIMIT.saturating_sub(output.len());
                output.extend_from_slice(&bytes[..count.min(room)]);
            }
            Err(error)
                if matches!(
                    error.kind(),
                    io::ErrorKind::WouldBlock | io::ErrorKind::BrokenPipe
                ) =>
            {
                return Ok(());
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(error) => return Err(error),
        }
    }
    Ok(())
}

/// Records that the start stays with this Client's own cohort for `reason`; answers that the store
/// started nothing.
fn own(reason: OwnStart) -> bool {
    record(reason.level(), "own", Some(reason.token()), None);
    false
}

/// Whether the store Client's `orchbee.server.start` document says it started the Session.
fn reports_started(output: &[u8]) -> bool {
    serde_json::from_slice::<serde_json::Value>(output).is_ok_and(|document| {
        document["schema"] == "orchbee.server.start" && document["result"]["outcome"] == "started"
    })
}

fn record(
    level: LogLevel,
    source: &'static str,
    reason: Option<&'static str>,
    status: Option<u64>,
) {
    let mut fields = vec![("source", LogValue::Token(source))];
    if let Some(reason) = reason {
        fields.push(("reason", LogValue::Token(reason)));
    }
    if let Some(status) = status {
        fields.push(("status", LogValue::Count(status)));
    }
    orchbee_local_runtime::log_event(level, "session-start-source", &fields);
}

#[cfg(target_os = "linux")]
mod package;
#[cfg(test)]
mod tests;
