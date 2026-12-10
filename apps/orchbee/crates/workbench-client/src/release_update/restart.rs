//! A click's Session restart for the active version, which keeps every terminal. The newer side
//! decides: the active version's own `orchbee` reads the Session's restart tier with
//! `status server`, and when that tier, or a failed join, asks for it, restarts the Session's
//! Server and Worker with `server restart`. Both run on one background thread, each as a
//! child without a window, bounded in time. A Terminal Host that version's Worker cannot adopt rules
//! out a restart that keeps terminals: the person confirms first, and the confirmed replacement stops
//! the Session through this TUI's own connection, so the active version starts it again with every
//! terminal restarted from the Session's final capture. A Host that version must replace but whose
//! terminals its Worker moves asks nothing: the TUI leaves for that version, whose own watch
//! reports the terminals the moves leave on it.
//!
//! A TUI that joined a Session running an older version moves it onto its own version the same
//! way, with its own program and whatever the Session's tier says, since that tier reads the
//! store's active version, which a macOS bundle may still be installing. A Host that version must
//! replace asks first, and the confirmed replacement starts the Session again with this program.
//! Once the Session runs this version, its own program watches the moves of terminals off older
//! Hosts until they end, and reports the terminals they left there, which keep running.
//!
//! A restart first waits, inside `server restart`, while the Session's managed machines install
//! the version it moves to; the job reads how many still do from `status server` and reports it.
use super::SessionWait;
use crate::background_thread::BackgroundThread;
use orchbee_local_client_protocol::{
    SessionStopRequest, SessionStopStatus, StopAction, StopId, exchange_session_stop_before,
};
use orchbee_local_runtime::{
    ActivationState, ActiveRelease, Cohort, ModeCheckedLocalSessionRendezvous,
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
/// The most standard output read from either command; a status document is a few kilobytes.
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
    /// The new version can serve this TUI: leave for it.
    Leave,
    /// Nothing changed; the update waits for the Session to move.
    Waiting,
    /// The Session refused to move onto this Client's version, for the reason named; only an
    /// older Session's move reports it.
    Refused(SessionWait),
    /// A Terminal Host of the Session must be replaced, which restarts every terminal, since the
    /// active version's Worker cannot adopt it: the person confirms first.
    HostRequired,
    /// A watch of the moves found them ended with these terminals left on older Hosts.
    Left(crate::update_status::LeftTerminals),
}

pub(super) struct Job {
    progress: Receiver<Progress>,
    _thread: BackgroundThread,
}

impl Job {
    /// Starts the job for the Session `session` with the active version's program, which shares
    /// this program's file name; `None` when that program is missing, so the click decides as
    /// before. `joins` is whether that version can join the Session at all.
    pub(super) fn start(active: &ActiveRelease, session: String, joins: bool) -> Option<Self> {
        let name = std::env::current_exe().ok()?.file_name()?.to_owned();
        let executable = active.directory.join(name);
        if !executable.is_file() {
            return None;
        }
        Self::spawn(move |report| run(&executable, &session, joins, report))
    }

    /// Starts the confirmed Host replacement: stops the Session whose runtime folder is `runtime`
    /// through this TUI's own connection and reports [`Progress::Leave`] once the stop ended, so the
    /// active version starts the Session again, or [`Progress::Waiting`] when it did not.
    pub(super) fn replace_host(runtime: PathBuf) -> Option<Self> {
        Self::spawn(move |report| {
            report(Progress::Restarting);
            report(if stop(&runtime) {
                Progress::Leave
            } else {
                Progress::Waiting
            });
        })
    }

    /// Starts the move of the Session `session`, which runs an older version, onto this Client's
    /// own version: [`Progress::Restarting`] at once, then [`Progress::Leave`] once it runs this
    /// version, [`Progress::HostRequired`] when a Host must be replaced first, or
    /// [`Progress::Refused`].
    pub(super) fn move_session(session: &str) -> Option<Self> {
        let executable = std::env::current_exe().ok()?;
        let session = session.to_owned();
        Self::spawn(move |report| run_move(&executable, &session, report))
    }

