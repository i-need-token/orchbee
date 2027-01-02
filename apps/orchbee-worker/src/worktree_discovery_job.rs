//! Owns the retained worktree read-job slot, bounded Git process output, cancellation and
//! cleanup, and expiring correlated receipts. It preserves physical cleanup uncertainty
//! without mutating worktrees or equating cancellation registration with process completion.

use std::{
    ffi::OsString,
    io::{self, Read},
    path::Path,
    process::{Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

#[cfg(windows)]
use orchbee_local_ipc::ChildOutputReader;
use orchbee_local_ipc::{AsLocalIo, PollFd, PollFlags, PollTimeout, poll};
#[cfg(windows)]
use orchbee_local_runtime::CommandChild as Child;
#[cfg(unix)]
use std::process::Child;
#[cfg(unix)]
use std::{
    os::{fd::AsRawFd, unix::process::CommandExt},
    process::{ChildStderr, ChildStdout},
};
#[cfg(windows)]
type ChildStdout = ChildOutputReader;
#[cfg(windows)]
type ChildStderr = ChildOutputReader;

mod changes;
mod checkouts;
mod folder;
mod removal;
mod status;
mod survey;
mod together;

const JOB_TTL: Duration = Duration::from_secs(5);
const RECEIPT_TTL: Duration = Duration::from_secs(60);
const STDOUT_CAP: usize = 64 * 1024;
const STDERR_RETAIN: usize = 4 * 1024;
const POLL_SLICE: Duration = Duration::from_millis(25);
const DRAIN_QUANTUM: usize = 8;
const THREAD_NAME: &str = "orchbee-discovery-job";

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct JobId(pub(crate) [u8; 16]);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Stage {
    Probe,
    List,
}

/// The lines that the uncommitted changes of a checkout add and remove.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct LineChanges {
    pub(crate) added: u32,
    pub(crate) removed: u32,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum JobOutcome {
    StatusCompleted {
        status: Vec<u8>,
        stderr: Vec<u8>,
    },
    /// The status of a counted job, with the lines its checkout's uncommitted changes add and
    /// remove, or `None` when they could not be counted.
    StatusWithChangesCompleted {
        status: Vec<u8>,
        stderr: Vec<u8>,
        changes: Option<LineChanges>,
    },
    /// What removing the checkout would discard.
    RemovalFactsCompleted(orchbee_capability_node_protocol::WorktreeRemovalFacts),
    /// The status of each worktree that the folder asked about holds.
    FolderStatusCompleted(Vec<orchbee_capability_node_protocol::WorktreeMemberStatus>),
    /// The bytes of the repositories found, which are read in parts.
    SurveyCompleted(Arc<[u8]>),
    SourceCompleted {
        common_dir: Vec<u8>,
        source_checkout: Vec<u8>,
        listing: Vec<u8>,
        stderr: Vec<u8>,
    },
    Completed {
        common_dir: Vec<u8>,
        listing: Vec<u8>,
        stderr: Vec<u8>,
    },
    GitFailed {
        stage: Stage,
        status: Option<i32>,
        stderr: Vec<u8>,
    },
    SpawnUnavailable {
        stage: Stage,
    },
    SpawnFailed {
        stage: Stage,
    },
    TooLarge {
        stage: Stage,
    },
    Timeout,
    Cancelled,
    OwnerIo {
        stage: Option<Stage>,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum StartOutcome {
    Accepted,
    Busy,
    Dead,
    InvalidDirectory,
    SpawnFailed,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PollOutcome {
    Pending,
    Completed(JobOutcome),
    PhysicalUnknown,
    Unknown,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum CancelOutcome {
    Registered,
    AlreadyTerminal(JobOutcome),
    PhysicalUnknown,
    Unknown,
}

struct CommandSpec {
    git_context: Option<(std::path::PathBuf, bool)>,
    program: Program,
    args: Vec<OsString>,
}

enum Program {
    /// Git for a read, chosen by the platform adapter while the owner prepares the command.
    GitRead,
    #[cfg(test)]
    Exact(OsString),
}

impl CommandSpec {
    fn prepare(&self) -> io::Result<Command> {
        let mut command = match &self.program {
            Program::GitRead => orchbee_git_process::ReadGit::find().command(),
            #[cfg(test)]
            Program::Exact(program) => Command::new(program),
        };
        if let Some((path, trust)) = &self.git_context {
            let invalid = || io::Error::new(io::ErrorKind::InvalidInput, "invalid Git repository");
            let canonical = crate::git_repository::canonical_path(path).map_err(|()| invalid())?;
            crate::git_repository::configure(&mut command, Path::new(canonical.as_str()), *trust)
                .map_err(|()| invalid())?;
            command.args(["--no-optional-locks", "-C", canonical.as_str()]);
        }
        command
            .args(&self.args)
            .env("GIT_TERMINAL_PROMPT", "0")
            .stdin(Stdio::null());
        Ok(command)
    }

    fn spawn(mut command: Command) -> Result<SpawnedChild, SpawnFailure> {
        #[cfg(unix)]
        {
            let mut child = command
                // What Git starts, such as a filter, can be ended with it.
                .process_group(0)
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()?;
            let out = child.stdout.take();
            let err = child.stderr.take();
            Ok(SpawnedChild { child, out, err })
        }
        #[cfg(windows)]
        {
            let (out, stdout) = ChildOutputReader::pipe()?;
            let (err, stderr) = ChildOutputReader::pipe()?;
            command.stdout(stdout).stderr(stderr);
            let child = orchbee_git_process::start(command).map_err(|failure| SpawnFailure {
                error: failure.error,
                created: failure.created,
            })?;
            Ok(SpawnedChild {
                child,
                out: Some(out),
                err: Some(err),
            })
        }
    }
}

struct SpawnFailure {
    error: io::Error,
    created: bool,
}

impl From<io::Error> for SpawnFailure {
    fn from(error: io::Error) -> Self {
        Self {
            error,
            created: false,
        }
    }
}

struct SpawnedChild {
    child: Child,
    out: Option<ChildStdout>,
    err: Option<ChildStderr>,
}

/// A Git read in the checkout or the repository at `at`. It leaves alone the file system monitor,
/// which would start a daemon, and the untracked cache.
fn read_command(at: &Path, args: impl IntoIterator<Item = impl Into<OsString>>) -> CommandSpec {
    let settings = [
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.untrackedCache=false",
    ];
    CommandSpec {
        git_context: Some((at.to_owned(), false)),
        program: Program::GitRead,
        args: settings
            .into_iter()
            .map(OsString::from)
            .chain(args.into_iter().map(Into::into))
            .collect(),
    }
}

struct JobCommands {
    /// The probe prints the checkout root on a second line after the common directory.
    source: bool,
    probe: CommandSpec,
    list: Option<CommandSpec>,
    /// After the listing of the repository's checkouts, read what removing one would discard.
    removal: Option<removal::Removal>,
    test_hooks: Option<TestHooks>,
}

struct TestHooks {
    faults: Faults,
    witness: Arc<Mutex<JobWitness>>,
    #[cfg(all(test, windows))]
    after_spawn: Option<AfterSpawnBarrier>,
}

#[cfg(all(test, windows))]
struct AfterSpawnBarrier {
    reached: std::sync::mpsc::SyncSender<()>,
    release: std::sync::mpsc::Receiver<()>,
}

#[derive(Clone, Copy, Default)]
struct Faults {
    nonblock: bool,
    drain: bool,
    tail: bool,
    #[cfg(test)]
    cancel_after_prepare: bool,
}

#[derive(Default)]
struct JobWitness {
    spawned: Vec<u32>,
    // (fd number, identity of the pipe behind it) — survives fd reuse.
    #[cfg(unix)]
    pipe_ends: Vec<(i32, String)>,
    reaped: Vec<u32>,
}

fn git_commands(directory: &Path) -> JobCommands {
    let directory: OsString = directory.as_os_str().to_owned();
    JobCommands {
        source: false,
        probe: CommandSpec {
            git_context: None,
            program: Program::GitRead,
            args: vec![
                "--no-optional-locks".into(),
                "-C".into(),
                directory.clone(),
                "rev-parse".into(),
                "--path-format=absolute".into(),
                "--git-common-dir".into(),
            ],
        },
        list: Some(CommandSpec {
            git_context: None,
            program: Program::GitRead,
            args: vec![
                "--no-optional-locks".into(),
                "-C".into(),
                directory,
                "worktree".into(),
                "list".into(),
                "--porcelain".into(),
                "-z".into(),
            ],
        }),
        removal: None,
        test_hooks: None,
    }
}

fn source_commands(directory: &Path, trust: bool) -> JobCommands {
    let git = |args: &[&str]| CommandSpec {
        git_context: Some((directory.to_owned(), trust)),
        program: Program::GitRead,
        args: args.iter().map(OsString::from).collect(),
    };
    // One Git start answers both questions: every start pays for process creation.
    JobCommands {
        probe: git(&[
            "rev-parse",
            "--path-format=absolute",
            "--git-common-dir",
            "--show-toplevel",
        ]),
        source: true,
        list: Some(git(&["worktree", "list", "--porcelain", "-z"])),
        removal: None,
        test_hooks: None,
    }
}

/// The job that reads what removing a checkout would discard, after the listing of the checkouts in
/// `repository`.
fn removal_commands(
    directory: &Path,
    repository: &Path,
    base: Option<orchbee_capability_node_protocol::GitReference>,
) -> JobCommands {
    let list = ["worktree", "list", "--porcelain", "-z"];
    JobCommands {
        source: false,
        probe: CommandSpec {
            git_context: Some((repository.to_owned(), false)),
            program: Program::GitRead,
            args: list.into_iter().map(OsString::from).collect(),
        },
        list: None,
        removal: Some(removal::Removal::new(directory, repository, base)),
        test_hooks: None,
    }
}

struct OwnerReport {
    outcome: JobOutcome,
    child_reaped: bool,
    pipes_closed: bool,
    /// The commands whose settlement failed, kept so a later look can still prove they ended; none
    /// where one is out of reach.
    unsettled: Vec<Child>,
}

struct Physical {
    job_id: JobId,
    cancel: Arc<AtomicBool>,
    join: JoinHandle<OwnerReport>,
}

struct Receipt {
    job_id: JobId,
    outcome: JobOutcome,
    expires: Instant,
}

/// A job with a command that could not be proven ended. The slot admits no new job until a later
/// look at the retained commands proves they ended, which publishes the job's outcome as its
/// receipt; a panicked owner retains no command, and its slot stays dead.
struct Dead {
    job_id: JobId,
    unsettled: Option<(Vec<Child>, JobOutcome)>,
}

struct SlotInner {
    physical: Option<Physical>,
    dead: Option<Dead>,
    receipt: Option<Receipt>,
}

pub(crate) struct WorktreeDiscoverySlot {
    inner: Mutex<SlotInner>,
    /// What Git last said of the checkouts whose status was asked for.
    checkouts: Arc<checkouts::Checkouts>,
}

impl WorktreeDiscoverySlot {
    pub(crate) fn new() -> Self {
        Self {
            inner: Mutex::new(SlotInner {
                physical: None,
                dead: None,
                receipt: None,
            }),
            checkouts: Arc::default(),
        }
    }

    pub(crate) fn start(&self, job_id: JobId, directory: &Path) -> StartOutcome {
        self.start_with(job_id, directory, JOB_TTL, git_commands(directory))
    }

    pub(crate) fn start_source(
        &self,
        job_id: JobId,
        directory: &Path,
        trust: bool,
    ) -> StartOutcome {
        if !orchbee_git_process::is_admissible_path(directory) {
            return StartOutcome::InvalidDirectory;
        }
        self.start_with(
            job_id,
            directory,
            JOB_TTL,
            source_commands(directory, trust),
        )
    }

    pub(crate) fn start_status(&self, job_id: JobId, directory: &Path) -> StartOutcome {
        self.start_question(job_id, directory, false)
    }

    pub(crate) fn start_status_with_changes(
        &self,
        job_id: JobId,
        directory: &Path,
    ) -> StartOutcome {
        self.start_question(job_id, directory, true)
    }

    fn start_question(&self, job_id: JobId, directory: &Path, counted: bool) -> StartOutcome {
        if !orchbee_git_process::is_admissible_path(directory) {
            return StartOutcome::InvalidDirectory;
        }
        let question = status::Question::new(directory, counted, &self.checkouts);
        self.start_job(job_id, directory, JOB_TTL, move |cancel, deadline| {
            question.answer(cancel, deadline)
        })
    }

    pub(crate) fn start_folder_status(
        &self,
        job_id: JobId,
        folder: &Path,
        directory: &Path,
        counted: bool,
    ) -> StartOutcome {
        if ![folder, directory]
            .into_iter()
            .all(orchbee_git_process::is_admissible_path)
        {
            return StartOutcome::InvalidDirectory;
        }
        let status = folder::FolderStatus::new(folder, directory, counted, &self.checkouts);
        self.start_job(job_id, directory, JOB_TTL, move |cancel, deadline| {
            status.answer(cancel, deadline)
        })
    }

    pub(crate) fn start_survey(
        &self,
        job_id: JobId,
        scope: orchbee_capability_node_protocol::WorktreeSurveyScope,
    ) -> StartOutcome {
        self.start_owner(job_id, JOB_TTL, move |cancel, deadline| {
            survey::run(&scope, cancel, deadline)
        })
    }

    pub(crate) fn start_removal_facts(
        &self,
        job_id: JobId,
        directory: &Path,
        repository: &Path,
        base: Option<orchbee_capability_node_protocol::GitReference>,
    ) -> StartOutcome {
        if ![directory, repository]
            .into_iter()
            .all(orchbee_git_process::is_admissible_path)
        {
            return StartOutcome::InvalidDirectory;
        }
        let commands = removal_commands(directory, repository, base);
        self.start_with(job_id, directory, JOB_TTL, commands)
    }

    fn start_with(
        &self,
        job_id: JobId,
        directory: &Path,
        ttl: Duration,
        commands: JobCommands,
    ) -> StartOutcome {
        self.start_job(job_id, directory, ttl, move |cancel, deadline| {
            run_owner(commands, cancel, deadline)
        })
    }

    fn start_job(
        &self,
        job_id: JobId,
        directory: &Path,
        ttl: Duration,
        job: impl FnOnce(&AtomicBool, Instant) -> OwnerReport + Send + 'static,
    ) -> StartOutcome {
        if directory.as_os_str().is_empty()
            || !directory.is_absolute()
            || directory.as_os_str().as_encoded_bytes().contains(&0)
        {
            return StartOutcome::InvalidDirectory;
        }
        self.start_owner(job_id, ttl, job)
    }

    /// Runs `job` as the slot's job, unless one still runs.
    fn start_owner(
        &self,
        job_id: JobId,
        ttl: Duration,
        job: impl FnOnce(&AtomicBool, Instant) -> OwnerReport + Send + 'static,
    ) -> StartOutcome {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        settle(&mut inner);
        purge_expired_receipt(&mut inner);
        if inner.dead.is_some() {
            return StartOutcome::Dead;
        }
        if inner.physical.is_some() {
            return StartOutcome::Busy;
        }
        let cancel = Arc::new(AtomicBool::new(false));
        let deadline = Instant::now() + ttl;
        let thread_cancel = Arc::clone(&cancel);
        let spawned = thread::Builder::new()
            .name(THREAD_NAME.into())
            .spawn(move || job(&thread_cancel, deadline));
        match spawned {
            Err(_error) => StartOutcome::SpawnFailed,
            Ok(join) => {
                inner.receipt = None;
                inner.physical = Some(Physical {
                    job_id,
                    cancel,
                    join,
                });
                StartOutcome::Accepted
            }
        }
    }

    pub(crate) fn poll(&self, job_id: JobId) -> PollOutcome {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        settle(&mut inner);
        purge_expired_receipt(&mut inner);
        if let Some(receipt) = &inner.receipt
            && receipt.job_id == job_id
        {
            return PollOutcome::Completed(receipt.outcome.clone());
        }
        if let Some(physical) = &inner.physical
            && physical.job_id == job_id
        {
            return PollOutcome::Pending;
        }
        if inner
            .dead
            .as_ref()
            .is_some_and(|dead| dead.job_id == job_id)
        {
            return PollOutcome::PhysicalUnknown;
        }
        PollOutcome::Unknown
    }

    pub(crate) fn cancel(&self, job_id: JobId) -> CancelOutcome {
        let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        settle(&mut inner);
        purge_expired_receipt(&mut inner);
        if let Some(physical) = &inner.physical
            && physical.job_id == job_id
        {
            physical.cancel.store(true, Ordering::Relaxed);
            return CancelOutcome::Registered;
        }
        if let Some(receipt) = &inner.receipt
            && receipt.job_id == job_id
        {
            return CancelOutcome::AlreadyTerminal(receipt.outcome.clone());
        }
        if inner
            .dead
            .as_ref()
            .is_some_and(|dead| dead.job_id == job_id)
        {
            return CancelOutcome::PhysicalUnknown;
        }
        CancelOutcome::Unknown
    }

    /// Signals the running owner without waiting for it.
    pub(crate) fn request_stop(&self) {
        let inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(physical) = &inner.physical {
            physical.cancel.store(true, Ordering::Relaxed);
        }
    }

    /// Requests stop, then proves the owned child and pipes are settled before the deadline.
    /// `TimedOut` leaves the stop requested and pending. A command whose earlier cleanup failed is
    /// looked at again until the deadline, so a stop succeeds once it has ended after all.
    pub(crate) fn stop_before(&self, deadline: Instant) -> io::Result<()> {
        loop {
            let unsettled = {
                let mut inner = self.inner.lock().unwrap_or_else(|e| e.into_inner());
                settle(&mut inner);
                if let Some(physical) = &inner.physical {
                    physical.cancel.store(true, Ordering::Relaxed);
                    false
                } else if let Some(dead) = &inner.dead {
                    // Without the command there is nothing left to look at.
                    if dead.unsettled.is_none() {
                        return Err(cleanup_unknown());
                    }
                    true
                } else {
                    return Ok(());
                }
            };
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err(if unsettled {
                    cleanup_unknown()
                } else {
                    io::ErrorKind::TimedOut.into()
                });
            }
            thread::sleep(remaining.min(POLL_SLICE));
        }
    }
}

impl Drop for WorktreeDiscoverySlot {
    fn drop(&mut self) {
        // The bounded `stop_before` owns completion. Drop only requests stop and joins an
        // owner that has already finished; an unfinished owner is never waited for here.
        let inner = self.inner.get_mut().unwrap_or_else(|e| e.into_inner());
        settle(inner);
        if let Some(physical) = &inner.physical {
            physical.cancel.store(true, Ordering::Relaxed);
        }
    }
}

fn cleanup_unknown() -> io::Error {
    io::Error::other("discovery child cleanup is unknown")
}

fn settle(inner: &mut SlotInner) {
    // Retained commands that have ended since their cleanup failed settle their job after all.
    let ended = inner
        .dead
        .as_mut()
        .and_then(|dead| dead.unsettled.as_mut())
        .is_some_and(|(children, _)| {
            children.retain_mut(|child| !matches!(child.try_wait(), Ok(Some(_))));
            children.is_empty()
        });
    if ended
        && let Some(Dead {
            job_id,
            unsettled: Some((_, outcome)),
        }) = inner.dead.take()
    {
        inner.receipt = Some(Receipt {
            job_id,
            outcome,
            expires: Instant::now() + RECEIPT_TTL,
        });
    }
    let Some(physical) = &inner.physical else {
        return;
    };
    if !physical.join.is_finished() {
        return;
    }
    let physical = inner.physical.take().expect("physical checked above");
    let job_id = physical.job_id;
    match physical.join.join() {
        Ok(report) if report.child_reaped && report.pipes_closed => {
            inner.receipt = Some(Receipt {
                job_id,
                outcome: report.outcome,
                expires: Instant::now() + RECEIPT_TTL,
            });
        }
        Ok(report) => {
            inner.dead = Some(Dead {
                job_id,
                unsettled: (!report.unsettled.is_empty())
                    .then_some((report.unsettled, report.outcome)),
            });
        }
        Err(_panic) => {
            inner.dead = Some(Dead {
                job_id,
                unsettled: None,
            });
        }
    }
}

fn purge_expired_receipt(inner: &mut SlotInner) {
    if let Some(receipt) = &inner.receipt
        && Instant::now() >= receipt.expires
    {
        inner.receipt = None;
    }
}

enum StageEnd {
    Exited {
        status_code: Option<i32>,
        stdout: Vec<u8>,
    },
    Terminated {
        outcome: JobOutcome,
        reaped: bool,
        unsettled: Option<Child>,
    },
}

fn run_owner(commands: JobCommands, cancel: &AtomicBool, deadline: Instant) -> OwnerReport {
    let hooks = commands.test_hooks.as_ref();
    let mut room = STDOUT_CAP;
    let mut stderr = Vec::new();
    let mut probe_stdout: Option<Vec<u8>> = None;
    let mut list_stdout: Option<Vec<u8>> = None;
    for (stage, spec) in [
        (Stage::Probe, Some(&commands.probe)),
        (Stage::List, commands.list.as_ref()),
    ] {
        let Some(spec) = spec else { continue };
        let mut output = StageOutput {
            room: &mut room,
            stderr: &mut stderr,
        };
        match run_stage(spec, stage, cancel, deadline, &mut output, hooks) {
            StageRun::Exited {
                status_code: Some(0),
                stdout,
            } => match stage {
                Stage::Probe => probe_stdout = Some(stdout),
                Stage::List => list_stdout = Some(stdout),
            },
            StageRun::Exited { status_code, .. } => {
                return owner_report(JobOutcome::GitFailed {
                    stage,
                    status: status_code,
                    stderr,
                });
            }
            StageRun::Ended(report) => return report,
        }
    }
    if let Some(removal) = &commands.removal {
        let listing = probe_stdout.unwrap_or_default();
        return removal::run(removal, &listing, cancel, deadline, hooks);
    }
    if commands.source {
        let (common_dir, source_checkout) = split_source(probe_stdout.unwrap_or_default());
        return owner_report(JobOutcome::SourceCompleted {
            common_dir,
            source_checkout,
            listing: list_stdout.unwrap_or_default(),
            stderr,
        });
    }
    owner_report(JobOutcome::Completed {
        common_dir: probe_stdout.unwrap_or_default(),
        listing: list_stdout.unwrap_or_default(),
        stderr,
    })
}

/// Splits the probe after its first line feed, which each part keeps. Output without a second
/// line leaves the checkout empty, which the Server rejects as a malformed listing.
fn split_source(mut stdout: Vec<u8>) -> (Vec<u8>, Vec<u8>) {
    let checkout = stdout
        .iter()
        .position(|byte| *byte == b'\n')
        .map(|end| stdout.split_off(end + 1))
        .unwrap_or_default();
    (stdout, checkout)
}

fn owner_report(outcome: JobOutcome) -> OwnerReport {
    OwnerReport {
        outcome,
        child_reaped: true,
        pipes_closed: true,
        unsettled: Vec::new(),
    }
}

/// How one Git start of a job ended.
enum StageRun {
    Exited {
        status_code: Option<i32>,
        stdout: Vec<u8>,
    },
    /// The start ended the job with this report, its child ended or retained.
    Ended(OwnerReport),
}

/// The output that one or more starts share: the bytes of standard output they may still write and
/// the retained error output.
struct StageOutput<'a> {
    room: &'a mut usize,
    stderr: &'a mut Vec<u8>,
}

/// Prepares and starts one Git command and drains it until it exits or the job must end.
fn run_stage(
    spec: &CommandSpec,
    stage: Stage,
    cancel: &AtomicBool,
    deadline: Instant,
    output: &mut StageOutput<'_>,
    hooks: Option<&TestHooks>,
) -> StageRun {
    if cancel.load(Ordering::Relaxed) {
        return StageRun::Ended(owner_report(JobOutcome::Cancelled));
    }
    if Instant::now() >= deadline {
        return StageRun::Ended(owner_report(JobOutcome::Timeout));
    }
    let prepared = spec.prepare().map_err(SpawnFailure::from);
    #[cfg(test)]
    if hooks.is_some_and(|hooks| hooks.faults.cancel_after_prepare) {
        cancel.store(true, Ordering::Relaxed);
    }
    // Preparation can touch the filesystem. The task retains ownership, and
    // cancellation/expiry observed afterward must not start a Git child.
    if cancel.load(Ordering::Relaxed) {
        return StageRun::Ended(owner_report(JobOutcome::Cancelled));
    }
    if Instant::now() >= deadline {
        return StageRun::Ended(owner_report(JobOutcome::Timeout));
    }
    let child = match prepared.and_then(CommandSpec::spawn) {
        Err(failure) if failure.created => {
            return StageRun::Ended(OwnerReport {
                outcome: JobOutcome::OwnerIo { stage: Some(stage) },
                child_reaped: false,
                pipes_closed: true,
                unsettled: Vec::new(),
            });
        }
        Err(failure) if failure.error.kind() == io::ErrorKind::NotFound => {
            return StageRun::Ended(owner_report(JobOutcome::SpawnUnavailable { stage }));
        }
        Err(_error) => return StageRun::Ended(owner_report(JobOutcome::SpawnFailed { stage })),
        Ok(child) => child,
    };
    let mut stage_stdout = Vec::new();
    let mut ctx = StageCtx {
        stage,
        cancel,
        deadline,
        room: output.room,
        stdout: &mut stage_stdout,
        stderr: output.stderr,
        hooks,
    };
    match drain_child(child, &mut ctx) {
        StageEnd::Exited {
            status_code,
            stdout,
        } => StageRun::Exited {
            status_code,
            stdout,
        },
        StageEnd::Terminated {
            outcome,
            reaped,
            unsettled,
        } => StageRun::Ended(OwnerReport {
            outcome,
            child_reaped: reaped,
            pipes_closed: true,
            unsettled: unsettled.into_iter().collect(),
        }),
    }
}

fn witness_record(hooks: Option<&TestHooks>, record: impl FnOnce(&mut JobWitness)) {
    if let Some(hooks) = hooks {
        let mut witness = hooks
            .witness
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        record(&mut witness);
    }
}

/// The device and inode of the object an open descriptor names, read through `/dev/fd`, which
/// Linux and macOS both provide; `None` once the descriptor is closed.
#[cfg(unix)]
fn descriptor_identity(fd: i32) -> Option<String> {
    use std::os::unix::fs::MetadataExt;
    let status = std::fs::metadata(format!("/dev/fd/{fd}")).ok()?;
    Some(format!("{}:{}", status.dev(), status.ino()))
}

fn set_nonblocking(file: &dyn AsLocalIo, hooks: Option<&TestHooks>) -> io::Result<()> {
    if hooks.is_some_and(|hooks| hooks.faults.nonblock) {
        return Err(io::Error::other("injected nonblocking-setup fault"));
    }
    #[cfg(unix)]
    {
        use nix::fcntl::{FcntlArg, OFlag, fcntl};
        let flags = fcntl(file.as_local_io(), FcntlArg::F_GETFL)
            .map(|flags| OFlag::from_bits_truncate(flags) | OFlag::O_NONBLOCK)
            .map_err(io::Error::from)?;
        fcntl(file.as_local_io(), FcntlArg::F_SETFL(flags)).map_err(io::Error::from)?;
    }
    #[cfg(windows)]
    let _ = file;
    Ok(())
}

struct StageCtx<'a> {
    stage: Stage,
    cancel: &'a AtomicBool,
    deadline: Instant,
    room: &'a mut usize,
    stdout: &'a mut Vec<u8>,
    stderr: &'a mut Vec<u8>,
    hooks: Option<&'a TestHooks>,
}

impl StageCtx<'_> {
    fn faults(&self) -> Faults {
        self.hooks
            .map_or_else(Faults::default, |hooks| hooks.faults)
    }
}

fn drain_child(spawned: SpawnedChild, ctx: &mut StageCtx<'_>) -> StageEnd {
    let SpawnedChild {
        mut child,
        mut out,
        mut err,
    } = spawned;
    let stage = ctx.stage;
    let cancel = ctx.cancel;
    let deadline = ctx.deadline;
    let hooks = ctx.hooks;
    let faults = ctx.faults();
    witness_record(hooks, |witness| {
        witness.spawned.push(child.id());
        #[cfg(unix)]
        for file in [
            out.as_ref().map(|file| file as &dyn AsLocalIo),
            err.as_ref().map(|file| file as &dyn AsLocalIo),
        ]
        .into_iter()
        .flatten()
        {
            let fd = file.as_local_io().as_raw_fd();
            witness
                .pipe_ends
                .push((fd, descriptor_identity(fd).unwrap_or_default()));
        }
    });
    #[cfg(all(test, windows))]
    if let Some(barrier) = hooks.and_then(|hooks| hooks.after_spawn.as_ref())
        && barrier.reached.send(()).is_ok()
    {
        let _ = barrier.release.recv();
    }
    let setup_failed = [
        out.as_ref().map(|file| file as &dyn AsLocalIo),
        err.as_ref().map(|file| file as &dyn AsLocalIo),
    ]
    .into_iter()
    .flatten()
    .any(|file| set_nonblocking(file, hooks).is_err());
    if setup_failed {
        return kill_reap(
            child,
            out.take(),
            err.take(),
            JobOutcome::OwnerIo { stage: Some(stage) },
            hooks,
        );
    }
    let mut buffer = [0u8; 8192];
    loop {
        if cancel.load(Ordering::Relaxed) {
            return kill_reap(child, out.take(), err.take(), JobOutcome::Cancelled, hooks);
        }
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return kill_reap(child, out.take(), err.take(), JobOutcome::Timeout, hooks);
        }
        let timeout = match PollTimeout::try_from(remaining.min(POLL_SLICE).as_millis() + 1) {
            Ok(timeout) => timeout,
            Err(_error) => {
                return kill_reap(
                    child,
                    out.take(),
                    err.take(),
                    JobOutcome::OwnerIo { stage: Some(stage) },
                    hooks,
                );
            }
        };
        let mut descriptors = Vec::with_capacity(2);
        if let Some(file) = &out {
            descriptors.push(PollFd::new(file.as_local_io(), PollFlags::POLLIN));
        }
        if let Some(file) = &err {
            descriptors.push(PollFd::new(file.as_local_io(), PollFlags::POLLIN));
        }
        if !descriptors.is_empty() {
            match poll(&mut descriptors, timeout) {
                Ok(_) => {}
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(_error) => {
                    return kill_reap(
                        child,
                        out.take(),
                        err.take(),
                        JobOutcome::OwnerIo { stage: Some(stage) },
                        hooks,
                    );
                }
            }
        }
        let out_events = descriptors
            .first()
            .and_then(|fd| fd.revents())
            .unwrap_or_else(PollFlags::empty);
        let err_index = usize::from(out.is_some());
        let err_events = descriptors
            .get(err_index)
            .and_then(|fd| fd.revents())
            .unwrap_or_else(PollFlags::empty);
        drop(descriptors);
        if let Some(file) = &mut out
            && out_events.intersects(PollFlags::POLLIN | PollFlags::POLLHUP | PollFlags::POLLERR)
        {
            match drain_fd(file, &mut buffer, ctx.room, ctx.stdout, faults.drain) {
                Ok(DrainResult::Overflow) => {
                    return kill_reap(
                        child,
                        out.take(),
                        err.take(),
                        JobOutcome::TooLarge { stage },
                        hooks,
                    );
                }
                Ok(DrainResult::Eof) => {
                    out = None;
                }
                Ok(DrainResult::Idle | DrainResult::Limited) => {}
                Err(_error) => {
                    return kill_reap(
                        child,
                        out.take(),
                        err.take(),
                        JobOutcome::OwnerIo { stage: Some(stage) },
                        hooks,
                    );
                }
            }
        }
        if let Some(file) = &mut err
            && err_events.intersects(PollFlags::POLLIN | PollFlags::POLLHUP | PollFlags::POLLERR)
        {
            match drain_stderr(file, &mut buffer, ctx.stderr, faults.drain) {
                Ok(DrainResult::Eof) => {
                    err = None;
                }
                Ok(DrainResult::Idle | DrainResult::Limited | DrainResult::Overflow) => {}
                Err(_error) => {
                    return kill_reap(
                        child,
                        out.take(),
                        err.take(),
                        JobOutcome::OwnerIo { stage: Some(stage) },
                        hooks,
                    );
                }
            }
        }
        match child.try_wait() {
            Err(_error) => {
                return kill_reap(
                    child,
                    out.take(),
                    err.take(),
                    JobOutcome::OwnerIo { stage: Some(stage) },
                    hooks,
                );
            }
            Ok(Some(status)) => {
                witness_record(hooks, |witness| witness.reaped.push(child.id()));
                return drain_tail(status.code(), out.take(), err.take(), ctx);
            }
            Ok(None) => {}
        }
        if out.is_none() && err.is_none() {
            // Both pipes at EOF but try_wait saw no exit yet; loop back
            // so try_wait is re-observed instead of blocking on pipes.
            #[cfg(unix)]
            thread::sleep(POLL_SLICE);
            // Windows wakes at the root's exit instead of sleeping a whole slice.
            #[cfg(windows)]
            if child.wait_root_exit(remaining.min(POLL_SLICE)).is_err() {
                return kill_reap(
                    child,
                    out.take(),
                    err.take(),
                    JobOutcome::OwnerIo { stage: Some(stage) },
                    hooks,
                );
            }
        }
    }
}

// The child is already reaped. Drain only what is still buffered: a
// WouldBlock closes that end because all pre-exit output is already in
// the pipe. Unix does not wait for descendant-held writers; Windows has
// already settled the owned Job. Each turn is quantum-bounded and honors
// cancellation and the shared deadline.
fn drain_tail(
    status_code: Option<i32>,
    mut out: Option<ChildStdout>,
    mut err: Option<ChildStderr>,
    ctx: &mut StageCtx<'_>,
) -> StageEnd {
    let stage = ctx.stage;
    let cancel = ctx.cancel;
    let deadline = ctx.deadline;
    let faults = ctx.faults();
    let mut buffer = [0u8; 8192];
    loop {
        if cancel.load(Ordering::Relaxed) {
            return detached(JobOutcome::Cancelled, out, err);
        }
        if deadline.saturating_duration_since(Instant::now()).is_zero() {
            return detached(JobOutcome::Timeout, out, err);
        }
        if let Some(file) = &mut out {
            match drain_fd(file, &mut buffer, ctx.room, ctx.stdout, faults.tail) {
                Ok(DrainResult::Overflow) => {
                    return detached(JobOutcome::TooLarge { stage }, out, err);
                }
                Ok(DrainResult::Eof | DrainResult::Idle) => {
                    out = None;
                }
                Ok(DrainResult::Limited) => {}
                Err(_error) => {
                    return detached(JobOutcome::OwnerIo { stage: Some(stage) }, out, err);
                }
            }
        }
        if let Some(file) = &mut err {
            match drain_stderr(file, &mut buffer, ctx.stderr, faults.tail) {
                Ok(DrainResult::Eof | DrainResult::Idle) => {
                    err = None;
                }
                Ok(DrainResult::Limited | DrainResult::Overflow) => {}
                Err(_error) => {
                    return detached(JobOutcome::OwnerIo { stage: Some(stage) }, out, err);
                }
            }
        }
        if out.is_none() && err.is_none() {
            return StageEnd::Exited {
                status_code,
                stdout: std::mem::take(ctx.stdout),
            };
        }
    }
}

fn detached(outcome: JobOutcome, out: Option<ChildStdout>, err: Option<ChildStderr>) -> StageEnd {
    drop(out);
    drop(err);
    StageEnd::Terminated {
        outcome,
        reaped: true,
        unsettled: None,
    }
}

enum DrainResult {
    Idle,
    Limited,
    Eof,
    Overflow,
}

fn drain_fd(
    file: &mut impl Read,
    buffer: &mut [u8],
    room: &mut usize,
    retained: &mut Vec<u8>,
    inject_error: bool,
) -> io::Result<DrainResult> {
    if inject_error {
        return Err(io::Error::other("injected drain fault"));
    }
    let mut budget = DRAIN_QUANTUM;
    loop {
        if budget == 0 {
            return Ok(DrainResult::Limited);
        }
        budget -= 1;
        match file.read(buffer) {
            Ok(0) => return Ok(DrainResult::Eof),
            Ok(read) => {
                let Some(left) = room.checked_sub(read) else {
                    return Ok(DrainResult::Overflow);
                };
                *room = left;
                retained.extend_from_slice(&buffer[..read]);
            }
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                return Ok(DrainResult::Idle);
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        }
    }
}

fn drain_stderr(
    file: &mut impl Read,
    buffer: &mut [u8],
    retained: &mut Vec<u8>,
    inject_error: bool,
) -> io::Result<DrainResult> {
    if inject_error {
        return Err(io::Error::other("injected drain fault"));
    }
    let mut budget = DRAIN_QUANTUM;
    loop {
        if budget == 0 {
            return Ok(DrainResult::Limited);
        }
        budget -= 1;
        match file.read(buffer) {
            Ok(0) => return Ok(DrainResult::Eof),
            Ok(read) => {
                let remaining = STDERR_RETAIN.saturating_sub(retained.len());
                if remaining > 0 {
                    let keep = read.min(remaining);
                    retained.extend_from_slice(&buffer[..keep]);
                }
            }
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                return Ok(DrainResult::Idle);
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error),
        }
    }
}

fn kill_reap(
    mut child: Child,
    out: Option<ChildStdout>,
    err: Option<ChildStderr>,
    outcome: JobOutcome,
    hooks: Option<&TestHooks>,
) -> StageEnd {
    #[cfg(unix)]
    let reaped = {
        use nix::{
            sys::signal::{Signal, killpg},
            unistd::Pid,
        };
        // The group is the child's as long as nobody reaped the child.
        let _ = killpg(Pid::from_raw(child.id().cast_signed()), Signal::SIGKILL);
        let _ = child.kill();
        child.wait().is_ok()
    };
    #[cfg(windows)]
    let reaped = child.settle().is_ok();
    if reaped {
        witness_record(hooks, |witness| witness.reaped.push(child.id()));
    }
    drop(out);
    drop(err);
    StageEnd::Terminated {
        outcome,
        reaped,
        unsettled: (!reaped).then_some(child),
    }
}

#[cfg(test)]
mod tests;
