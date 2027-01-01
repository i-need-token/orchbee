//! Prepares and settles the terminals the Session starts again on a remote node once a Worker of
//! that node serves: each Presentation whose terminal runs on that machine left unbound is reserved
//! a terminal on that Worker and bound to it under the Session gate, as a restore binds one, and
//! each that still shows a terminal the node's Host no longer runs is replaced by a fresh
//! Presentation bound to the new one, whose old binding retires. A terminal that ended only just
//! before its node was lost ended with its machine and starts again too. One whose terminal had
//! ended or ran a command is held ended instead, as a restore holds one of this computer, unless
//! the Agent that was in it comes back, whose reference the new one's Presentation keeps until the
//! caller has it resumed. Each launch settles as a restored one does. While a stop recorded for a
//! terminal of the node still waits, nothing is reopened there, since that terminal may still run
//! and no Presentation names it, and a Presentation whose terminal the machine stopped is never
//! reopened. It sends nothing to a Worker and never decides when a node serves.

use super::{JustEnded, PostcommitCoordinationError, SessionCoordinator};
use crate::terminal_coordinator::{Completion, CreateInputs, PendingOperation, WorkerPlacement};
use orchbee_capability_node_protocol::TerminalOperationAuthorization;
use orchbee_client_server_protocol::WorkingDirectory;
use orchbee_server::{
    RetainedAgentSession, TerminalAgentBinding, TerminalFacts, WorkbenchRestoreTarget,
};
use orchbee_workbench_protocol::{
    PresentationBinding, PresentationTerminalEnd, TerminalPresentationId, TerminalRuntimeStop,
    TerminalRuntimeStopReason, WorkbenchDirectoryPath, WorkbenchMachineId,
    WorkbenchTerminalOutcome, WorkerId,
};
use std::{collections::BTreeMap, io, time::Instant};

/// Each Worker of a remote node that was lost while it served terminals of the Session, and when.
pub(super) type NodeLosses = Vec<(WorkerPlacement, Instant)>;

