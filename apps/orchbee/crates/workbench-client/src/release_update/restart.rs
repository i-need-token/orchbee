//! The background work of an update: the install of the ready version a click asks for, and the
//! decision on a Session restart, which keeps every terminal, for the TUI's switch to the store's
//! active version and for the move of an older Session onto this Client's version. Each runs on
//! one background thread, its commands as children without a window, bounded in time.
//!
//! The newer side decides. For a switch the active version's own `orchbee` reads the Session with
//! `status server`: a Session that already runs that version or a newer one, as its own Server's
//! move or another Client's update leaves it, needs nothing, and the TUI leaves; one that version
//! joins, whose restart tier asks for nothing, needs nothing either. Otherwise `server restart`
//! restarts the Session's Server and Worker, first waiting while the Session's managed machines
//! install the version, which the job reports. A restart already running elsewhere answers `busy`:
//! the job waits a moment and decides again, so the person never clicks twice. A move of an older
//! Session decides the same way with this Client's own program, whatever the Session's tier says,
//! since that tier reads the store's active version.
//!
//! The terminals cannot always be kept: a Terminal Host that version's Worker cannot adopt, every
//! Host slot taken by older Hosts, or a Session too old to hand its terminals over. The person then
//! confirms that every terminal restarts, and the confirmed decision reads the Session again first:
//! it stops the Session through this TUI's own connection only while that is still so, and a
//! Session that meanwhile moved, or no longer needs it, restarts or leaves as above instead. The
//! stopped Session starts again on the new version, with every terminal restarted from its final
//! capture. A Host that version must replace but whose terminals its Worker moves asks nothing.
//!
//! Once the Session runs this version, its own program watches the moves of terminals off older
//! Hosts until they end, and reports the terminals they left there, which keep running.
use super::SessionWait;
use crate::background_thread::BackgroundThread;
use orchbee_local_client_protocol::{
    SessionStopRequest, SessionStopStatus, StopAction, StopId, exchange_session_stop_before,
};
use orchbee_local_runtime::{
    ActivationState, ActiveRelease, Cohort, CohortArtifact, ModeCheckedLocalSessionRendezvous,
    SessionLifetimeObservation, SessionScope,
};
use std::{
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::mpsc::{self, Receiver, TryRecvError},
    thread,
    time::{Duration, Instant},
};

/// How long the tier read may take.
const STATUS_BUDGET: Duration = Duration::from_secs(15);
/// How long `server restart` waits for managed machines before it restarts anyway.
const MACHINES_WAIT: Duration = Duration::from_secs(300);
/// How often the machines' progress is read while the restart waits for them.
const MACHINES_PERIOD: Duration = Duration::from_secs(2);
/// How long the restart may take: its wait for managed machines, its own 150-second deadline and
/// a margin for the processes.
const RESTART_BUDGET: Duration = Duration::from_secs(300 + 150 + 15);
/// How long a decision waits out another restart of the Session, which may itself first wait for
/// managed machines, and how long it rests between two tries.
const BUSY_BUDGET: Duration = RESTART_BUDGET;
const BUSY_PERIOD: Duration = Duration::from_secs(5);
/// How long the install of a staged version may take; it needs no network, but may first wait
/// for the store's install lock.
const INSTALL_BUDGET: Duration = Duration::from_secs(300);
/// The most standard output read from any command; a status document is a few kilobytes.
const OUTPUT_LIMIT: u64 = 256 * 1024;
/// How long the stop's request may take to be answered.
const STOP_REQUEST_BUDGET: Duration = Duration::from_secs(10);
/// How long a replacement waits for the stop to end: the Server spends at most 60 seconds on one
/// attempt, then writes its record.
const STOP_BUDGET: Duration = Duration::from_secs(75);
/// How often the moves off older Hosts are read: the Worker moves one idle terminal per two-second
/// turn.
const WATCH_PERIOD: Duration = Duration::from_secs(2);
/// How long the moves are read that often; a terminal still waiting after it waits for its program
/// to go quiet, so the moves are read less often.
const WATCH_BRISK: Duration = Duration::from_secs(180);
const WATCH_SLOW_PERIOD: Duration = Duration::from_secs(15);
/// How long the moves may run before the watch ends without a report: past the ten minutes the
/// Worker waits for a terminal that keeps getting input.
const WATCH_BUDGET: Duration = Duration::from_secs(12 * 60);

