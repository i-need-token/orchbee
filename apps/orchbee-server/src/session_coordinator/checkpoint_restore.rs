//! Joins checkpoint membership and retained launch state to prepare exact terminal restoration
//! requests and checkpoint directory facts, and settles a restored terminal's launch. It does not
//! read storage, launch a terminal, or adopt a physical terminal from another incarnation.

use super::{PostcommitCoordinationError, SessionCoordinator, presentation_binding};
use crate::terminal_coordinator::{Completion, CreateInputs, PendingOperation, WorkerPlacement};
use orchbee_client_server_protocol::{
    Geometry, StartMode, TerminalCreateRequest, WorkerConstraint, WorkerId, WorkingDirectory,
};
use orchbee_server::WorkbenchRestoreTarget;
use orchbee_workbench_protocol::{
    PresentationBinding, TerminalPresentationId, WorkbenchTerminalGeometry,
    WorkbenchTerminalOutcome,
};
use std::io;

/// A bound terminal and the directory a save keeps for it.
type BoundDirectory = (
    PresentationBinding,
    orchbee_workbench_protocol::WorkbenchDirectoryPath,
);
/// A bound terminal and how it ended.
type BoundEnd = (
    PresentationBinding,
    orchbee_workbench_protocol::PresentationTerminalEnd,
);
impl SessionCoordinator {
    /// The last identity the Session gave out, which a checkpoint keeps.
    pub(crate) fn identity_mark(&self) -> u128 {
        self.workbench
            .as_ref()
            .map_or(0, orchbee_server::WorkbenchAuthority::identity_mark)
    }

    pub(crate) fn checkpoint_revision(
        &self,
    ) -> io::Result<orchbee_workbench_protocol::WorkbenchRevision> {
        self.workbench
            .as_ref()
            .map(|workbench| workbench.snapshot().revision)
            .ok_or_else(|| io::Error::other("Workbench unavailable"))
    }

    /// The checkpoint's live terminals and their exact targets, a remote node's left out.
    pub(crate) fn checkpoint_observation_targets(
        &self,
    ) -> io::Result<(
        orchbee_workbench_protocol::WorkbenchRevision,
        Vec<super::ProcessObservationTarget>,
    )> {
        self.observation_targets(false)
    }

    /// The live terminals of the Session's remote nodes and their exact targets, whose kept output
    /// a background save captures through each node's Worker; nothing else of them is observed.
    pub(crate) fn node_output_targets(&self) -> io::Result<Vec<super::ProcessObservationTarget>> {
        self.observation_targets(true).map(|(_, targets)| targets)
    }

    /// Every terminal a Presentation of a remote node's Workspace shows, running or not, whose kept
    /// output the checkpoint names until that Presentation shows another.
    pub(crate) fn node_bindings(&self) -> Vec<orchbee_workbench_protocol::PresentationBinding> {
        let Some(workbench) = self.workbench.as_ref() else {
            return Vec::new();
        };
        let nodes = workbench.node_workers();
        workbench
            .terminal_restart_bindings()
            .into_iter()
            .filter(|binding| nodes.contains(&binding.worker_id))
            .collect()
    }

    /// The live checkpoint terminals of this computer's Worker, or of the Session's remote nodes
    /// with `on_nodes`, and their exact targets.
    fn observation_targets(
        &self,
        on_nodes: bool,
    ) -> io::Result<(
        orchbee_workbench_protocol::WorkbenchRevision,
        Vec<super::ProcessObservationTarget>,
    )> {
        use crate::terminal_coordinator::BindingViewerTarget;
        let workbench = self
            .workbench
            .as_ref()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?;
        let bindings = workbench.terminal_restart_bindings();
        let facts = self
            .agent_registration_for_bindings(&bindings)
            .map_err(|_| io::Error::other("checkpoint membership unavailable"))?;
        let nodes = workbench.node_workers();
        let mut targets = Vec::new();
        for fact in facts {
            if nodes.contains(&fact.binding().worker_id) != on_nodes {
                continue;
            }
            let terminal_id = u128::from_str_radix(fact.binding().terminal_id.as_str(), 16)
                .ok()
                .and_then(|id| {
                    orchbee_capability_node_protocol::TerminalId::from_bytes(id.to_be_bytes()).ok()
                })
                .ok_or_else(|| io::Error::other("checkpoint terminal identity invalid"))?;
            let target = BindingViewerTarget {
                terminal_id,
                identity: fact.identity(),
                worker: crate::terminal_coordinator::WorkerPlacement {
                    worker_id: fact.worker_id(),
                    generation: fact.worker_generation(),
                },
            };
            if self.target_lifecycle(target) == super::TargetLifecycle::Unfenced {
                targets.push(super::ProcessObservationTarget {
                    session_id: workbench.session_id().clone(),
                    binding: fact.binding().clone(),
                    target,
                });
            }
        }
        Ok((workbench.snapshot().revision, targets))
    }