/// Each terminal that started elsewhere because its machine could not tell whether it still has the
/// folder the terminal was last in, or did not find the one an Agent was in there.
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
    /// Notes that the channel of `lost`, the Worker that served a remote node, ended `now`: nothing
    /// is seen of its terminals from then on.
    pub(crate) fn note_node_loss(&mut self, lost: WorkerPlacement, now: Instant) {
        let terminals = &self.terminals;
        (self.node_losses).retain(|(earlier, _)| {
            *earlier != lost
                && (terminals.binding_facts())
                    .any(|facts| placement_of(facts.authorization) == *earlier)
        });
        self.node_losses.push((lost, now));
    }

    /// When the remote node was lost that `worker` served, if it was: no Worker has served the
    /// terminals bound to it since.
    fn lost_at(&self, worker: WorkerPlacement) -> Option<Instant> {
        (self.node_losses.iter())
            .find(|(lost, _)| *lost == worker)
            .map(|(_, at)| *at)
    }

    /// When the remote node of `terminal` was lost, if no Worker has served that terminal since.
    pub(super) fn node_lost(&self, terminal: TerminalOperationAuthorization) -> Option<Instant> {
        self.lost_at(placement_of(terminal))
    }

    /// Whether nothing shows any more how `terminal` is: its remote node was lost and no Worker has
    /// served it since, or its Host no longer runs it. Its machine may have started again.
    pub(super) fn out_of_reach(&self, terminal: &TerminalAgentBinding) -> bool {
        let generation = terminal.worker_generation;
        super::terminal_retirement::physical_ids(&terminal.binding).is_some_and(
            |(id, worker_id)| {
                let served_by = WorkerPlacement {
                    worker_id,
                    generation,
                };
                self.lost_at(served_by).is_some() || self.terminals.terminal_gone(id, worker_id)
            },
        )
    }

    /// Each remote machine some unbound Presentation runs its terminal on, which the Session starts
    /// there again once that machine's node serves, with the Worker id the Session's Directories
    /// name for that node, if any.
    pub(crate) fn nodes_to_reopen(&self) -> Vec<(WorkbenchMachineId, Option<WorkerId>)> {
        self.workbench
            .as_ref()
            .map(orchbee_server::WorkbenchAuthority::nodes_to_reopen)
            .unwrap_or_default()
    }

    /// Holds ended each unbound Presentation of a remote machine whose terminal had ended before
    /// the restart or ran a command, so that no node is reached for one that starts nothing. One
    /// that ran a command in which an Agent was comes back with that Agent where Agents resume,
    /// `resumes`, and where they do not or the terminal had ended, its Agent reference is dropped.
    /// `owner`, this computer's Worker, stands in for the node's where no Directory names it. Only
    /// used while this entire coordinator is unpublished.
    pub(crate) fn hold_ended_node_terminals(
        &mut self,
        owner: &WorkerId,
        resumes: bool,
    ) -> io::Result<()> {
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
                let resumes = resumes && target.restored_end().is_none();
                let agent = if resumes {
                    workbench
                        .pending_agent_session(target.presentation_id())
                        .is_some()
                } else {
                    workbench.take_pending_agent_session(target.presentation_id());
                    false
                };
                if let Some(end) = target.held_end().filter(|_| !agent) {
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
        let mut terminals = self.terminal_facts(&gone);
        self.take_for_still_there(&mut terminals, JustEnded::Ended);
        self.workbench
            .as_ref()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?
            .node_restoration_targets(machine, &owner, &gone, &terminals)
            .map_err(io::Error::other)
    }

    /// Holds `target` ended in its place as `end` names, or replaces the Presentation that still
    /// shows the binding it replaces, which then retires, by a fresh one held so, which names
    /// `output` as its kept output; the held Presentation, in which no Agent resumes.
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
        self.take_pending_agent_session(target.presentation_id());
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
    /// the terminal was last in when `cwd` stands in for it. `agent` is the reference the bound
    /// Presentation keeps pending, in the place of any it had.
    pub(crate) fn prepare_node_reopen(
        &mut self,
        target: &WorkbenchRestoreTarget,
        inputs: CreateInputs,
        cwd: Option<WorkingDirectory>,
        awaited: Option<&WorkbenchDirectoryPath>,
        agent: Option<RetainedAgentSession>,
    ) -> io::Result<PendingNodeReopen> {
        if inputs
            .worker()
            .is_some_and(|worker| self.terminals.holds_recorded_stop(worker.worker_id))
        {
            return Err(io::Error::other("a recorded stop still waits on the node"));
        }
        // One that waits for the folder its Agent was in starts as it did, without it.
        let resumes = agent.is_some() && awaited.is_none();
        let (terminal, binding, _revision) =
            self.prepare_restore_binding(target, inputs, cwd, resumes)?;
        self.take_pending_agent_session(target.presentation_id());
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
        if let (Some(agent), Some(workbench)) = (agent, self.workbench.as_mut()) {
            workbench.return_pending_agent_session(&presentation_id, agent);
        }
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

    /// Notes that a sample found the terminal `binding` names in `directory`: once that is another
    /// folder than the one it started in, the terminal is where it was taken and awaits no other,
    /// nor the Agent that was in that one.
    pub(super) fn follow_awaited_folder(
        &mut self,
        binding: &PresentationBinding,
        directory: &WorkbenchDirectoryPath,
    ) {
        let terminal = super::process_observation::key(binding);
        if let Some(awaited) = self.awaited_folders.get_mut(&terminal)
            && awaited.started_in.get_or_insert_with(|| directory.clone()) != directory
        {
            self.awaited_folders.remove(&terminal);
            for (shown, presentation) in self.checkpoint_presentations() {
                if shown == *binding {
                    self.take_pending_agent_session(&presentation);
                }
            }
        }
    }

    /// Settles a reopened terminal's one launch and records a known failure on its Presentation;
    /// the Presentation, if the terminal started.
    pub(crate) fn complete_node_reopen(
        &mut self,
        pending: PendingNodeReopen,
        completion: Completion,
        current_worker: Option<WorkerPlacement>,
    ) -> Result<Option<TerminalPresentationId>, PostcommitCoordinationError> {
        let outcome = self.settle_restored_launch(
            pending.terminal,
            completion,
            current_worker,
            &pending.presentation_id,
            &pending.binding,
        )?;
        Ok(matches!(outcome, WorkbenchTerminalOutcome::Started { .. })
            .then_some(pending.presentation_id))
    }
}

/// The Worker generation `terminal` is bound to.
fn placement_of(terminal: TerminalOperationAuthorization) -> WorkerPlacement {
    WorkerPlacement {
        worker_id: terminal.worker_id(),
        generation: terminal.worker_generation(),
    }
}
