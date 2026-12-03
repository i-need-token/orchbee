//! Starts a terminal of a Panel again on another machine. It reaches that machine; for a change
//! that asks first, it reads whether the terminal runs anything beyond an idle shell, as a
//! conditional Close reads it; it chooses the folder the new terminal starts in there: the old
//! terminal's folder, else its Workspace's, at the same place under that machine's home, else the
//! same folder, else that home; and it launches the new terminal in a fresh Presentation in the old
//! one's place, whose terminal the maintenance turn then stops. It holds no gate while it reaches a
//! machine, reads a terminal or asks a Worker about a folder.

use super::{
    LocalTerminalService, create_reference, lease_expiry, placement,
    tab_close::idle::LEAF_EVIDENCE_BUDGET,
};
use crate::session_coordinator::PostcommitCoordinationError;
use crate::terminal_coordinator::{Completion, CreateInputs, WorkerPlacement};
use orchbee_client_server_protocol::WorkingDirectory;
use orchbee_server::WorkbenchTabCloseMemberRuntime;
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchCommandResult,
    WorkbenchCommandUnavailableReason,
};
use std::time::Instant;

impl LocalTerminalService {
    /// Executes `command`, a `panel.set-machine` or `panel.set-machine-if-idle`.
    pub(crate) fn execute_panel_machine(
        &self,
        command: WorkbenchCommand,
    ) -> Result<WorkbenchCommandResult, PostcommitCoordinationError> {
        let busy = |command: &WorkbenchCommand| {
            unavailable(command, WorkbenchCommandUnavailableReason::ServerBusy)
        };
        let (probe, handles) = {
            let Ok(workers) = self.workers.lock() else {
                return Ok(busy(&command));
            };
            let handles = workers.serving_handles();
            let serving: Vec<_> = handles.iter().filter_map(WorkerPlacement::of).collect();
            let Ok(coordinator) = self.coordinator.lock() else {
                return Ok(busy(&command));
            };
            match coordinator.panel_machine_probe(&command, &serving) {
                Ok(probe) => (probe, handles),
                Err(result) => return Ok(*result),
            }
        };
        let target = match self.reach_placement(probe.change.target()) {
            Ok(target) => target,
            Err(reason) => return Ok(unavailable(&command, reason)),
        };
        if let Some(member) = probe.idle {
            let Some(deadline) = Instant::now().checked_add(LEAF_EVIDENCE_BUDGET) else {
                return Ok(busy(&command));
            };
            let proof = self.idle_proof(
                &command.request_id,
                vec![member],
                &handles,
                deadline,
                |targets, deadline| self.request_close_facts(targets, deadline),
            );
            if !proof.iter().all(|runtime| {
                matches!(
                    runtime,
                    WorkbenchTabCloseMemberRuntime::QuietRuntime { .. }
                        | WorkbenchTabCloseMemberRuntime::Uncreated { .. }
                )
            }) {
                return Ok(match self.coordinator.lock() {
                    Ok(coordinator) => *coordinator.confirmation_required(&command),
                    Err(_) => busy(&command),
                });
            }
        }
        let Some(worker) = placement(Some(&target)) else {
            return Ok(unavailable(
                &command,
                WorkbenchCommandUnavailableReason::NoCompatibleWorker,
            ));
        };
        // The old terminal's folder where it was sampled, else its Workspace's.
        let change = &probe.change;
        let (folder, from) = match &probe.folder {
            Some(folder) => (folder, change.current()),
            None => (change.folder(), change.workspace()),
        };
        let cwd = self
            .folder_moved(&target, worker, folder, from, change.target())
            .and_then(|path| WorkingDirectory::parse(path.as_str()).ok());
        let capture = self.launch_capture().placed_on(change.target().machine());
        let (pending, handle) = {
            let Ok(workers) = self.workers.lock() else {
                return Ok(busy(&command));
            };
            // The Worker reached serves the new terminal.
            let handle = workers.handle_for_worker(worker.worker_id);
            let inputs = CreateInputs::admitted_by(
                create_reference(),
                lease_expiry(),
                handle.as_ref(),
                capture,
            );
            let Ok(mut coordinator) = self.coordinator.lock() else {
                return Ok(busy(&command));
            };
            match coordinator.prepare_panel_machine(&command, change, inputs, cwd) {
                Ok(pending) => (pending, handle),
                Err(result) => return Ok(*result),
            }
        };
        // The replaced terminal's recorded stop is carried out on its Worker.
        self.close_maintenance.notify();
        let completion = handle.map_or(Completion::Unavailable, |handle| {
            self.submit(&handle, pending.command())
        });
        // Reacquire registry -> Session and retain both gates through the no-fail settlement.
        let workers = self
            .workers
            .lock()
            .map_err(|_poison| PostcommitCoordinationError)?;
        let current = placement(workers.handle_for_worker(worker.worker_id).as_ref());
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_poison| PostcommitCoordinationError)?;
        coordinator.complete_panel_machine(pending, completion, current)
    }
}

fn unavailable(
    command: &WorkbenchCommand,
    reason: WorkbenchCommandUnavailableReason,
) -> WorkbenchCommandResult {
    WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: command.request_id.clone(),
        outcome: WorkbenchCommandOutcome::Unavailable { reason },
    }
}