    /// Starts the confirmed Host replacement for an older Session's move: stops the Session whose
    /// runtime folder is `runtime`, named `session`, as [`Self::replace_host`] does, then starts it
    /// with this Client's program, so it runs this version with every terminal restarted. This
    /// TUI's connection waits for that Server and joins it. A Session that runs this version or a
    /// newer one by then, as another Client's update leaves it, is not stopped: the job reports
    /// [`Progress::Leave`] at once.
    pub(super) fn replace_host_for_move(runtime: PathBuf, session: String) -> Option<Self> {
        let executable = std::env::current_exe().ok()?;
        Self::spawn(move |report| {
            report(Progress::Restarting);
            if command_json(
                &executable,
                &session,
                &["status", "server", "--format", "json"],
                STATUS_BUDGET,
                &mut || {},
            )
            .is_some_and(|document| current(&document))
            {
                report(Progress::Leave);
                return;
            }
            let started = stop(&runtime)
                && command_json(
                    &executable,
                    &session,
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

    /// A job that reports `progress` at once, as a test's background work would.
    #[cfg(test)]
    pub(super) fn reporting(progress: Progress) -> Option<Self> {
        Self::spawn(move |report| report(progress))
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

/// Reports one job's steps. A Host whose own tier is `required` and whose terminals the active
/// version's Worker does not move asks the person first, since the restart's successor could not
/// adopt it. A Session the active version joins without a tier, or whose tier does not read,
/// switches as before; a restart that does not answer `restarted` changes nothing the TUI can use,
/// so the update waits. A `required` Host whose terminals move changes nothing here: that
/// version's own watch reports the terminals its moves leave.
fn run(executable: &Path, session: &str, joins: bool, report: &dyn Fn(Progress)) {
    let status = command_json(
        executable,
        session,
        &["status", "server", "--format", "json"],
        STATUS_BUDGET,
        &mut || {},
    );
    let restart = status
        .as_ref()
        .map(|document| &document["result"]["server"]["restart"]);
    let hosts = restart.and_then(|restart| restart["hosts"].as_array());
    if hosts.is_some_and(|hosts| {
        hosts
            .iter()
            .any(|host| host["tier"] == "required" && host["moves"] != true)
    }) {
        report(Progress::HostRequired);
        return;
    }
    if joins {
        let needed = restart
            .and_then(|restart| restart["tier"].as_str())
            .is_some_and(|tier| matches!(tier, "recommended" | "required"));
        if !needed {
            report(Progress::Leave);
            return;
        }
    }
    let mut machines = Machines::new(executable, session, status.as_ref(), report);
    if machines.pending == 0 {
        report(Progress::Restarting);
    }
    let restarted = command_json(
        executable,
        session,
        &["server", "restart", "--format", "json"],
        RESTART_BUDGET,
        &mut || machines.read(),
    )
    .is_some_and(|document| document["result"]["outcome"] == "restarted");
    report(if restarted {
        Progress::Leave
    } else {
        Progress::Waiting
    });
}

/// Reports one older Session's move onto this Client's version. A Host this version's Worker
/// cannot adopt asks the person first; otherwise the Session restarts whatever its tier says, and
/// the move ends once the restart answers, since the terminals its Worker could not move from a
/// Host keep running there. A Session that runs this version or a newer one by then, as another
/// Client's update leaves it, ends the move at once: a restart would move it back.
fn run_move(executable: &Path, session: &str, report: &dyn Fn(Progress)) {
    report(Progress::Restarting);
    let status = command_json(
        executable,
        session,
        &["status", "server", "--format", "json"],
        STATUS_BUDGET,
        &mut || {},
    );
    if status.as_ref().is_some_and(current) {
        report(Progress::Leave);
        return;
    }
    let hosts = status
        .as_ref()
        .and_then(|document| document["result"]["server"]["restart"]["hosts"].as_array());
    if hosts.is_some_and(|hosts| {
        hosts
            .iter()
            .any(|host| host["tier"] == "required" && host["moves"] != true)
    }) {
        report(Progress::HostRequired);
        return;
    }
    let mut machines = Machines::new(executable, session, status.as_ref(), report);
    let answer = command_json(
        executable,
        session,
        &["server", "restart", "--format", "json"],
        RESTART_BUDGET,
        &mut || machines.read(),
    );
    let result = answer.as_ref().map(|document| &document["result"]);
    report(
        match (
            result.and_then(|result| result["outcome"].as_str()),
            result.and_then(|result| result["reason"].as_str()),
        ) {
            (Some("restarted"), _) => Progress::Leave,
            (Some("refused"), Some("background-programs")) => {
                Progress::Refused(SessionWait::BackgroundPrograms)
            }
            (Some("refused"), Some("clients")) => Progress::Refused(SessionWait::Clients),
            _ => Progress::Refused(SessionWait::Other),
        },
    );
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
            match command_json(
                self.executable,
                self.session,
                &["status", "server", "--format", "json"],
                STATUS_BUDGET,
                &mut || {},
            ) {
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
    let server = document["result"]["server"]["processes"]
        .as_array()?
        .iter()
        .find(|process| process["role"] == "server")?["version"]
        .as_str()?;
    Some((server, document["result"]["clientVersion"].as_str()?))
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
        if let Some(document) = command_json(
            executable,
            session,
            &["status", "server", "--format", "json"],
            STATUS_BUDGET,
            &mut || {},
        ) {
            let server = &document["result"]["server"];
            let moves = &server["moves"];
            match moves["state"].as_str() {
                Some("stopped" | "settled") => return left(moves),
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

/// The terminals `moves` lists as `left`, with the oldest version of their Hosts; `None` when it
/// lists none this Client can name.
fn left(moves: &serde_json::Value) -> Option<crate::update_status::LeftTerminals> {
    let entries = moves["left"].as_array()?;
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
    (!terminals.is_empty()).then_some(crate::update_status::LeftTerminals { terminals, version })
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

/// Runs `executable --session <session> <arguments>` without a window or input and reads its
/// standard output as one JSON document, calling `meanwhile` as it waits; `None` when it cannot
/// start, outlives `budget`, which ends it, or prints no document.
fn command_json(
    executable: &Path,
    session: &str,
    arguments: &[&str],
    budget: Duration,
    meanwhile: &mut dyn FnMut(),
) -> Option<serde_json::Value> {
    let mut command = Command::new(executable);
    command
        .arg("--session")
        .arg(session)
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