/// What the job reports, in order.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Progress {
    /// The restart started; the Session is unavailable for a moment.
    Restarting,
    /// The restart waits for this many managed machines to install the version first;
    /// [`Progress::Restarting`] follows once none does or the wait ends.
    UpdatingMachines(u32),
    /// The Session runs the version decided on, or the new version can serve this TUI: leave
    /// for it, or for a move, the move ended.
    Leave,
    /// The job ended without a last word; the update waits.
    Waiting,
    /// The Session does not move, for the reason named.
    Refused(SessionWait),
    /// The terminals cannot be kept, so every terminal restarts: the person confirms first.
    HostRequired,
    /// A watch of the moves found them ended with these terminals left on older Hosts.
    Left(crate::update_status::LeftTerminals),
    /// The store's active Client installs the ready version.
    Installing,
    /// The install made that version active; the store as read right after, when it read.
    Installed(Option<super::StoreReading>),
    /// The install failed; nothing changed.
    InstallFailed,
}

pub(super) struct Job {
    progress: Receiver<Progress>,
    _thread: BackgroundThread,
}

/// What a decision is for.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Kind {
    /// This TUI's switch to the store's active version, whose program decides; `joins` is whether
    /// that program can join the Session as it runs now.
    Switch { joins: bool },
    /// The move of a Session that runs an older version onto this Client's own, which this
    /// program decides.
    Move,
}

/// One decision: the program that reads and restarts the Session `session`, what it is for, and,
/// once the person confirmed that every terminal restarts, the Session's runtime folder.
struct Plan {
    executable: PathBuf,
    session: String,
    kind: Kind,
    confirmed: Option<PathBuf>,
}

impl Job {
    /// Starts the switch's decision for the Session `session` with the active version's program,
    /// which shares this program's file name; `None` when that program is missing, so the switch
    /// decides without it. `joins` is whether that version can join the Session at all.
    pub(super) fn start(active: &ActiveRelease, session: String, joins: bool) -> Option<Self> {
        let executable = active_program(active)?;
        Self::decide(Plan {
            executable,
            session,
            kind: Kind::Switch { joins },
            confirmed: None,
        })
    }

    /// Starts the switch's decision once the person confirmed that every terminal restarts: the
    /// Session whose runtime folder is `runtime` is stopped through this TUI's own connection only
    /// while its terminals still cannot be kept, and the TUI then leaves, so the active version
    /// starts it again.
    pub(super) fn replace_host(
        active: &ActiveRelease,
        runtime: PathBuf,
        joins: bool,
    ) -> Option<Self> {
        let executable = active_program(active)?;
        let session = session_name(&runtime)?;
        Self::decide(Plan {
            executable,
            session,
            kind: Kind::Switch { joins },
            confirmed: Some(runtime),
        })
    }

    /// Starts the move of the Session `session`, which runs an older version, onto this Client's
    /// own version: [`Progress::Restarting`] at once, then [`Progress::Leave`] once it runs this
    /// version, [`Progress::HostRequired`] when its terminals cannot be kept, or
    /// [`Progress::Refused`].
    pub(super) fn move_session(session: &str) -> Option<Self> {
        let executable = std::env::current_exe().ok()?;
        Self::decide(Plan {
            executable,
            session: session.to_owned(),
            kind: Kind::Move,
            confirmed: None,
        })
    }

    /// Starts the move once the person confirmed that every terminal restarts: a Session whose
    /// terminals still cannot be kept is stopped, as [`Self::replace_host`] stops it, and started
    /// again with this Client's program, so it runs this version with every terminal restarted.
    /// This TUI's connection waits for that Server and joins it.
    pub(super) fn replace_host_for_move(runtime: PathBuf) -> Option<Self> {
        let executable = std::env::current_exe().ok()?;
        let session = session_name(&runtime)?;
        Self::decide(Plan {
            executable,
            session,
            kind: Kind::Move,
            confirmed: Some(runtime),
        })
    }

    /// Starts the watch of the moves off older Hosts in the Session `session`, which runs this
    /// Client's version: reports [`Progress::Left`] once the moves ended with terminals left
    /// there, and ends without a report otherwise.
    pub(super) fn watch_moves(session: &str) -> Option<Self> {
        let executable = std::env::current_exe().ok()?;
        let session = session.to_owned();
        Self::spawn(move |report| {
            if let Some(left) = moves_left(&executable, &session) {
                report(Progress::Left(left));
            }
        })
    }

