//! Ending a Host while its programs run on, which the Worker's replacement then recovers as after a
//! crash: the hang check, which reads each Host's `dispatch-progress` between requests and ends one
//! whose dispatch has stopped turning, and a take-over the move turns ask for. Neither ends a Host
//! that runs a terminal the Keeper does not hold.

use std::{
    io,
    time::{Duration, Instant},
};

use orchbee_local_runtime::{HoldingState, KeeperStatus};
#[cfg(windows)]
use winsafe::{HPROCESS, HPROCESSLIST, co};

use orchbee_capability_node_protocol::HostTerminalIdentity;

use super::{Cared, END_BOUND};
use crate::{diagnostic_events, host_connection::PROBE_BOUND, session_keeper::SessionKeeper};

/// How long a count that has not grown, or a Host that has not answered, counts as hung.
pub(in crate::terminal_operations) const HANG_BOUND: Duration = Duration::from_secs(10);
/// How long after the last look a Host's silence no longer tells that it hung: this Worker did not
/// run either, as while the computer slept, so the Host gets the whole [`HANG_BOUND`] again.
const LOOK_GAP: Duration = Duration::from_secs(6);

/// Reads the Host's `dispatch-progress` and ends a Host hung for [`HANG_BOUND`] once the Keeper
/// holds every terminal it runs.
pub(super) fn probe(host: &mut Cared<'_>, keeper: &mut Option<SessionKeeper>) {
    let now = Instant::now();
    if now.duration_since(std::mem::replace(&mut host.watch.looked, now)) >= LOOK_GAP {
        host.watch.turned = now;
    }
    if let Some(progress) = host.connection.query_progress(now + PROBE_BOUND)
        && host.watch.progress != Some(progress)
    {
        host.watch.progress = Some(progress);
        host.watch.turned = Instant::now();
        host.watch.recorded = false;
    }
    let stalled = host.watch.turned.elapsed();
    if stalled < HANG_BOUND {
        return;
    }
    end_hung(host, keeper, stalled);
}

/// Checks a Host once more as the Worker exits because the Host left one of its exchanges
/// unanswered for the whole exchange bound, which counts as hung unless its dispatch still turns; a
/// hung Host is then ended as the care ends one, and recovery follows the Worker's exit.
pub(in crate::terminal_operations) fn after_unanswered(
    host: &mut Cared<'_>,
    keeper: &mut Option<SessionKeeper>,
) {
    if keeper.is_none() || host.connection.turns() {
        return;
    }
    let stalled = host.watch.turned.elapsed();
    end_hung(host, keeper, stalled);
}

/// Ends a hung Host once the Keeper holds every terminal it runs; a Host left running is recorded
/// once per stall.
fn end_hung(host: &mut Cared<'_>, keeper: &mut Option<SessionKeeper>, stalled: Duration) {
    if end_held(host, keeper) {
        diagnostic_events::host_hung(true, stalled);
        // The Worker learns of the Host's end from its connection, as after a crash.
        host.watch.turned = Instant::now();
        host.watch.recorded = true;
        return;
    }
    if !host.watch.recorded {
        diagnostic_events::host_hung(false, stalled);
        host.watch.recorded = true;
    }
}

/// Ends the Host if the Keeper holds every program it runs; whether it ended.
pub(in crate::terminal_operations) fn end_held(
    host: &mut Cared<'_>,
    keeper: &mut Option<SessionKeeper>,
) -> bool {
    let (Some(bound), Ok(process)) = (host.bound.as_deref(), host.managed.host_identity()) else {
        return false;
    };
    let Some(Ok(status)) = keeper.as_mut().map(SessionKeeper::status) else {
        return false;
    };
    let running = bound
        .iter()
        .filter(|terminal| !host.connection.has_ended(terminal.terminal_id()));
    holds_every_program(process, running, &status)
        && host.managed.end_host(Instant::now() + END_BOUND).is_ok()
}

/// Whether the Keeper of `status` holds every program the Host `process` runs, so ending that Host
/// ends none: each of the terminals `running` there is held, wherever a move left it, and so is
/// every live child process of the Host. A recovered or moved terminal's processes are children of
/// the Host that started it, so the terminals stand for those.
pub(in crate::terminal_operations) fn holds_every_program<'a>(
    process: (u32, u64),
    mut running: impl Iterator<Item = &'a HostTerminalIdentity>,
    status: &KeeperStatus,
) -> bool {
    running.all(|terminal| {
        status.holdings.iter().any(|holding| {
            holding.terminal.creation_id == terminal.creation_id().as_bytes()
                && matches!(holding.state, HoldingState::Held | HoldingState::Quiesced)
        })
    }) && matches!(every_child_held(process, &held_processes(status)), Ok(true))
}

/// The processes of everything the Keeper holds, whichever Host owns it now: each terminal's program
/// and OpenConsole, on macOS and Linux its leader, and each background program. A moved terminal
/// belongs to another Host while its processes stay children of the one that started them.
fn held_processes(status: &KeeperStatus) -> Vec<u32> {
    status
        .holdings
        .iter()
        .flat_map(|holding| [Some(holding.program), holding.console])
        .flatten()
        .chain(status.programs.iter().map(|program| program.process))
        .map(|process| process.pid)
        .collect()
}

/// Whether every live child process of the Host `host` is one of `held`. A held process keeps its
/// ID while the Keeper holds it, so its ID names it; a process whose parent ID is the Host's but
/// that started before the Host is the child of an earlier process with that ID.
#[cfg(windows)]
fn every_child_held(host: (u32, u64), held: &[u32]) -> io::Result<bool> {
    let mut snapshot = HPROCESSLIST::CreateToolhelp32Snapshot(co::TH32CS::SNAPPROCESS, None)
        .map_err(io::Error::other)?;
    for process in snapshot.iter_processes() {
        let process = process.map_err(io::Error::other)?;
        let pid = process.th32ProcessID;
        if process.th32ParentProcessID != host.0 || pid == host.0 || held.contains(&pid) {
            continue;
        }
        if started_before(pid, host.1) != Some(true) {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Whether every running child process of the Host `host` is one of `held`, as on Windows: a
/// leader the Host forked is its child, and a held leader keeps its ID while the Keeper holds it.
#[cfg(unix)]
fn every_child_held(host: (u32, u64), held: &[u32]) -> io::Result<bool> {
    Ok(orchbee_local_runtime::running_children(host.0)?
        .into_iter()
        .all(|(pid, started)| {
            held.contains(&pid) || started.is_some_and(|started| started < host.1)
        }))
}

/// Whether process `pid` started before `created`; `None` when it cannot be opened or queried.
#[cfg(windows)]
fn started_before(pid: u32, created: u64) -> Option<bool> {
    let process = HPROCESS::OpenProcess(co::PROCESS::QUERY_LIMITED_INFORMATION, false, pid).ok()?;
    let (creation, _, _, _) = process.GetProcessTimes().ok()?;
    Some(u64::from(creation) < created)
}
