//! The Session's restart helper: the Server runs a Client's hidden `--restart-session` helper, which
//! requests the Session's terminal-keeping restart as `server restart` does, from the Server's own
//! place: outside every Job a terminal's programs run in, and with the environment, and so the
//! configuration location, the Session started with. A `server restart` relays its request here
//! with the `restart` step, naming its own Client; the Server's own move after an activation runs
//! the active version's Client with `--automatic`. One helper runs at a time, and a request that
//! finds one running joins it. The last few runs' ends are kept for the `restarts` member of
//! `query`, where the requesters whose tickets a run carries read how it ended. A helper outlives
//! the Server it replaces: that Server leaves once the restart commits, and the helper reports to
//! no one after that. A Client that predates the helper, which a move to an older version runs, is
//! asked again with its own `server restart`.
use orchbee_connection_handshake::{HandoverOutcome, HandoverRefusal, HandoverTicket};
use orchbee_local_ipc::ChildOutputReader;
use orchbee_local_runtime::{
    CohortArtifact, LogLevel, LogValue, RESTART_SESSION_AUTOMATIC, RESTART_SESSION_HELPER,
};
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    ffi::{OsStr, OsString},
    io::{self, Read},
    path::Path,
    process::{Command, ExitStatus},
    sync::{Arc, Mutex, PoisonError},
    thread,
    time::{Duration, Instant},
};

/// How many ended runs are kept for the `restarts` report.
const KEPT_RUNS: usize = 4;
/// The most requests one run reports to.
const TICKETS: usize = 8;
/// The most standard output kept from one helper; its document is far smaller, and a cut document
/// reads as no answer.
const OUTPUT_LIMIT: usize = 64 * 1024;
/// The longest the Server watches one helper: the restart's wait for managed machines and its own
/// deadline, with room to spare. A helper still running then is left to finish by itself.
const RUN_LIMIT: Duration = Duration::from_secs(10 * 60);
/// How often the watch looks whether the helper ended.
const POLL: Duration = Duration::from_millis(100);
/// The exit status of a command-line usage failure, which a Client that predates the helper
/// answers it with.
const USAGE: i32 = 2;
/// The longest token kept from a helper's document.
const TOKEN_BYTES: usize = 32;

/// The helper runs of one Session's Server.
pub(crate) struct RestartHelper {
    /// The Session's name, which its runtime folder spells.
    session: Option<String>,
    runs: Arc<Mutex<Runs>>,
}

#[derive(Default)]
struct Runs {
    serial: u64,
    /// The kept runs, oldest first; only the newest may still run.
    kept: VecDeque<Run>,
}

struct Run {
    serial: u64,
    automatic: bool,
    tickets: Vec<HandoverTicket>,
    ended: Option<Ended>,
}

/// How one helper run ended, as its `orchbee.server.restart` document says: `outcome` and the
/// `reason`, `phase` and `machinesPending` that come with it. A Session too old to hand over is
/// `session-too-old`, and a helper that gave no document is `unanswered`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Ended {
    pub(crate) outcome: String,
    pub(crate) reason: Option<String>,
    pub(crate) phase: Option<String>,
    pub(crate) machines_pending: Option<u32>,
}

impl Ended {
    pub(crate) fn unanswered() -> Self {
        Self {
            outcome: "unanswered".to_owned(),
            reason: None,
            phase: None,
            machines_pending: None,
        }
    }

    /// The outcome as a log token, `other` outside the outcomes a run reports.
    pub(crate) fn outcome_token(&self) -> &'static str {
        known(&self.outcome, &OUTCOMES)
    }

    /// The reason as a log token, `other` outside the refusals a restart names.
    pub(crate) fn reason_token(&self) -> Option<&'static str> {
        self.reason.as_deref().map(|reason| known(reason, &REASONS))
    }
}

/// Where one run stands.
#[derive(Debug, Eq, PartialEq)]
pub(crate) enum RunState {
    Running,
    Ended(Ended),
    /// The run is no longer kept.
    Unknown,
}

impl RestartHelper {
    /// The helper runs of the Session whose runtime folder is `runtime`.
    pub(crate) fn new(runtime: &Path) -> Self {
        Self {
            session: runtime
                .file_name()
                .and_then(OsStr::to_str)
                .map(str::to_owned),
            runs: Arc::default(),
        }
    }