    /// Starts the install of `version`, the store's ready version, with the store's active
    /// program: [`Progress::Installing`], then [`Progress::Installed`] or
    /// [`Progress::InstallFailed`]. `None` when that program is missing.
    pub(super) fn install(active: &ActiveRelease, version: &str) -> Option<Self> {
        let executable = active.directory.join(CohortArtifact::Client.file_name());
        if !executable.is_file() {
            return None;
        }
        let version = version.to_owned();
        Self::spawn(move |report| {
            report(Progress::Installing);
            report(if install_ready(&executable, &version) {
                Progress::Installed(super::read_store())
            } else {
                Progress::InstallFailed
            });
        })
    }

    /// A job that reports `progress` at once, as a test's background work would.
    #[cfg(test)]
    pub(super) fn reporting(progress: Progress) -> Option<Self> {
        Self::spawn(move |report| report(progress))
    }

    fn decide(plan: Plan) -> Option<Self> {
        Self::spawn(move |report| decide(&plan, report))
    }

    /// Runs `steps` on the job's thread; each report reaches the TUI as it is made, so Restarting
    /// shows while the restart or stop runs. A TUI that dropped the job hears nothing more.
    fn spawn(steps: impl FnOnce(&dyn Fn(Progress)) + Send + 'static) -> Option<Self> {
        let (send, progress) = mpsc::channel();
        let thread = BackgroundThread::spawn("orchbee-update-restart", move || {
            steps(&|step| {
                let _ = send.send(step);
            });
        })
        .ok()?;
        Some(Self {
            progress,
            _thread: thread,
        })
    }

    /// The next report, once; a job that ended without a last word waits.
    pub(super) fn poll(&self) -> Option<Progress> {
        match self.progress.try_recv() {
            Ok(progress) => Some(progress),
            Err(TryRecvError::Empty) => None,
            Err(TryRecvError::Disconnected) => Some(Progress::Waiting),
        }
    }
}

/// The active version's program, which shares this program's file name; `None` when it is
/// missing.
fn active_program(active: &ActiveRelease) -> Option<PathBuf> {
    let name = std::env::current_exe().ok()?.file_name()?.to_owned();
    let executable = active.directory.join(name);
    executable.is_file().then_some(executable)
}

/// The name of the Session whose runtime folder is `runtime`.
fn session_name(runtime: &Path) -> Option<String> {
    Some(runtime.file_name()?.to_str()?.to_owned())
}

/// Installs the ready version `version` through the store's active program `executable`; true
/// once its `orchbee.install` answer names no error. The one place that spells the request.
fn install_ready(executable: &Path, version: &str) -> bool {
    command_json(
        executable,
        None,
        &["install", version, "--format", "json"],
        INSTALL_BUDGET,
        &mut || {},
    )
    .is_some_and(|document| {
        document["schema"] == "orchbee.install" && document["result"]["error"].is_null()
    })
}

/// What a `server restart` answer says for the decision.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum RestartAnswer {
    /// The Session's Server and Worker restarted, keeping every terminal.
    Restarted,
    /// No Session runs, so none needs to move.
    NotRunning,
    /// Another restart, a stop or a Worker replacement runs in the Session now.
    Busy,
    /// No restart can keep the terminals: a Host cannot be adopted, every Host slot is taken, or
    /// the Session is too old to hand them over.
    KeepsNoTerminals,
    Refused(SessionWait),
    /// No answer says how it ended: it failed, timed out, was cancelled, or printed nothing.
    Unsettled,
}

/// Reads one `server restart` answer, or the shared failure a Session too old to hand its
/// terminals over answers with. Every refusal is named by its reason; one this build does not know
/// waits like any other.
fn restart_answer(document: Option<&serde_json::Value>) -> RestartAnswer {
    let Some(document) = document else {
        return RestartAnswer::Unsettled;
    };
    if document["failure"]["details"]["reason"] == "session-too-old" {
        return RestartAnswer::KeepsNoTerminals;
    }
    let result = &document["result"];
    match (result["outcome"].as_str(), result["reason"].as_str()) {
        (Some("restarted"), _) => RestartAnswer::Restarted,
        (Some("refused"), Some("not-running")) => RestartAnswer::NotRunning,
        (Some("refused"), Some("busy")) => RestartAnswer::Busy,
        (Some("refused"), Some("host" | "hosts-full")) => RestartAnswer::KeepsNoTerminals,
        (Some("refused"), Some("background-programs")) => {
            RestartAnswer::Refused(SessionWait::BackgroundPrograms)
        }
        (Some("refused"), Some("clients")) => RestartAnswer::Refused(SessionWait::Clients),
        (Some("refused"), _) => RestartAnswer::Refused(SessionWait::Other),
        _ => RestartAnswer::Unsettled,
    }
}

