//! Has every Antigravity of a terminal hand over what it knows of its account's limits, so that nobody
//! has to be asked for them.
//!
//! In a [`Shell`] of a terminal `agy` is a program of Orchbee's: a copy of the `orchbee-files` beside
//! this Worker, which starts Antigravity and names settings to it for that one run. This module lays
//! the copy down and gives the shell what it defines `agy` by, only where the name stands for
//! Antigravity itself and not for a function, an alias or a script of the person's. Nothing is
//! written into their files.
//!
//! No terminal waits long or fails for the copy. Without it `agy` is what it is outside Orchbee.
use crate::bounded_helper::HelperPool;
use orchbee_local_runtime::{Cohort, DataRoot, PrivateCache, current_executable};
use orchbee_terminal_protocol::LaunchEnvironmentEntry;
use std::{
    env,
    fs::{self, File, Metadata},
    io,
    path::Path,
    process::{Command, Stdio},
    sync::atomic::{AtomicUsize, Ordering},
    thread,
    time::Duration,
};

#[cfg(unix)]
mod posix;
#[cfg(all(test, unix))]
mod tests;
#[cfg(windows)]
mod windows;
#[cfg(unix)]
use self::posix as platform;
#[cfg(windows)]
use self::windows as platform;
#[cfg(windows)]
pub(crate) use self::windows::cmd::{DEFINE as DEFINE_IN_CMD, define_in_cmd};

/// A shell that can have `agy`, by how it gets it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Shell {
    /// One that the Host gives its managed startup, which defines `agy` after the person's own.
    Managed,
    /// bash on Windows, which takes a function from its environment.
    #[cfg(windows)]
    Bash,
    /// cmd, whose console gets an alias [once it runs](define_in_cmd).
    #[cfg(windows)]
    Cmd,
}

/// How long the start of a terminal waits for the copy at most.
const DEADLINE: Duration = Duration::from_millis(500);
/// Starts that wait for a file system that does not answer; further ones go on without the copy.
static STARTS: HelperPool = HelperPool::new(2);
/// How often, and how far apart, the copy is tried while another process holds it.
const TRIES: usize = 10;
const GAP: Duration = Duration::from_millis(20);
/// Some file systems keep the time of a file in steps of this.
const TIME_STEP: Duration = Duration::from_secs(2);
/// Copies that did not run. None does in a home folder without execution, so after some of them no
/// terminal waits for another one.
static FAILED: AtomicUsize = AtomicUsize::new(0);
const FAILURES: usize = 3;

/// Names the copy in the environment that `shell` starts with, or nothing without one. What is
/// inherited counts for nothing: it may be of another Orchbee.
pub(crate) fn settle(environment: &mut Vec<LaunchEnvironmentEntry>, shell: Option<Shell>) {
    let program = || {
        STARTS
            .run("antigravity-limits", DEADLINE, program)
            .flatten()
    };
    let named = shell.and_then(|shell| Some((shell, program()?)));
    let entries = platform::entries(named.as_ref().map(|(shell, program)| (*shell, &**program)));
    environment.extend(entries.map(|(name, value)| LaunchEnvironmentEntry {
        name: name.into(),
        value,
    }));
}

/// The path of the copy, where there is an Antigravity.
fn program() -> Option<String> {
    let used = env::home_dir()?.join(".gemini").join("antigravity-cli");
    if FAILED.load(Ordering::Relaxed) >= FAILURES || !(used.is_dir() || platform::installed()) {
        return None;
    }
    let files = current_executable().ok()?;
    let files = files.with_file_name(Cohort::files_file_name());
    let root = DataRoot::resolve(|name| env::var_os(name)).ok()?;
    let program = root
        .antigravity_limits()
        .join(DataRoot::antigravity_program_name());
    lay_down(&files, &program).ok()?;
    program.into_os_string().into_string().ok()
}

/// Has `program` be a copy of `files` that was seen to run.
fn lay_down(files: &Path, program: &Path) -> io::Result<()> {
    let folder = program.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let original = fs::metadata(files)?;
    for _ in 0..TRIES {
        if is_copy(&original, program) {
            return Ok(());
        }
        match PrivateCache::acquire(folder, "program") {
            // Another process may have laid it down since.
            Ok(_held) if is_copy(&original, program) => return Ok(()),
            Ok(_held) => return copy(files, &original, program),
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => thread::sleep(GAP),
            Err(error) => return Err(error),
        }
    }
    Err(io::ErrorKind::WouldBlock.into())
}

/// Whether `program` has the size and the time of `original`.
fn is_copy(original: &Metadata, program: &Path) -> bool {
    let Ok(copy) = fs::symlink_metadata(program) else {
        return false;
    };
    let apart = match (original.modified(), copy.modified()) {
        (Ok(own), Ok(its)) => own
            .duration_since(its)
            .unwrap_or_else(|later| later.duration()),
        _ => return false,
    };
    copy.is_file() && copy.len() == original.len() && apart <= TIME_STEP
}

/// Copies `files` and puts the copy in the place of `program` once it ran. It is a file of its own and
/// no hard link, with which `orchbee-files` would no longer be admitted into its cohort.
fn copy(files: &Path, original: &Metadata, program: &Path) -> io::Result<()> {
    let staged = program.with_extension(format!("staged{}", env::consts::EXE_SUFFIX));
    // One that was left behind.
    let _ = fs::remove_file(&staged);
    let mut file = platform::create(&staged)?;
    let laid = io::copy(&mut File::open(files)?, &mut file)
        .and_then(|_| file.set_modified(original.modified()?))
        .and_then(|()| file.sync_all());
    drop(file);
    let laid = laid.and_then(|()| {
        if !runs(&staged) {
            FAILED.fetch_add(1, Ordering::Relaxed);
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        platform::put(&staged, program)
    });
    if laid.is_err() {
        let _ = fs::remove_file(&staged);
    }
    laid
}

/// Whether `program` runs. Asked nothing it only ends well.
fn runs(program: &Path) -> bool {
    let mut command = Command::new(program);
    command
        .arg("--status-line")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        command.creation_flags(::windows::Win32::System::Threading::CREATE_NO_WINDOW.0);
    }
    for _ in 0..TRIES {
        match command.status() {
            // A program that this process starts meanwhile holds the file open until it runs.
            Err(error) if error.kind() == io::ErrorKind::ExecutableFileBusy => thread::sleep(GAP),
            ended => return ended.is_ok_and(|status| status.success()),
        }
    }
    false
}