    pub(crate) fn checkpoint_with_observations(
        &self,
        worker: &orchbee_workbench_protocol::WorkerId,
        directories: &[(
            orchbee_workbench_protocol::PresentationBinding,
            orchbee_workbench_protocol::WorkbenchDirectoryPath,
        )],
        agent_sessions: Option<
            &[(
                orchbee_workbench_protocol::PresentationBinding,
                orchbee_server::RetainedAgentSession,
            )],
        >,
        outputs: Option<&[(orchbee_workbench_protocol::PresentationBinding, u64)]>,
    ) -> io::Result<Vec<u8>> {
        let recent = self
            .agent_catalog
            .as_ref()
            .map(|catalog| catalog.recent())
            .unwrap_or_default();
        let workbench = self
            .workbench
            .as_ref()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?;
        let (directories, ends) = self.ended_terminals(workbench, worker, directories);
        workbench
            .checkpoint_with_terminal_ends(
                worker,
                &directories,
                agent_sessions,
                outputs,
                &recent,
                &ends,
            )
            .map_err(io::Error::other)
    }

    /// Records the end the Host settled for `target`, which a viewer has just validated, while it
    /// is still the Session's unfenced terminal. The checkpoint names it, so a restore holds that
    /// terminal's Presentation ended instead of starting it again.
    pub(crate) fn note_terminal_end(
        &mut self,
        target: crate::terminal_coordinator::BindingViewerTarget,
        end: orchbee_workbench_protocol::PresentationTerminalEnd,
    ) {
        if self.target_lifecycle(target) == super::TargetLifecycle::Unfenced {
            self.terminals.note_end(target, end);
        }
    }

    /// How each bound terminal of `worker` that ended ended, and `observed` with the directory its
    /// creation started each such terminal in where no observation names one: an ended terminal
    /// reports no directory of its own.
    fn ended_terminals(
        &self,
        workbench: &orchbee_server::WorkbenchAuthority,
        worker: &orchbee_workbench_protocol::WorkerId,
        observed: &[BoundDirectory],
    ) -> (Vec<BoundDirectory>, Vec<BoundEnd>) {
        let bound = workbench.terminal_restart_bindings();
        let mut directories = observed.to_vec();
        let mut ends = Vec::new();
        for facts in self.terminals.binding_facts() {
            let Some(end) = facts.end else {
                continue;
            };
            let Some(binding) = presentation_binding(facts.authorization)
                .filter(|binding| &binding.worker_id == worker && bound.contains(binding))
            else {
                continue;
            };
            if !directories.iter().any(|(named, _)| named == &binding)
                && let Some(path) = facts.launch_directory.and_then(|directory| {
                    orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(directory.as_str())
                        .ok()
                })
            {
                directories.push((binding.clone(), path));
            }
            ends.push((binding, end));
        }
        (directories, ends)
    }

    /// Every bound checkpoint member and the Presentation it shows.
    pub(crate) fn checkpoint_presentations(
        &self,
    ) -> Vec<(
        orchbee_workbench_protocol::PresentationBinding,
        orchbee_workbench_protocol::TerminalPresentationId,
    )> {
        self.workbench
            .as_ref()
            .map(orchbee_server::WorkbenchAuthority::terminal_restart_presentations)
            .unwrap_or_default()
    }

    /// The kept output token a held, still unbound Presentation would replay.
    pub(crate) fn restart_output(
        &self,
        presentation_id: &orchbee_workbench_protocol::TerminalPresentationId,
    ) -> Option<u64> {
        self.workbench.as_ref()?.restart_output(presentation_id)
    }

