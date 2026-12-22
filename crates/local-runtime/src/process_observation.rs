//! Exact registered-process observations. The Windows adapter observes each registered identity
//! through a read-only process handle, or the system's process list where it may not open one; the
//! macOS and Linux adapter observes it by process ID and start time.
#[cfg(unix)]
mod unix;
#[cfg(windows)]
mod windows;
#[cfg(unix)]
pub(crate) use unix::{
    ProcessSnapshot, current_identity, identity, observe, presence, role_absent,
};
#[cfg(unix)]
pub use unix::{
    live_process, open_files_beneath, open_files_in, process_ended, program_file, running_children,
    running_program,
};
#[cfg(windows)]
pub(crate) use windows::{
    ProcessSnapshot, current_identity, identity, observe, presence, role_absent,
};
#[cfg(windows)]
pub use windows::{file_holders, live_process, process_ended, running_program};

/// What [`crate::RetainedSessionRecord::hosts`] observed of a generation's Terminal Host in one slot.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum HostPresence {
    /// No Host was started.
    NotStarted,
    /// The Host's creation is reserved but not identified, so it never ran.
    Spawning,
    /// The registered Host is gone.
    Gone,
    /// A Host runs, with its registered process ID and creation or start time.
    Running(Option<(u32, u64)>),
    /// The registered Host could not be observed.
    Unknown,
}

/// The Hosts `processes` registers that still run, which a next generation keeps registered for its
/// Worker to adopt: none of a slot without a Host or whose Host is gone, and a Host still spawning
/// names an ended attempt, as recovery reads it. An unknown observation refuses.
pub(crate) fn running_hosts(
    processes: &crate::process_registration::SessionProcesses,
) -> std::io::Result<Vec<crate::process_registration::KeptHost>> {
    kept_hosts(processes, false)
}

/// The Hosts `processes` registers that a next generation keeps: those [`running_hosts`] keeps
/// and, with `gone_too`, each one that is gone as well, whose programs a Keeper that still runs may
/// hold for the next Worker to recover into a Host that serves the gone one's epoch.
pub(crate) fn kept_hosts(
    processes: &crate::process_registration::SessionProcesses,
    gone_too: bool,
) -> std::io::Result<Vec<crate::process_registration::KeptHost>> {
    let mut kept = Vec::new();
    for host in processes.identified_hosts() {
        match presence(
            processes,
            crate::process_registration::ProcessRole::Host(host.slot),
        ) {
            HostPresence::Running(_) => kept.push(host),
            HostPresence::Gone if gone_too => kept.push(host),
            HostPresence::NotStarted | HostPresence::Spawning | HostPresence::Gone => {}
            HostPresence::Unknown => return Err(std::io::ErrorKind::InvalidData.into()),
        }
    }
    Ok(kept)
}

/// The Keepers `processes` registers that still run, each in its slot, and the current Keeper's
/// slot, which stay registered beside the Hosts a next generation keeps: its Worker then adopts the
/// current one with the Hosts instead of starting another. One that cannot be observed is left
/// unrecorded.
pub(crate) fn running_keepers(
    processes: &crate::process_registration::SessionProcesses,
) -> crate::process_registration::KeptKeepers {
    crate::process_registration::KeptKeepers {
        slots: crate::KeeperSlot::ALL.map(|slot| {
            let role = crate::process_registration::ProcessRole::Keeper(slot);
            match presence(processes, role) {
                HostPresence::Running(_) => processes.registration(role).identity(),
                HostPresence::NotStarted
                | HostPresence::Spawning
                | HostPresence::Gone
                | HostPresence::Unknown => None,
            }
        }),
        current: processes.current_keeper(),
    }
}
