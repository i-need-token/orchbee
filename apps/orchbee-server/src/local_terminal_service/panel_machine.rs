//! Starts a terminal of a Panel again on another machine, or on its own when it still runs on a
//! Terminal Host older than its Worker. It reaches that machine; for a change that asks first, it
//! reads whether the terminal runs anything beyond an idle shell, as a conditional Close reads it;
//! it chooses the folder the new terminal starts in there: the old terminal's folder, else its
//! Workspace's, at the same place under that machine's home, else the same folder, else that home;
//! and it launches the new terminal in a fresh Presentation in the old one's place, whose terminal
//! the maintenance turn then stops. A restart in place carries over what a restart restores: the
//! old terminal's Agent conversation resumes once the new shell started in the folder it was last
//! seen in, and otherwise its recent output shows before the new program starts. It holds no gate
//! while it reaches a machine, reads a terminal, asks the Worker about its Hosts or asks a Worker
//! about a folder.

use super::{
    LocalTerminalService,
    checkpoint::{Riders, attach_read_seed},
    create_reference, lease_expiry, placement,
    tab_close::idle::LEAF_EVIDENCE_BUDGET,
};
use crate::session_coordinator::PostcommitCoordinationError;
use crate::terminal_coordinator::{Completion, CreateInputs, WorkerPlacement};
use orchbee_client_server_protocol::WorkingDirectory;
use orchbee_server::WorkbenchTabCloseMemberRuntime;
use orchbee_workbench_protocol::{
    ProtocolVersion, TerminalId, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchCommandResult, WorkbenchCommandUnavailableReason, WorkbenchPlacement,
};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};

/// How long a restart in place waits for the Worker to list its Hosts.
const HOSTS_DUE: Duration = Duration::from_secs(1);

impl LocalTerminalService {
    /// Executes `command`, a `panel.set-machine` or `panel.set-machine-if-idle`.
    pub(crate) fn execute_panel_machine(
        self: &Arc<Self>,
        command: WorkbenchCommand,
    ) -> Result<WorkbenchCommandResult, PostcommitCoordinationError> {
        let busy = |command: &WorkbenchCommand| {
            unavailable(command, WorkbenchCommandUnavailableReason::ServerBusy)
        };
        let (probe, handles) = match self.probe_panel_machine(&command, &[]) {
            Ok(found) => found,
            // A terminal on this computer starts again here only while it runs on a Host older
            // than its Worker, which only the Worker's Hosts tell.
            Err(result)
                if matches!(result.outcome, WorkbenchCommandOutcome::Unchanged { .. })
                    && to_this_computer(&command) =>
            {
                let left = self.left_behind_terminals(Instant::now() + HOSTS_DUE);
                if left.is_empty() {
                    return Ok(*result);
                }
                match self.probe_panel_machine(&command, &left) {
                    Ok(found) => found,
                    Err(result) => return Ok(*result),
                }
            }
            Err(result) => return Ok(*result),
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
        let moved = self.folder_moved(&target, worker, folder, from, change.target());
        // A restart in place carries over what a restart restores, read while the old terminal
        // still runs. Its Agent resumes only in the folder the old terminal was last seen in.
        let riders = Riders::current(self);
        let replaced = change.replaces().filter(|_| change.in_place());
        let reads = replaced
            .and_then(|binding| riders.restart_reads(self, binding, change.presentation_id()));
        let resume_in = moved
            .clone()
            .filter(|path| replaced.is_some() && probe.folder.as_ref() == Some(path));
        let cwd = moved.and_then(|path| WorkingDirectory::parse(path.as_str()).ok());
        let capture = self.launch_capture().placed_on(change.target().machine());
        let (mut pending, handle) = {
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
            let agent = replaced.zip(resume_in).and_then(|(binding, directory)| {
                riders
                    .restart_agent(
                        &mut coordinator,
                        binding,
                        change.presentation_id(),
                        reads.as_ref(),
                    )
                    .map(|session| (session, directory))
            });
            match coordinator.prepare_panel_machine(&command, change, inputs, cwd, agent) {
                Ok(pending) => (pending, handle),
                Err(result) => return Ok(*result),
            }
        };
        // A terminal whose Agent resumes shows its conversation, not the earlier output.
        if !pending.agent_resumes() {
            attach_read_seed(
                pending.terminal_mut(),
                reads.and_then(|reads| reads.into_seed()),
            );
        }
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
        let completed = coordinator.complete_panel_machine(pending, completion, current)?;
        riders.resume_held_agent(self, &coordinator, current, completed.agent_resume);
        Ok(completed.result)
    }

    /// The change `command` makes, with the Session's serving Workers' handles, where `left`
    /// names the terminals still running on a Host older than their Worker; its answer otherwise.
    fn probe_panel_machine(
        &self,
        command: &WorkbenchCommand,
        left: &[TerminalId],
    ) -> Result<
        (
            crate::session_coordinator::PanelMachineProbe,
            Vec<crate::worker_obcn_carrier::WorkerRequestHandle>,
        ),
        Box<WorkbenchCommandResult>,
    > {
        let busy = || {
            Box::new(unavailable(
                command,
                WorkbenchCommandUnavailableReason::ServerBusy,
            ))
        };
        let workers = self.workers.lock().map_err(|_| busy())?;
        let handles = workers.serving_handles();
        let serving: Vec<_> = handles.iter().filter_map(WorkerPlacement::of).collect();
        let coordinator = self.coordinator.lock().map_err(|_| busy())?;
        coordinator
            .panel_machine_probe(command, &serving, left)
            .map(|probe| (probe, handles))
    }
}

/// Whether `command` starts its terminal again on this computer.
fn to_this_computer(command: &WorkbenchCommand) -> bool {
    matches!(
        &command.action,
        WorkbenchAction::PanelSetMachine { machine, .. }
            | WorkbenchAction::PanelSetMachineIfIdle { machine, .. }
            if *machine == WorkbenchPlacement::Local
    )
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
