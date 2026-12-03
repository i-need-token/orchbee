//! The terminals a machine stopped for good, as the Session records them: once a remote node's
//! machine says its person reclaimed the node, every Presentation whose terminal runs on that
//! machine and would start there again is recorded stopped, which wakes the terminal-runtime
//! watchers. The Workbench keeps the stops and its checkpoint saves them; the saver reports the
//! count of the changes each saved checkpoint holds, so a node's next start tells the machine that
//! the Session recorded the reclaim only once the stops are on disk, and a Server that starts
//! again never reopens a terminal the machine no longer keeps. It sends nothing to a Worker or
//! machine.

use super::LocalTerminalService;
use orchbee_workbench_protocol::{TerminalRuntimeStopReason, WorkbenchMachineId};
use std::{
    io,
    sync::{Condvar, Mutex, PoisonError},
    time::Instant,
};

/// The count of the stops' changes the last saved checkpoint holds. Lock order: a leaf.
#[derive(Debug, Default)]
pub(super) struct SavedStops {
    saved: Mutex<u64>,
    changed: Condvar,
}

impl LocalTerminalService {
    /// Records that `machine` stopped, for `reason`, every terminal the Session would start again
    /// on the remote node whose Worker connects as `worker`: each unbound Presentation whose
    /// terminal runs on `machine`, and each that still shows a terminal its Host no longer runs.
    /// Returns the count of the stops' changes after it, which [`Self::await_machine_stops_saved`]
    /// takes.
    pub(crate) fn stop_node_terminals(
        &self,
        worker: orchbee_capability_node_protocol::WorkerId,
        machine: &WorkbenchMachineId,
        reason: TerminalRuntimeStopReason,
    ) -> io::Result<u64> {
        let (before, after) = {
            let mut coordinator = self
                .coordinator
                .lock()
                .map_err(|_| io::Error::other("coordinator failed"))?;
            let before = coordinator.machine_stop_changes();
            (
                before,
                coordinator.stop_node_presentations(worker, machine, reason)?,
            )
        };
        if after != before {
            self.terminal_runtime.machine_stops_changed();
        }
        Ok(after)
    }

    /// A saved checkpoint holds the stops as their count of changes was `count`.
    pub(crate) fn machine_stops_saved(&self, count: u64) {
        let mut saved = self
            .saved_stops
            .saved
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if *saved != count {
            *saved = count;
            drop(saved);
            self.saved_stops.changed.notify_all();
        }
    }

    /// Waits until a saved checkpoint holds the stops of `count` changes, or `deadline` passes;
    /// whether one does. A Workbench restored from a checkpoint counts from zero, which it holds.
    pub(crate) fn await_machine_stops_saved(&self, count: u64, deadline: Instant) -> bool {
        let mut saved = self
            .saved_stops
            .saved
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        while *saved < count {
            let Some(wait) = deadline.checked_duration_since(Instant::now()) else {
                return false;
            };
            saved = self
                .saved_stops
                .changed
                .wait_timeout(saved, wait)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
        true
    }
}