    /// Answers one relayed `restart` step: `started` once the Client at `client` runs as the
    /// helper, or once a running helper also reports to `ticket`; `unavailable` when `client` is
    /// not an absolute path to a Client program or cannot be started; `busy` when the running
    /// helper reports to as many requests as it can.
    pub(crate) fn relay(&self, ticket: HandoverTicket, client: Option<&str>) -> HandoverOutcome {
        let mut runs = self.lock();
        if let Some(run) = runs.kept.back_mut().filter(|run| run.ended.is_none()) {
            if run.tickets.contains(&ticket) {
                return HandoverOutcome::Started;
            }
            if run.tickets.len() >= TICKETS {
                return HandoverOutcome::Refused(HandoverRefusal::Busy);
            }
            run.tickets.push(ticket);
            return HandoverOutcome::Started;
        }
        let Some(client) = client.map(Path::new).filter(|client| admitted(client)) else {
            return HandoverOutcome::Refused(HandoverRefusal::Unavailable);
        };
        match self.start(&mut runs, client, false) {
            Some(serial) => {
                if let Some(run) = runs.kept.iter_mut().find(|run| run.serial == serial) {
                    run.tickets.push(ticket);
                }
                HandoverOutcome::Started
            }
            None => HandoverOutcome::Refused(HandoverRefusal::Unavailable),
        }
    }

    /// Starts the Client at `client` as the helper of the Server's own move, unless a helper runs.
    /// Answers the run's serial, or `None` when nothing started.
    pub(crate) fn start_automatic(&self, client: &Path) -> Option<u64> {
        let mut runs = self.lock();
        if runs.kept.back().is_some_and(|run| run.ended.is_none()) || !admitted(client) {
            return None;
        }
        self.start(&mut runs, client, true)
    }

    /// Whether a helper runs now.
    pub(crate) fn running(&self) -> bool {
        self.lock()
            .kept
            .back()
            .is_some_and(|run| run.ended.is_none())
    }

    /// Where the run `serial` stands.
    pub(crate) fn state(&self, serial: u64) -> RunState {
        match self.lock().kept.iter().find(|run| run.serial == serial) {
            Some(Run {
                ended: Some(ended), ..
            }) => RunState::Ended(ended.clone()),
            Some(_) => RunState::Running,
            None => RunState::Unknown,
        }
    }

