//! Read-only exact process observations. These handles never carry termination rights. A process
//! this account may not open, such as another account's or a protected one, is decided from the
//! system's process list, which needs no right to any process: a live process keeps its ID and the
//! program it started from until it ends, so an ID that no process holds, or that a process running
//! another program holds, names no live process that started from the expected program.
use crate::{
    BlockerRole, CohortArtifact,
    process_registration::{
        KeptHost, ProcessIdentity, ProcessObservation, ProcessRole, ROLES, Registration,
        SessionProcesses,
    },
};
use std::{
    io,
    path::PathBuf,
    sync::{
        atomic::{AtomicUsize, Ordering},
        mpsc,
    },
    time::Duration,
};
use winsafe::{HPROCESS, HPROCESSLIST, co, guard::CloseHandleGuard};

pub(crate) fn identity(handle: &HPROCESS) -> io::Result<ProcessIdentity> {
    let pid = handle.GetProcessId().map_err(io::Error::other)?;
    let (creation, _, _, _) = handle.GetProcessTimes().map_err(io::Error::other)?;
    ProcessIdentity::new(pid, u64::from(creation)).ok_or_else(|| io::ErrorKind::InvalidData.into())
}

pub(crate) fn current_identity() -> io::Result<ProcessIdentity> {
    identity(&HPROCESS::GetCurrentProcess())
}

/// The live process `pid` names, as its ID and creation time, which [`running_program`] takes: none
/// when no process this account may read holds the ID.
#[must_use]
pub fn live_process(pid: u32) -> Option<(u32, u64)> {
    let handle = HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, pid).ok()?;
    let identity = identity(&handle).ok()?;
    Some((identity.pid(), identity.creation_time()))
}

/// The full path of the program `process`, an ID and creation time, runs: none once it ended, when
/// its ID names a later process, or when its program cannot be read. The open handle keeps the ID
/// from naming another process between the creation time's read and the path's.
#[must_use]
pub fn running_program(process: (u32, u64)) -> Option<std::path::PathBuf> {
    let handle =
        HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, process.0).ok()?;
    if identity(&handle).ok()?.creation_time() != process.1 {
        return None;
    }
    handle
        .QueryFullProcessImageName(co::PROCESS_NAME::WIN32)
        .ok()
        .map(std::path::PathBuf::from)
}

/// The most files one [`files_held_by`] read asks about.
const MAXIMUM_HELD_FILES: usize = 32;
/// How long a [`files_held_by`] read waits for Windows to name the holders.
const HOLDERS_BUDGET: Duration = Duration::from_secs(2);
/// How many [`files_held_by`] reads may wait on Windows at once in this process.
const MAXIMUM_HOLDER_READS: usize = 2;
static HOLDER_READS: AtomicUsize = AtomicUsize::new(0);

/// Of `files`, full paths, those that one of `processes`, each an ID and creation time, holds
/// open, as the Restart Manager names each file's holders, so a later process that reuses an ID
/// never counts: none when more than [`MAXIMUM_HELD_FILES`] are asked about, when a file's holders
/// cannot be read, or when Windows does not name them within [`HOLDERS_BUDGET`]. Windows can
/// neither bound nor cancel the reads, so they run on a helper thread, at most
/// [`MAXIMUM_HOLDER_READS`] at once, and an answer that comes late is dropped.
#[must_use]
pub fn files_held_by(files: &[PathBuf], processes: &[(u32, u64)]) -> Option<Vec<PathBuf>> {
    if files.len() > MAXIMUM_HELD_FILES {
        return None;
    }
    if files.is_empty() || processes.is_empty() {
        return Some(Vec::new());
    }
    let read = HolderRead::reserve()?;
    let asked = files.to_vec();
    let (answer, answered) = mpsc::sync_channel(1);
    std::thread::Builder::new()
        .name("orchbee-file-holders".to_owned())
        .spawn(move || {
            let _read = read;
            let holders: Option<Vec<_>> = asked
                .iter()
                .map(|file| crate::restart_manager_native::holders(file))
                .collect();
            let _ = answer.send(holders);
        })
        .ok()?;
    let holders = answered.recv_timeout(HOLDERS_BUDGET).ok()??;
    Some(
        files
            .iter()
            .zip(holders)
            .filter(|(_, holders)| holders.iter().any(|holder| processes.contains(holder)))
            .map(|(file, _)| file.clone())
            .collect(),
    )
}

