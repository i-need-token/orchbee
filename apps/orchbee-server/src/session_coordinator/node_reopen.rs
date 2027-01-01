//! Prepares and settles the terminals the Session starts again on a remote node once a Worker of
//! that node serves: each Presentation whose terminal runs on that machine left unbound is reserved
//! a terminal on that Worker and bound to it under the Session gate, as a restore binds one, and
//! each that still shows a terminal the node's Host no longer runs is replaced by a fresh
//! Presentation bound to the new one, whose old binding retires. One whose terminal had ended or
//! ran a command is held ended instead, as a restore holds one of this computer. Each launch settles
//! as a restored one does. While a stop recorded for a terminal of the node still waits, nothing is
//! reopened there, since that terminal may still run and no Presentation names it, and a
//! Presentation whose terminal the machine stopped is never reopened. It sends nothing to a Worker
//! and never decides when a node serves.

use super::{PostcommitCoordinationError, SessionCoordinator};
use crate::terminal_coordinator::{Completion, CreateInputs, PendingOperation, WorkerPlacement};
use orchbee_client_server_protocol::WorkingDirectory;
use orchbee_server::{TerminalFacts, WorkbenchRestoreTarget};
use orchbee_workbench_protocol::{
    PresentationBinding, PresentationTerminalEnd, TerminalPresentationId, TerminalRuntimeStop,
    TerminalRuntimeStopReason, WorkbenchDirectoryPath, WorkbenchMachineId,
    WorkbenchTerminalOutcome, WorkerId,
};
use std::{collections::BTreeMap, io};

/// Each terminal that started elsewhere because its machine could not tell whether it still has the
/// folder the terminal was last in.
pub(super) type AwaitedFolders = BTreeMap<(String, String), AwaitedFolder>;

/// The folder a reopened terminal was last in, which saves go on naming until the terminal leaves
/// the one it started in instead, so its next start asks for it again.
pub(super) struct AwaitedFolder {
    folder: WorkbenchDirectoryPath,
    /// Where the terminal was first seen; none before its first sample.
    started_in: Option<WorkbenchDirectoryPath>,
}

/// A terminal reserved on a remote node for an unbound Presentation and bound to it, waiting for
/// its dispatch to settle.
pub(crate) struct PendingNodeReopen {
    terminal: Box<PendingOperation>,
    presentation_id: TerminalPresentationId,
    binding: PresentationBinding,
}

impl PendingNodeReopen {
    pub(crate) fn command(&self) -> &orchbee_capability_node_protocol::CapabilityNodeMessage {
        self.terminal.command()
    }

    /// The reserved launch, which the kept output it replays is attached to.
    pub(crate) fn terminal_mut(&mut self) -> &mut PendingOperation {
        &mut self.terminal
    }
}

impl SessionCoordinator {
    /// Each remote machine some unbound Presentation runs its terminal on, which the Session starts
    /// there again once that machine's node serves, with the Worker id the Session's Directories
    /// name for that node, if any.
    pub(crate) fn nodes_to_reopen(&self) -> Vec<(WorkbenchMachineId, Option<WorkerId>)> {
        self.workbench
            .as_ref()
            .map(orchbee_server::WorkbenchAuthority::nodes_to_reopen)
            .unwrap_or_default()
    }

    /// Holds ended each unbound Presentation of a remote machine whose terminal had ended before the
    /// restart or ran a command, so that no node is reached for one that starts nothing. `owner`,
    /// this computer's Worker, stands in for the node's where no Directory names it. Only used while
    /// this entire coordinator is unpublished.
    pub(crate) fn hold_ended_node_terminals(&mut self, owner: &WorkerId) -> io::Result<()> {
        let workbench = self
            .workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?;
        for (machine, worker) in workbench.nodes_to_reopen() {
            let worker = worker.as_ref().unwrap_or(owner);
            let targets = workbench
                .node_restoration_targets(&machine, worker, &[], &TerminalFacts::default())
                .map_err(io::Error::other)?;
            for target in targets {
                if let Some(end) = target.held_end() {
                    workbench
                        .hold_ended_terminal(&target, end, None)
                        .map_err(io::Error::other)?;
                }
            }
        }
        Ok(())
    }

    /// The unbound Presentations whose terminals run on `machine`, whose node's Worker connects as
    /// `worker`, and those that still show a terminal its Host no longer runs, each to be started
    /// there again or held ended; none while a stop recorded for a terminal of that node still
    /// waits.
    pub(crate) fn node_reopen_targets(
        &self,
        machine: &WorkbenchMachineId,
        worker: orchbee_capability_node_protocol::WorkerId,
    ) -> io::Result<Vec<WorkbenchRestoreTarget>> {
        if self.terminals.holds_recorded_stop(worker) {
            return Ok(Vec::new());
        }
        self.node_targets(machine, worker)
    }

    /// Records that `machine` stopped, for `reason`, each Presentation [`Self::node_reopen_targets`]
    /// names whether or not a recorded stop waits: the node's terminals all ended. Returns the
    /// count of the stops' changes after it.
    pub(crate) fn stop_node_presentations(
        &mut self,
        worker: orchbee_capability_node_protocol::WorkerId,
        machine: &WorkbenchMachineId,
        reason: TerminalRuntimeStopReason,
    ) -> io::Result<u64> {
        let targets = self.node_targets(machine, worker)?;
        let stopped = targets
            .iter()
            .map(|target| target.presentation_id().clone());
        Ok(self
            .workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?
            .record_machine_stops(machine, stopped, reason))
    }