/// Reports one decision's steps. A Session that runs the deciding program's version or a newer
/// one needs nothing. A Host whose own tier is `required` and whose terminals the deciding
/// version's Worker does not move asks the person first, since the restart's successor could not
/// adopt it. A switch to a version that joins the Session without a tier, or whose tier does not
/// read, leaves as it is. Otherwise the Session restarts; a restart already running elsewhere is
/// waited out and the decision made again, and a restart that cannot keep the terminals asks the
/// person. Once the person confirmed, the Session is stopped and started instead, for as long as
/// its terminals still cannot be kept.
fn decide(plan: &Plan, report: &dyn Fn(Progress)) {
    let confirmed = plan.confirmed.is_some();
    if plan.kind == Kind::Move || confirmed {
        report(Progress::Restarting);
    }
    let waits_until = Instant::now() + BUSY_BUDGET;
    let mut busy = false;
    loop {
        let status = read_status(&plan.executable, &plan.session);
        if status.as_ref().is_some_and(current) {
            report(Progress::Leave);
            return;
        }
        if status.as_ref().is_some_and(host_required) {
            replace_or_ask(plan, report);
            return;
        }
        if plan.kind == (Kind::Switch { joins: true }) && !status.as_ref().is_some_and(tier_asks) {
            report(Progress::Leave);
            return;
        }
        let mut machines = Machines::new(&plan.executable, &plan.session, status.as_ref(), report);
        if machines.pending == 0 && plan.kind != Kind::Move && !confirmed && !busy {
            report(Progress::Restarting);
        }
        let answer = command_json(
            &plan.executable,
            Some(&plan.session),
            &["server", "restart", "--format", "json"],
            RESTART_BUDGET,
            &mut || machines.read(),
        );
        match restart_answer(answer.as_ref()) {
            RestartAnswer::Restarted | RestartAnswer::NotRunning => report(Progress::Leave),
            RestartAnswer::Busy if Instant::now() < waits_until => {
                busy = true;
                thread::sleep(BUSY_PERIOD);
                continue;
            }
            RestartAnswer::Busy => report(Progress::Refused(SessionWait::Busy)),
            RestartAnswer::KeepsNoTerminals => replace_or_ask(plan, report),
            RestartAnswer::Refused(wait) => report(Progress::Refused(wait)),
            // How it ended is not known: what the Session runs now decides.
            RestartAnswer::Unsettled => report(
                if read_status(&plan.executable, &plan.session)
                    .as_ref()
                    .is_some_and(current)
                {
                    Progress::Leave
                } else {
                    Progress::Refused(SessionWait::Other)
                },
            ),
        }
        return;
    }
}

/// The terminals cannot be kept: without the person's confirmation the decision asks; with it,
/// the Session stops, and a switch leaves so the active version starts it again, while a move
/// starts it again with this Client's program.
fn replace_or_ask(plan: &Plan, report: &dyn Fn(Progress)) {
    let Some(runtime) = &plan.confirmed else {
        report(Progress::HostRequired);
        return;
    };
    if !stop(runtime) {
        report(Progress::Refused(SessionWait::Other));
        return;
    }
    if let Kind::Switch { .. } = plan.kind {
        report(Progress::Leave);
        return;
    }
    let started = command_json(
        &plan.executable,
        Some(&plan.session),
        &["server", "start", "--format", "json"],
        RESTART_BUDGET,
        &mut || {},
    )
    .is_some_and(|document| {
        matches!(
            document["result"]["outcome"].as_str(),
            Some("started" | "already-running")
        )
    });
    report(if started {
        Progress::Leave
    } else {
        Progress::Refused(SessionWait::Other)
    });
}

/// The Session's `status server` document, read with `executable`; `None` when it cannot be read.
fn read_status(executable: &Path, session: &str) -> Option<serde_json::Value> {
    command_json(
        executable,
        Some(session),
        &["status", "server", "--format", "json"],
        STATUS_BUDGET,
        &mut || {},
    )
}

/// Whether a `status server` document lists a Host whose own tier is `required` and whose
/// terminals the reading program's Worker does not move.
fn host_required(document: &serde_json::Value) -> bool {
    document["result"]["server"]["restart"]["hosts"]
        .as_array()
        .is_some_and(|hosts| {
            hosts
                .iter()
                .any(|host| host["tier"] == "required" && host["moves"] != true)
        })
}

