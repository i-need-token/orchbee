//! Starts again on a remote node each terminal the Session no longer runs there, once a Worker of
//! that node serves: every Presentation whose terminal runs on that machine left unbound, whose
//! terminal a stop of the Session ended, and every one that still shows a terminal the node's Host
//! no longer runs, which a fresh Presentation replaces. Each starts the program its terminal was
//! created with, else the default one, in the folder its Presentation retained, else in its
//! Workspace's folder when its Workspace is on that machine, else in that machine's home, and
//! replays the output kept for it. One whose terminal had ended or ran a command starts nothing: it
//! is held ended for the person to reopen, with that output. Launches go one at a time, outside
//! every gate, so a Worker whose channel ends leaves the rest for the node's next Worker. A launch
//! that fails stays failed on its Presentation, and it never decides when a node serves.

use super::{
    super::{LocalTerminalService, create_reference, current_placement, lease_expiry, placement},
    Riders, riders,
};
use crate::{
    session_coordinator::PendingNodeReopen,
    terminal_coordinator::{CreateInputs, LaunchCapture},
    worker_obcn_carrier::WorkerRequestHandle,
};
use orchbee_client_server_protocol::WorkingDirectory;
use orchbee_server::WorkbenchRestoreTarget;
use orchbee_workbench_protocol::WorkbenchMachineId;

impl LocalTerminalService {
    /// Whether `machine`, whose node's Worker connects as `worker`, keeps Presentations of the
    /// Session to start terminals for there.
    pub(crate) fn reopens_on(
        &self,
        machine: &WorkbenchMachineId,
        worker: orchbee_capability_node_protocol::WorkerId,
    ) -> bool {
        self.coordinator
            .lock()
            .ok()
            .and_then(|coordinator| coordinator.node_reopen_targets(machine, worker).ok())
            .is_some_and(|targets| !targets.is_empty())
    }

    /// Starts again through `handle`, the carrier of the Worker that serves `machine`'s node now,
    /// each terminal the Session no longer runs on that machine; how many started.
    pub(crate) fn reopen_node_terminals(
        &self,
        machine: &WorkbenchMachineId,
        handle: &WorkerRequestHandle,
    ) -> usize {
        let Some(worker) = placement(Some(handle)) else {
            return 0;
        };
        let Ok(targets) = self
            .coordinator
            .lock()
            .map_err(drop)
            .and_then(|coordinator| {
                coordinator
                    .node_reopen_targets(machine, worker.worker_id)
                    .map_err(drop)
            })
        else {
            return 0;
        };
        let riders = Riders::current(self);
        let capture = self.launch_capture().placed_on(Some(machine));
        let mut started = 0;
        for target in targets {
            // A Worker whose channel ended starts nothing more; the node's next one does.
            if !handle.is_active() {
                break;
            }
            if let Some(end) = target.held_end() {
                riders.hold_node_terminal(self, &target, end);
                continue;
            }
            // No Agent resumes in a reopened terminal, so the output kept for it replays.
            let seed = riders.reopened_seed(self, &target);
            let Some(mut pending) = self.prepare_reopen(handle, &target, &capture) else {
                continue;
            };
            riders::attach_read_seed(pending.terminal_mut(), seed);
            let completion = self.submit(handle, pending.command());
            let Ok(workers) = self.workers.lock() else {
                break;
            };
            let current = current_placement(&workers, Some(worker));
            let Ok(mut coordinator) = self.coordinator.lock() else {
                break;
            };
            if coordinator
                .complete_node_reopen(pending, completion, current)
                .unwrap_or(false)
            {
                started += 1;
            }
        }
        started
    }

    /// Reserves `target`'s terminal on the Worker `handle` serves the node with and binds its
    /// Presentation to it, while that Worker still serves and the Presentation is still unbound.
    fn prepare_reopen(
        &self,
        handle: &WorkerRequestHandle,
        target: &WorkbenchRestoreTarget,
        capture: &LaunchCapture,
    ) -> Option<PendingNodeReopen> {
        let cwd = target
            .working_directory()
            .map(|path| WorkingDirectory::parse(path.as_str()))
            .transpose()
            .ok()?;
        let workers = self.workers.lock().ok()?;
        if !workers.is_current(handle) {
            return None;
        }
        let inputs = CreateInputs::admitted_by(
            create_reference(),
            lease_expiry(),
            Some(handle),
            capture.clone(),
        );
        let mut coordinator = self.coordinator.lock().ok()?;
        coordinator.prepare_node_reopen(target, inputs, cwd).ok()
    }
}