    /// The `restarts` member of `query`: each kept run that reports to a request, oldest first,
    /// with the tickets it reports to, whether it is the Server's own move, and how it ended once
    /// it did.
    pub(crate) fn report(&self) -> Value {
        let runs = self.lock();
        let listed = runs
            .kept
            .iter()
            .filter(|run| !run.tickets.is_empty())
            .map(|run| {
                let tickets: Vec<String> = run.tickets.iter().map(ToString::to_string).collect();
                let mut entry = json!({
                    "tickets": tickets,
                    "automatic": run.automatic,
                    "state": "running",
                });
                if let Some(ended) = &run.ended {
                    entry["state"] = "ended".into();
                    entry["outcome"] = ended.outcome.as_str().into();
                    if let Some(reason) = &ended.reason {
                        entry["reason"] = reason.as_str().into();
                    }
                    if let Some(phase) = &ended.phase {
                        entry["phase"] = phase.as_str().into();
                    }
                    if let Some(pending) = ended.machines_pending {
                        entry["machinesPending"] = pending.into();
                    }
                }
                entry
            })
            .collect::<Vec<_>>();
        listed.into()
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Runs> {
        self.runs.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Starts one run under `runs`, which the caller found with no helper running, and the thread
    /// that watches it.
    fn start(&self, runs: &mut Runs, client: &Path, automatic: bool) -> Option<u64> {
        let session = self.session.as_deref()?;
        let mut arguments = vec![OsString::from(RESTART_SESSION_HELPER), session.into()];
        if automatic {
            arguments.push(RESTART_SESSION_AUTOMATIC.into());
        }
        let started = Helper::spawn(client, &arguments);
        let serial = runs.serial.checked_add(1)?;
        let Ok(helper) = started else {
            record(automatic, "not-started", None);
            return None;
        };
        runs.serial = serial;
        runs.kept.push_back(Run {
            serial,
            automatic,
            tickets: Vec::new(),
            ended: None,
        });
        while runs.kept.len() > KEPT_RUNS {
            runs.kept.pop_front();
        }
        let shared = Arc::clone(&self.runs);
        let client = client.to_owned();
        let session = session.to_owned();
        let watched = thread::Builder::new()
            .name("orchbee-restart-helper".into())
            .spawn(move || {
                let ended = watch(helper, &client, &session);
                let mut runs = shared.lock().unwrap_or_else(PoisonError::into_inner);
                if let Some(run) = runs.kept.iter_mut().find(|run| run.serial == serial) {
                    record(run.automatic, "ended", Some(&ended));
                    run.ended = Some(ended);
                }
            });
        if watched.is_err() {
            // Nothing will report this run's end; the helper still runs the restart by itself.
            if let Some(run) = runs.kept.back_mut() {
                run.ended = Some(Ended::unanswered());
            }
        }
        record(automatic, "started", None);
        Some(serial)
    }
}

/// Whether `client` may run as the helper: an absolute path to a file named as this build's Client.
fn admitted(client: &Path) -> bool {
    client.is_absolute()
        && client.file_name() == Some(OsStr::new(&CohortArtifact::Client.file_name()))
        && client.is_file()
}

/// One running helper and its standard output.
struct Helper {
    #[cfg(windows)]
    child: std::process::Child,
    #[cfg(unix)]
    child: orchbee_local_runtime::DetachedChild,
    output: ChildOutputReader,
}

impl Helper {
    /// Starts `client` with `arguments`, null standard input and error, its standard output to a
    /// pipe, no console window, and the system folder as its working folder, so that no helper
    /// holds a folder the store may remove. It asks to leave this process's Job, so it outlives
    /// this Server, and stays inside only a Job that keeps its processes; it inherits this
    /// process's environment but the relaunch protocol's variable.
    #[cfg(windows)]
    fn spawn(client: &Path, arguments: &[OsString]) -> io::Result<Self> {
        use std::{os::windows::process::CommandExt, process::Stdio};
        use windows::Win32::System::Threading::{CREATE_BREAKAWAY_FROM_JOB, CREATE_NO_WINDOW};
        let system = winsafe::GetSystemDirectory().map_err(io::Error::other)?;
        let (output, writer) = ChildOutputReader::pipe()?;
        let mut command = Command::new(client);
        let relaunch = orchbee_local_runtime::RELAUNCH_PROTOCOL_VARIABLE;
        command
            .args(arguments)
            .env_remove(relaunch.current)
            .env_remove(relaunch.earlier)
            .current_dir(system)
            .stdin(Stdio::null())
            .stdout(writer)
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW.0 | CREATE_BREAKAWAY_FROM_JOB.0);
        let child = match command.spawn() {
            Ok(child) => child,
            Err(_) => command.creation_flags(CREATE_NO_WINDOW.0).spawn()?,
        };
        // The command holds this process's copy of the pipe's writer, so the reader sees the end
        // once the helper's copies close.
        drop(command);
        Ok(Self { child, output })
    }

    /// Starts `client` with `arguments` as a `DetachedChild`, the leader of a process group of its
    /// own that inherits no descriptor but null standard input and error and its standard output to
    /// a pipe, in `/`, with this process's environment but the relaunch protocol's variable.
    #[cfg(unix)]
    fn spawn(client: &Path, arguments: &[OsString]) -> io::Result<Self> {
        use std::{fs::File, os::fd::OwnedFd};
        let null = |write: bool| -> io::Result<OwnedFd> {
            Ok(OwnedFd::from(
                File::options()
                    .read(!write)
                    .write(write)
                    .open("/dev/null")?,
            ))
        };
        let (output, writer) = ChildOutputReader::pipe_descriptor()?;
        let mut command = Command::new(client);
        let relaunch = orchbee_local_runtime::RELAUNCH_PROTOCOL_VARIABLE;
        command
            .args(arguments)
            .env_remove(relaunch.current)
            .env_remove(relaunch.earlier)
            .current_dir("/");
        let child = orchbee_local_runtime::DetachedChild::spawn_with_streams(
            command,
            orchbee_local_runtime::SpawnEnvironment::Inherited,
            [null(false)?, writer, null(true)?],
        )?;
        Ok(Self { child, output })
    }

    /// Waits for the helper until `limit`, keeping its standard output, and answers its status, or
    /// `None` when it still runs then or its end cannot be observed.
    fn finish(mut self, limit: Instant) -> (Option<ExitStatus>, Vec<u8>) {
        let mut output = Vec::new();
        loop {
            let drained = drain(&mut self.output, &mut output);
            match self.child.try_wait() {
                Ok(Some(status)) => {
                    let _ = drain(&mut self.output, &mut output);
                    return (Some(status), output);
                }
                Ok(None) => {}
                Err(_) => return (None, output),
            }
            if drained.is_err() || Instant::now() >= limit {
                return (None, output);
            }
            thread::sleep(POLL);
        }
    }
}

/// Watches one helper to its end and reads how the restart ended. A Client that predates the helper
/// answers it as a usage failure without a document, and is asked again with its own
/// `server restart` for the Session.
fn watch(helper: Helper, client: &Path, session: &str) -> Ended {
    let limit = Instant::now() + RUN_LIMIT;
    let (status, output) = helper.finish(limit);
    if let Some(ended) = read(&output) {
        return ended;
    }
    if status.and_then(|status| status.code()) != Some(USAGE) {
        return Ended::unanswered();
    }
    let arguments = [
        "--session",
        session,
        "server",
        "restart",
        "--format",
        "json",
    ]
    .map(OsString::from);
    let Ok(earlier) = Helper::spawn(client, &arguments) else {
        return Ended::unanswered();
    };
    read(&earlier.finish(limit).1).unwrap_or_else(Ended::unanswered)
}

/// How a helper's standard output says the restart ended: its `orchbee.server.restart` document,
/// or the capability failure of a Session too old to hand over. `None` for anything else.
fn read(output: &[u8]) -> Option<Ended> {
    let document: Value = serde_json::from_slice(output).ok()?;
    if document["schema"] == "orchbee.server.restart" {
        let result = &document["result"];
        return Some(Ended {
            outcome: token(&result["outcome"])?,
            reason: token(&result["reason"]),
            phase: token(&result["phase"]),
            machines_pending: result["machinesPending"]
                .as_u64()
                .and_then(|count| u32::try_from(count).ok()),
        });
    }
    (document["failure"]["details"]["reason"] == "session-too-old").then(|| Ended {
        outcome: "session-too-old".to_owned(),
        reason: None,
        phase: None,
        machines_pending: None,
    })
}

/// A document's token, admitted only in the closed token grammar: lowercase letters, digits and
/// hyphens, at most [`TOKEN_BYTES`].
fn token(value: &Value) -> Option<String> {
    let text = value.as_str()?;
    ((1..=TOKEN_BYTES).contains(&text.len())
        && text
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-'))
    .then(|| text.to_owned())
}

/// Reads what the pipe holds now, keeping at most [`OUTPUT_LIMIT`] bytes. A bounded number of
/// reads per call keeps a helper that writes without pause from starving the limit's check.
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

/// The closed tokens one run's record copies; anything else is `other`.
const OUTCOMES: [&str; 7] = [
    "restarted",
    "refused",
    "failed",
    "timed-out",
    "cancelled",
    "session-too-old",
    "unanswered",
];
const REASONS: [&str; 9] = [
    "not-running",
    "busy",
    "background-programs",
    "clients",
    "worker-unavailable",
    "host",
    "hosts-full",
    "records",
    "not-recorded",
];
const PHASES: [&str; 4] = ["start", "check", "takeover", "open"];

fn known(text: &str, tokens: &[&'static str]) -> &'static str {
    tokens
        .iter()
        .find(|token| **token == text)
        .copied()
        .unwrap_or("other")
}

/// Writes one `session-restart-helper` record: whether the Server's own move or a relayed request
/// started the run, and its `step`, with how it ended once it did.
fn record(automatic: bool, step: &'static str, ended: Option<&Ended>) {
    let mut fields = vec![
        (
            "run",
            LogValue::Token(if automatic { "automatic" } else { "relay" }),
        ),
        ("step", LogValue::Token(step)),
    ];
    let mut level = LogLevel::Info;
    if let Some(ended) = ended {
        fields.push(("outcome", LogValue::Token(ended.outcome_token())));
        if let Some(reason) = ended.reason_token() {
            fields.push(("reason", LogValue::Token(reason)));
        }
        if let Some(phase) = &ended.phase {
            fields.push(("phase", LogValue::Token(known(phase, &PHASES))));
        }
        if ended.outcome != "restarted" {
            level = LogLevel::Warning;
        }
    } else if step == "not-started" {
        level = LogLevel::Warning;
    }
    orchbee_local_runtime::log_event(level, "session-restart-helper", &fields);
}
