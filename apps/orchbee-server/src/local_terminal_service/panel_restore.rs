//! Drives the start of a Presentation a restore held for an unavailable directory or for a terminal
//! that had ended before the restart, on the machine that terminal ran on: it reaches that machine
//! and rechecks the saved directory there outside every gate, starts in the home of another machine
//! that no longer has it, launches through current Worker placement without holding the coordinator
//! lock during I/O, and hands a retained Agent reference to the resume driver once the shell started
//! where it was recorded. It never retries on its own.

use super::{
    LocalTerminalService,
    checkpoint::{Riders, attach_held_seed},
    create_reference, current_placement, lease_expiry,
    other_machine::folder_found,
    placement,
};
use crate::session_coordinator::PostcommitCoordinationError;
use crate::terminal_coordinator::{Completion, CreateInputs};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchCommandResult,
    WorkbenchCommandUnavailableReason,
};
use std::sync::Arc;

impl LocalTerminalService {
    pub(crate) fn execute_panel_restore(
        self: &Arc<Self>,
        command: WorkbenchCommand,
    ) -> Result<WorkbenchCommandResult, PostcommitCoordinationError> {
        let busy = |command: &WorkbenchCommand| {
            unavailable(command, WorkbenchCommandUnavailableReason::ServerBusy)
        };
        let mut probe = {
            let Ok(coordinator) = self.coordinator.lock() else {
                return Ok(busy(&command));
            };
            match coordinator.held_restore_probe(&command) {
                Ok(probe) => probe,
                Err(result) => return Ok(*result),
            }
        };
        let machine = probe.placement.machine();
        let reached = match self.reach_placement(&probe.placement) {
            Ok(reached) => reached,
            Err(reason) => return Ok(unavailable(&command, reason)),
        };
        let Some(worker) = placement(Some(&reached)) else {
            return Ok(unavailable(
                &command,
                WorkbenchCommandUnavailableReason::NoCompatibleWorker,
            ));
        };
        // The same check startup restore makes, which another machine's Worker makes there. A
        // directory still unavailable here, or one that Worker cannot tell about, keeps the hold;
        // one it finds gone gives way to that machine's home.
        if let Some(directory) = &probe.directory {
            let directory = directory.as_str();
            let found = match machine {
                None => std::path::Path::new(directory).is_dir().then_some(true),
                Some(_) => folder_found(&reached, worker, directory),
            };
            let Some(found) = found else {
                return Ok(unavailable(
                    &command,
                    WorkbenchCommandUnavailableReason::DirectoryUnavailable,
                ));
            };
            probe.gone = !found;
        }
        let capture = self.launch_capture().placed_on(machine);
        let riders = Riders::current(self);
        // The held Presentation keeps its file while held; read it outside every gate.
        let seed = riders.held_seed(self, probe.output.as_ref());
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
            match coordinator.prepare_held_restore(&command, inputs, &probe) {
                Ok(mut pending) => {
                    attach_held_seed(&mut pending, seed);
                    (pending, handle)
                }
                Err(result) => return Ok(*result),
            }
        };
        let completion = handle.map_or(Completion::Unavailable, |handle| {
            self.submit(&handle, pending.command())
        });

        // Reacquire registry -> Session and retain both gates through the no-fail settlement.
        let workers = self
            .workers
            .lock()
            .map_err(|_poison| PostcommitCoordinationError)?;
        let current = current_placement(&workers, Some(worker));
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_poison| PostcommitCoordinationError)?;
        let completed = coordinator.complete_held_restore(pending, completion, current)?;
        // Handed over under the gate Client views and input are noted under, so the driver sees
        // every one that reaches the started shell.
        riders.resume_held_agent(self, &coordinator, current, completed.agent_resume);
        drop(coordinator);
        drop(workers);
        Ok(completed.result)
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