    /// Keeps `target` unbound in its place because the directory it would start in is
    /// unavailable. Only used while this entire coordinator is unpublished.
    pub(crate) fn hold_checkpoint_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        directory: orchbee_workbench_protocol::WorkbenchDirectoryPath,
        agent_resume: bool,
    ) -> io::Result<()> {
        self.workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?
            .hold_restored_terminal(target, directory, agent_resume)
            .map(drop)
            .map_err(io::Error::other)
    }

    /// Keeps `target` unbound in its place because its terminal had ended before the restart, as
    /// `end` names. Only used while this entire coordinator is unpublished.
    pub(crate) fn hold_ended_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        end: orchbee_workbench_protocol::PresentationTerminalEnd,
    ) -> io::Result<()> {
        self.workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?
            .hold_ended_terminal(target, end)
            .map(drop)
            .map_err(io::Error::other)
    }

    /// Only used while this entire coordinator is unpublished; no launch IPC is performed here.
    pub(crate) fn prepare_checkpoint_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        inputs: CreateInputs,
        cwd: Option<WorkingDirectory>,
    ) -> io::Result<Box<PendingOperation>> {
        self.prepare_restore_binding(target, inputs, cwd)
            .map(|(pending, _binding, _revision)| pending)
    }

    /// Reserves one restored terminal and binds `target` to it, committing both owners under this
    /// one gate. Startup restore and a held restore share it, so both launch the same request.
    pub(crate) fn prepare_restore_binding(
        &mut self,
        target: &WorkbenchRestoreTarget,
        inputs: CreateInputs,
        cwd: Option<WorkingDirectory>,
    ) -> io::Result<(
        Box<PendingOperation>,
        orchbee_workbench_protocol::PresentationBinding,
        orchbee_workbench_protocol::WorkbenchRevision,
    )> {
        let (Some(reference), Some(expiry), Some(worker), capture) = inputs.into_parts() else {
            return Err(io::Error::other("restore admission inputs unavailable"));
        };
        let workbench = self
            .workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?;
        let worker_id = WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(worker.worker_id.as_bytes())
        ))
        .map_err(io::Error::other)?;
        let terminal = self
            .terminals
            .plan_create(
                TerminalCreateRequest::new(
                    reference.clone(),
                    Some(WorkerConstraint::Exact { worker_id }),
                    cwd,
                    StartMode::Immediate {
                        geometry: Geometry::new(80, 24, 8, 16).map_err(io::Error::other)?,
                    },
                    // A checkpoint retains no launch selection: every restored terminal starts the
                    // captured default program.
                    None,
                ),
                Some(worker),
                Some(expiry),
                &capture,
            )
            .map_err(|_| io::Error::other("restored terminal reservation unavailable"))?;
        let binding = presentation_binding(terminal.authorization())
            .ok_or_else(|| io::Error::other("restored terminal binding unavailable"))?;
        let rebind = workbench
            .prepare_restored_terminal(target, binding.clone(), terminal.launch_program().cloned())
            .map_err(io::Error::other)?;
        let pending = terminal.commit();
        let revision = rebind.commit();
        Ok((pending, binding, revision))
    }

    /// Settles the one dispatched launch of a terminal `prepare_restore_binding` reserved for
    /// `presentation_id`, bound as `binding`, and records a known failure on that Presentation, as
    /// any creation does; the terminal's outcome. Nothing here retries.
    pub(super) fn settle_restored_launch(
        &mut self,
        terminal: Box<PendingOperation>,
        completion: Completion,
        current_worker: Option<WorkerPlacement>,
        presentation_id: &TerminalPresentationId,
        binding: &PresentationBinding,
    ) -> Result<WorkbenchTerminalOutcome, PostcommitCoordinationError> {
        let reference = terminal.create_reference().clone();
        let directory_cause =
            super::tab_create::launch_directory_cause(terminal.command(), &completion);
        let message = self
            .complete(terminal, completion, current_worker)
            .map_err(|_mismatch| PostcommitCoordinationError)?;
        // The restored launch geometry `prepare_restore_binding` requested.
        let geometry = WorkbenchTerminalGeometry::new(80, 24, 8, 16)
            .map_err(|_| PostcommitCoordinationError)?;
        let outcome = super::tab_create::terminal_outcome(&reference, geometry, &message)
            .ok_or(PostcommitCoordinationError)?;
        if let Some(workbench) = self.workbench.as_mut() {
            super::tab_create::record_launch_failure(
                workbench,
                &outcome,
                presentation_id,
                binding,
                None,
                directory_cause,
            );
        }
        Ok(outcome)
    }
}