/// One of the [`MAXIMUM_HOLDER_READS`] reads that may wait on Windows at once, released on drop.
struct HolderRead;

impl HolderRead {
    fn reserve() -> Option<Self> {
        HOLDER_READS
            .fetch_update(Ordering::AcqRel, Ordering::Acquire, |reads| {
                (reads < MAXIMUM_HOLDER_READS).then_some(reads + 1)
            })
            .ok()
            .map(|_| Self)
    }
}

impl Drop for HolderRead {
    fn drop(&mut self) {
        HOLDER_READS.fetch_sub(1, Ordering::AcqRel);
    }
}

pub(crate) struct ProcessSnapshot {
    observations: [ProcessObservation; ROLES.len()],
    // Retaining the opened objects keeps each observation tied to the queried process.
    _handles: Vec<CloseHandleGuard<HPROCESS>>,
}
impl ProcessSnapshot {
    pub(crate) fn observe(processes: &SessionProcesses) -> Self {
        let mut snapshot = Self {
            observations: [ProcessObservation::Gone; ROLES.len()],
            _handles: Vec::new(),
        };
        for (index, role) in ROLES.into_iter().enumerate() {
            if let Some(expected) = processes.registration(role).identity() {
                let (observation, handle) = observe(expected, program(role));
                snapshot.observations[index] = observation;
                if let Some(handle) = handle {
                    snapshot._handles.push(handle);
                }
            }
        }
        snapshot
    }
    /// What the snapshot observed of each role, in `ROLES` order.
    pub(crate) const fn observations(&self) -> [ProcessObservation; ROLES.len()] {
        self.observations
    }
}

/// The identified Hosts of `processes` this snapshot found running with their exact identities.
impl ProcessSnapshot {
    pub(crate) fn present_hosts(&self, processes: &SessionProcesses) -> Vec<KeptHost> {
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
        Registration::Identified { identity, .. } => match observe(identity, program(role)).0 {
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
            observe(identity, program(role)).0 == ProcessObservation::Gone
        }
    }
}

/// The program a registered `role` starts from.
fn program(role: ProcessRole) -> CohortArtifact {
    BlockerRole::of(role).program()
}

/// What the ID of `expected`, a process started from `program`, names now, opened with the rights
/// to query and wait alone. A live process returns the handle that keeps its ID from naming another
/// process while the caller decides about it.
pub(crate) fn observe(
    expected: ProcessIdentity,
    program: CohortArtifact,
) -> (ProcessObservation, Option<CloseHandleGuard<HPROCESS>>) {
    let handle = match HPROCESS::OpenProcess(
        co::PROCESS::QUERY_LIMITED_INFORMATION | co::PROCESS::SYNCHRONIZE,
        false,
        expected.pid(),
    ) {
        Ok(handle) => handle,
        Err(error) if error == co::ERROR::INVALID_PARAMETER => {
            return (ProcessObservation::Gone, None);
        }
        Err(_) => return (unopened(expected.pid(), &program.file_name()), None),
    };
    let observation = match handle.WaitForSingleObject(Some(0)) {
        Ok(co::WAIT::OBJECT_0) => ProcessObservation::Gone,
        Ok(co::WAIT::TIMEOUT) => {
            identity(&handle).map_or(ProcessObservation::Unknown, ProcessObservation::Present)
        }
        _ => ProcessObservation::Unknown,
    };
    (observation, Some(handle))
}

/// A process ID this account could not open, for a process started from the program file
/// `program`: gone unless the process that holds it runs that program, which stays unknown, as
/// does a process list that cannot be read.
fn unopened(pid: u32, program: &str) -> ProcessObservation {
    let holder = || -> io::Result<Option<String>> {
        let mut processes = HPROCESSLIST::CreateToolhelp32Snapshot(co::TH32CS::SNAPPROCESS, None)
            .map_err(io::Error::other)?;
        for process in processes.iter_processes() {
            let process = process.map_err(io::Error::other)?;
            if process.th32ProcessID == pid {
                return Ok(Some(process.szExeFile()));
            }
        }
        Ok(None)
    };
    match holder() {
        Ok(Some(running)) if running.eq_ignore_ascii_case(program) => ProcessObservation::Unknown,
        Ok(_) => ProcessObservation::Gone,
        Err(_) => ProcessObservation::Unknown,
    }
}

#[cfg(test)]
mod tests;