    /// Each Presentation whose terminal a machine stopped.
    pub(crate) fn machine_stops(&self) -> Vec<TerminalRuntimeStop> {
        self.workbench
            .as_ref()
            .map(orchbee_server::WorkbenchAuthority::machine_stops)
            .unwrap_or_default()
    }

    /// The count of the changes of the stops, which a checkpoint saves with the Workbench.
    pub(crate) fn machine_stop_changes(&self) -> u64 {
        self.workbench
            .as_ref()
            .map_or(0, orchbee_server::WorkbenchAuthority::machine_stop_changes)
    }

    fn node_targets(
        &self,
        machine: &WorkbenchMachineId,
        worker: orchbee_capability_node_protocol::WorkerId,
    ) -> io::Result<Vec<WorkbenchRestoreTarget>> {
        let owner = WorkerId::parse(&format!("{:032x}", u128::from_be_bytes(worker.as_bytes())))
            .map_err(io::Error::other)?;
        let gone: Vec<PresentationBinding> = self
            .terminals
            .gone_terminals(worker)
            .into_iter()
            .filter_map(super::presentation_binding)
            .collect();
        self.workbench
            .as_ref()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?
            .node_restoration_targets(machine, &owner, &gone, &self.terminal_facts(&gone))
            .map_err(io::Error::other)
    }

    /// Holds `target` ended in its place as `end` names, or replaces the Presentation that still
    /// shows the binding it replaces, which then retires, by a fresh one held so, which names
    /// `output` as its kept output; the held Presentation.
    pub(crate) fn hold_node_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        end: PresentationTerminalEnd,
        output: Option<u64>,
    ) -> io::Result<TerminalPresentationId> {
        let held = self
            .workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?
            .hold_ended_terminal(target, end, output)
            .map_err(io::Error::other)?;
        self.retire_replaced(target);
        Ok(held)
    }

    /// Retires the binding `target` replaced, which no committed Presentation shows any more.
    fn retire_replaced(&mut self, target: &WorkbenchRestoreTarget) {
        if let Some((terminal_id, worker_id)) = target
            .replaces()
            .and_then(super::terminal_retirement::physical_ids)
        {
            let _retired = self.terminals.retire_gone(terminal_id, worker_id);
        }
    }

    /// Reserves `target`'s terminal on the Worker `inputs` admit it on and binds the still unbound
    /// Presentation to it in one revision, or replaces the one that still shows the binding the
    /// target replaces, which then retires; no launch IPC is performed here. `awaited` is the folder
    /// the terminal was last in when `cwd` stands in for it.
    pub(crate) fn prepare_node_reopen(
        &mut self,
        target: &WorkbenchRestoreTarget,
        inputs: CreateInputs,
        cwd: Option<WorkingDirectory>,
        awaited: Option<&WorkbenchDirectoryPath>,
    ) -> io::Result<PendingNodeReopen> {
        if inputs
            .worker()
            .is_some_and(|worker| self.terminals.holds_recorded_stop(worker.worker_id))
        {
            return Err(io::Error::other("a recorded stop still waits on the node"));
        }
        // No Agent resumes on a remote node.
        let (terminal, binding, _revision) =
            self.prepare_restore_binding(target, inputs, cwd, false)?;
        self.retire_replaced(target);
        if let Some(folder) = awaited {
            self.awaited_folders.insert(
                super::process_observation::key(&binding),
                AwaitedFolder {
                    folder: folder.clone(),
                    started_in: None,
                },
            );
        }
        let presentation_id = self
            .workbench
            .as_ref()
            .and_then(|workbench| {
                workbench
                    .terminal_restart_presentations()
                    .into_iter()
                    .find(|(shown, _)| *shown == binding)
            })
            .map(|(_, presentation_id)| presentation_id)
            .ok_or_else(|| io::Error::other("reopened Presentation unavailable"))?;
        Ok(PendingNodeReopen {
            terminal,
            presentation_id,
            binding,
        })
    }

    /// The folder the terminal `binding` names was last in, while it still is where it started
    /// instead.
    pub(super) fn awaited_folder(
        &self,
        binding: &PresentationBinding,
    ) -> Option<&WorkbenchDirectoryPath> {
        let awaited = self
            .awaited_folders
            .get(&super::process_observation::key(binding))?;
        Some(&awaited.folder)
    }

    /// Notes that a sample found `terminal` in `directory`: once that is another folder than the
    /// one it started in, the terminal is where it was taken and awaits no other.
    pub(super) fn follow_awaited_folder(
        &mut self,
        terminal: &(String, String),
        directory: &WorkbenchDirectoryPath,
    ) {
        if let Some(awaited) = self.awaited_folders.get_mut(terminal)
            && awaited.started_in.get_or_insert_with(|| directory.clone()) != directory
        {
            self.awaited_folders.remove(terminal);
        }
    }

    /// Settles a reopened terminal's one launch and records a known failure on its Presentation;
    /// whether the terminal started.
    pub(crate) fn complete_node_reopen(
        &mut self,
        pending: PendingNodeReopen,
        completion: Completion,
        current_worker: Option<WorkerPlacement>,
    ) -> Result<bool, PostcommitCoordinationError> {
        let outcome = self.settle_restored_launch(
            pending.terminal,
            completion,
            current_worker,
            &pending.presentation_id,
            &pending.binding,
        )?;
        Ok(matches!(outcome, WorkbenchTerminalOutcome::Started { .. }))
    }
}