/// Whether a `status server` document's restart tier asks for a restart.
fn tier_asks(document: &serde_json::Value) -> bool {
    document["result"]["server"]["restart"]["tier"]
        .as_str()
        .is_some_and(|tier| matches!(tier, "recommended" | "required"))
}

/// How many managed machines the restart waits for, as `status server` reads them, which the job
/// reports whenever the count changes, until none does or `server restart` stops waiting.
struct Machines<'a> {
    executable: &'a Path,
    session: &'a str,
    report: &'a dyn Fn(Progress),
    pending: u32,
    began: Instant,
    next: Instant,
}

impl<'a> Machines<'a> {
    /// The machines `status`, the job's first read, names, reported when any is pending and the
    /// restart waits for them.
    fn new(
        executable: &'a Path,
        session: &'a str,
        status: Option<&serde_json::Value>,
        report: &'a dyn Fn(Progress),
    ) -> Self {
        let pending = status
            .filter(|document| waits(document))
            .map_or(0, pending_machines);
        if pending > 0 {
            report(Progress::UpdatingMachines(pending));
        }
        let began = Instant::now();
        Self {
            executable,
            session,
            report,
            pending,
            began,
            next: began + MACHINES_PERIOD,
        }
    }

    /// Reads the count again once [`MACHINES_PERIOD`] passed, while any machine was pending: a
    /// changed count is reported, and [`Progress::Restarting`] once none is or the wait ended. A
    /// read that fails changes nothing.
    fn read(&mut self) {
        let now = Instant::now();
        if self.pending == 0 || now < self.next {
            return;
        }
        self.next = now + MACHINES_PERIOD;
        let pending = if self.began.elapsed() >= MACHINES_WAIT {
            0
        } else {
            match read_status(self.executable, self.session) {
                Some(document) => pending_machines(&document),
                None => return,
            }
        };
        if pending != self.pending {
            self.pending = pending;
            (self.report)(if pending == 0 {
                Progress::Restarting
            } else {
                Progress::UpdatingMachines(pending)
            });
        }
    }
}

/// The Server's and the reading program's versions a `status server` document names.
fn versions(document: &serde_json::Value) -> Option<(&str, &str)> {
    Some((
        server_version(document)?,
        document["result"]["clientVersion"].as_str()?,
    ))
}

/// The version of the Session's Server a `status server` document names.
fn server_version(document: &serde_json::Value) -> Option<&str> {
    document["result"]["server"]["processes"]
        .as_array()?
        .iter()
        .find(|process| process["role"] == "server")?["version"]
        .as_str()
}

/// Whether a `status server` document names a Server that runs the reading program's version or a
/// newer one.
fn current(document: &serde_json::Value) -> bool {
    versions(document).is_some_and(|(server, client)| {
        orchbee_local_runtime::compare_product_versions(server, client).is_ge()
    })
}

/// Whether `server restart`, run by the program that read `document`, first waits for managed
/// machines: only a Server of another version than that program makes it wait.
fn waits(document: &serde_json::Value) -> bool {
    versions(document).is_some_and(|(server, client)| server != client)
}

/// How many managed machines a `status server` document says are still queued or installing the
/// version the Session follows; 0 when it names none.
fn pending_machines(document: &serde_json::Value) -> u32 {
    document["result"]["server"]["machineUpdates"]["pending"]
        .as_u64()
        .map_or(0, |pending| u32::try_from(pending).unwrap_or(u32::MAX))
}

/// The terminals the Session's Worker left on Hosts older than it once its moves ended: reads
/// `status server` every [`WATCH_PERIOD`], and every [`WATCH_SLOW_PERIOD`] after [`WATCH_BRISK`],
/// while its `moves` state is `running`, for at most [`WATCH_BUDGET`]. `None` when the moves ended
/// with none left, a running Session lists no such terminal, or the budget passed; a read that
/// fails changes nothing. The watch reports once: it never starts a restart, and the Worker never
/// moves a terminal it left.
fn moves_left(executable: &Path, session: &str) -> Option<crate::update_status::LeftTerminals> {
    let began = Instant::now();
    loop {
        if let Some(document) = read_status(executable, session) {
            let server = &document["result"]["server"];
            let moves = &server["moves"];
            match moves["state"].as_str() {
                Some("stopped" | "settled") => return left(&document),
                Some(_) => {}
                None if server["state"] == "running" && !moves.is_object() => return None,
                None => {}
            }
        }
        let elapsed = began.elapsed();
        if elapsed >= WATCH_BUDGET {
            return None;
        }
        thread::sleep(if elapsed < WATCH_BRISK {
            WATCH_PERIOD
        } else {
            WATCH_SLOW_PERIOD
        });
    }
}

