//! Exact process observations on macOS and Linux, by process ID and start time, which macOS reads
//! through libproc and Linux through `/proc`. They hold nothing open: no handle keeps a POSIX
//! process ID from naming a later process, so a caller that acts on a process compares its start
//! time again right before it does. A process whose start cannot be read, another account's on
//! macOS or under `hidepid` on Linux, is decided from the program it runs where that can be read:
//! a live process keeps its ID and the program it started from until it ends, so an ID that a
//! process running another program holds names no live process that started from the expected
//! program.
#[cfg(target_os = "macos")]
use crate::process_identity_native::{self as native, Started};
#[cfg(target_os = "linux")]
use crate::process_identity_proc::{self as native, Started};
use crate::{
    BlockerRole, CohortArtifact,
    process_registration::{
        ProcessIdentity, ProcessObservation, ProcessRole, ROLES, Registration, SessionProcesses,
    },
};
use std::{
    ffi::OsString,
    io,
    path::{Path, PathBuf},
};

/// The live process `pid` names: its ID and start time.
pub(crate) fn identity(pid: u32) -> io::Result<ProcessIdentity> {
    match native::started(pid)? {
        Started::At(start) => {
            ProcessIdentity::new(pid, start).ok_or_else(|| io::ErrorKind::InvalidData.into())
        }
        Started::Gone => Err(io::ErrorKind::NotFound.into()),
        Started::Denied => Err(io::ErrorKind::PermissionDenied.into()),
    }
}

pub(crate) fn current_identity() -> io::Result<ProcessIdentity> {
    identity(std::process::id())
}

pub(crate) struct ProcessSnapshot {
    observations: [ProcessObservation; ROLES.len()],
}
impl ProcessSnapshot {
    pub(crate) fn observe(processes: &SessionProcesses) -> Self {
        let mut snapshot = Self {
            observations: [ProcessObservation::Gone; ROLES.len()],
        };
        for (index, role) in ROLES.into_iter().enumerate() {
            if let Some(expected) = processes.registration(role).identity() {
                snapshot.observations[index] = observe(expected, program(role));
            }
        }
        snapshot
    }
    /// What the snapshot observed of each role, in `ROLES` order.
    pub(crate) const fn observations(&self) -> [ProcessObservation; ROLES.len()] {
        self.observations
    }
}

impl ProcessSnapshot {
    /// The identified Hosts of `processes` this snapshot found running with their exact identities.
    pub(crate) fn present_hosts(
        &self,
        processes: &SessionProcesses,
    ) -> Vec<crate::process_registration::KeptHost> {
        processes
            .identified_hosts()
            .into_iter()
            .filter(|kept| {
                ROLES
                    .into_iter()
                    .position(|role| role == ProcessRole::Host(kept.slot))
                    .and_then(|index| self.observations.get(index))
                    == Some(&ProcessObservation::Present(kept.identity))
            })
            .collect()
    }
}

/// What the registration of `role`, the Host or the Keeper, names now, in the Host's terms.
pub(crate) fn presence(processes: &SessionProcesses, role: ProcessRole) -> crate::HostPresence {
    match processes.registration(role) {
        Registration::NotStarted => crate::HostPresence::NotStarted,
        Registration::Spawning => crate::HostPresence::Spawning,
        Registration::Identified { identity, .. } => match observe(identity, program(role)) {
            ProcessObservation::Gone => crate::HostPresence::Gone,
            ProcessObservation::Present(observed) if observed == identity => {
                crate::HostPresence::Running(Some((identity.pid(), identity.creation_time())))
            }
            ProcessObservation::Present(_) => crate::HostPresence::Gone,
            ProcessObservation::Unknown => crate::HostPresence::Unknown,
        },
    }
}

/// Whether `role`'s registration has no live process: never started, or exact identity gone.
/// A reserved spawn and an unknown observation are not absence.
pub(crate) fn role_absent(processes: &SessionProcesses, role: ProcessRole) -> bool {
    match processes.registration(role) {
        Registration::NotStarted => true,
        Registration::Spawning => false,
        Registration::Identified { identity, .. } => {
            observe(identity, program(role)) == ProcessObservation::Gone
        }
    }
}

/// The live process `pid` names, as its ID and start time, which [`running_program`] takes: none
/// when no process holds the ID or its start cannot be read.
#[must_use]
pub fn live_process(pid: u32) -> Option<(u32, u64)> {
    let identity = identity(pid).ok()?;
    Some((identity.pid(), identity.creation_time()))
}

/// The full path of the program `process`, an ID and start time, runs: none once it ended, when its
/// ID names a later process, or when its program cannot be read. The start time is compared before
/// and after the read, so the path is that process's.
pub fn running_program(process: (u32, u64)) -> Option<std::path::PathBuf> {
    let same =
        || matches!(native::started(process.0), Ok(Started::At(start)) if start == process.1);
    if !same() {
        return None;
    }
    let path = native::program_path(process.0)?;
    same().then_some(path)
}

/// The full path of the program file the process `pid` runs now, the real file whatever path or
/// name started it: `proc_pidpath` on macOS, which needs no right to the process, and the target of
/// `/proc/<pid>/exe` on Linux, which another account's process withholds and which carries the
/// kernel's ` (deleted)` mark once that file is removed. `None` once no live process has the ID, or
/// when the path cannot be read. It names no start, so the ID may name a later process; a caller
/// that acts on that process reads it through [`running_program`] instead.
#[must_use]
pub fn program_file(pid: u32) -> Option<std::path::PathBuf> {
    native::program_path(pid)
}

/// The names of the files that the process a Terminal Host sample names as `process`, its ID and
/// creation time in 100 ns units since 1601 UTC, holds open directly in `directory`: none once it
/// ended, when its ID names a later process, or when its open files cannot be read, as another
/// account's cannot. The process is compared with the sample before and after the read, so the
/// files are that process's. The kernel names a file by its real path, so `directory` is resolved
/// first.
#[must_use]
pub fn open_files_in(process: (u32, u64), directory: &Path) -> Option<Vec<OsString>> {
    let directory = std::fs::canonicalize(directory).ok()?;
    Some(
        sampled_open_files(process)?
            .into_iter()
            .filter(|path| path.parent() == Some(directory.as_path()))
            .filter_map(|path| path.file_name().map(ToOwned::to_owned))
            .collect(),
    )
}

/// The paths relative to `directory` of the files that `process`, as [`open_files_in`] names it,
/// holds open anywhere beneath `directory`, under the same rules.
#[must_use]
pub fn open_files_beneath(process: (u32, u64), directory: &Path) -> Option<Vec<PathBuf>> {
    let directory = std::fs::canonicalize(directory).ok()?;
    Some(
        sampled_open_files(process)?
            .into_iter()
            .filter_map(|path| Some(path.strip_prefix(&directory).ok()?.to_path_buf()))
            .filter(|relative| !relative.as_os_str().is_empty())
            .collect(),
    )
}

/// The real paths of the files the sampled `process` holds open, read only while its ID still names
/// that process.
fn sampled_open_files(process: (u32, u64)) -> Option<Vec<PathBuf>> {
    let same = || native::sampled(process.0, process.1);
    if !same() {
        return None;
    }
    let paths = native::open_files(process.0).ok()?;
    same().then_some(paths)
}

/// Whether `process`, an ID and start time, ended: its ID names no live process, or a later one. A
/// process whose start time cannot be read counts as running.
#[must_use]
pub fn process_ended(process: (u32, u64)) -> bool {
    match native::started(process.0) {
        Ok(Started::Gone) => true,
        Ok(Started::At(start)) => start != process.1,
        Ok(Started::Denied) | Err(_) => false,
    }
}

/// The child processes of `parent` that still run, each with its start time in microseconds, or
/// `None` when that cannot be read; a child that ended and waits to be reaped is left out.
///
/// # Errors
///
/// Returns an error when the children cannot be listed.
pub fn running_children(parent: u32) -> io::Result<Vec<(u32, Option<u64>)>> {
    let mut running = Vec::new();
    for pid in native::children(parent)? {
        match native::started(pid) {
            Ok(Started::Gone) => {}
            Ok(Started::At(start)) => running.push((pid, Some(start))),
            Ok(Started::Denied) | Err(_) => running.push((pid, None)),
        }
    }
    Ok(running)
}

/// The program a registered `role` starts from.
fn program(role: ProcessRole) -> CohortArtifact {
    BlockerRole::of(role).program()
}

/// What the ID of `expected`, a process started from `program`, names now. A process that ended
/// and waits to be reaped is gone.
pub(crate) fn observe(expected: ProcessIdentity, program: CohortArtifact) -> ProcessObservation {
    match native::started(expected.pid()) {
        Ok(Started::Gone) => ProcessObservation::Gone,
        Ok(Started::At(start)) => ProcessIdentity::new(expected.pid(), start)
            .map_or(ProcessObservation::Unknown, ProcessObservation::Present),
        Ok(Started::Denied) => denied(expected.pid(), &program.file_name()),
        Err(_) => ProcessObservation::Unknown,
    }
}

/// A process ID that another account's process holds, for a process started from the program file
/// `program`: gone unless that process runs a program of that name, which stays unknown, as does a
/// program that cannot be read.
fn denied(pid: u32, program: &str) -> ProcessObservation {
    match native::program_file_name(pid) {
        Some(running) if running.eq_ignore_ascii_case(program) => ProcessObservation::Unknown,
        Some(_) => ProcessObservation::Gone,
        None => ProcessObservation::Unknown,
    }
}