/// The terminals a `status server` document's moves list as `left`, with the oldest version of
/// their Hosts and the Server's own; `None` when it lists none this Client can name.
fn left(document: &serde_json::Value) -> Option<crate::update_status::LeftTerminals> {
    let entries = document["result"]["server"]["moves"]["left"].as_array()?;
    let terminals: Vec<_> = entries
        .iter()
        .filter_map(|entry| {
            orchbee_workbench_protocol::TerminalId::parse(entry["terminalId"].as_str()?).ok()
        })
        .collect();
    let version = entries
        .iter()
        .filter_map(|entry| entry["version"].as_str())
        .min_by(|left, right| orchbee_local_runtime::compare_product_versions(left, right))?
        .to_owned();
    let session_version = server_version(document)?.to_owned();
    (!terminals.is_empty()).then_some(crate::update_status::LeftTerminals {
        terminals,
        version,
        session_version,
    })
}

/// Stops the Session whose runtime folder is `runtime` as a TUI's stop does, under a fresh
/// identity, and waits until its record says that stop ended and its lifetime lock is free: the
/// final capture is written and a start may run. False when the stop was not recorded, failed or
/// outlived its bound.
fn stop(runtime: &Path) -> bool {
    let deadline = Instant::now() + STOP_BUDGET;
    let (Some(base), Some(scope)) = (
        runtime.parent(),
        runtime
            .file_name()
            .and_then(|name| name.to_str())
            .and_then(|name| SessionScope::parse(name).ok()),
    ) else {
        return false;
    };
    let Ok(session) = ModeCheckedLocalSessionRendezvous::validate_mode_checked(base, scope) else {
        return false;
    };
    let Ok(cohort) = Cohort::current(deadline) else {
        return false;
    };
    let mut bytes = [0; 16];
    let Some(id) = getrandom::fill(&mut bytes)
        .ok()
        .and_then(|()| StopId::new(bytes).ok())
    else {
        return false;
    };
    let offer = crate::local_client::client_offer(Some(cohort.identity()));
    let request = SessionStopRequest {
        id,
        action: StopAction::Start,
    };
    match exchange_session_stop_before(
        session.client_socket_path(),
        &offer,
        request,
        Instant::now() + STOP_REQUEST_BUDGET,
        None,
    ) {
        Ok(result) if matches!(result.status, SessionStopStatus::Pending { .. }) => {}
        _ => return false,
    }
    loop {
        let stopped = matches!(
            session.activation_state(),
            Ok(ActivationState::Stopped { request_id }) if request_id == id.bytes()
        ) && matches!(
            session.observe_session_lifetime_lock(),
            Ok(SessionLifetimeObservation::Free)
        );
        if stopped {
            return true;
        }
        if Instant::now() >= deadline {
            return false;
        }
        thread::sleep(Duration::from_millis(100));
    }
}

/// Runs `executable <arguments>`, after `--session <session>` when one is named, without a window
/// or input, and reads its standard output as one JSON document, calling `meanwhile` as it waits;
/// `None` when it cannot start, outlives `budget`, which ends it, or prints no document.
fn command_json(
    executable: &Path,
    session: Option<&str>,
    arguments: &[&str],
    budget: Duration,
    meanwhile: &mut dyn FnMut(),
) -> Option<serde_json::Value> {
    let mut command = Command::new(executable);
    if let Some(session) = session {
        command.arg("--session").arg(session);
    }
    command
        .args(arguments)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command.spawn().ok()?;
    let stdout = child.stdout.take()?;
    let reader = thread::Builder::new()
        .name("orchbee-update-output".to_owned())
        .spawn(move || {
            let mut bytes = Vec::new();
            let _read = stdout.take(OUTPUT_LIMIT).read_to_end(&mut bytes);
            bytes
        })
        .ok();
    let deadline = Instant::now() + budget;
    let finished = loop {
        match child.try_wait() {
            Ok(Some(_)) => break true,
            Ok(None) if Instant::now() < deadline => {
                meanwhile();
                thread::sleep(Duration::from_millis(100));
            }
            _ => {
                let _killed = child.kill();
                let _waited = child.wait();
                break false;
            }
        }
    };
    let bytes = reader?.join().ok()?;
    finished
        .then(|| serde_json::from_slice(&bytes).ok())
        .flatten()
}
