//! Joins checkpoint membership and retained launch state to prepare exact terminal restoration
//! requests and checkpoint directory facts, and settles a restored terminal's launch. It does not
//! read storage, launch a terminal, or adopt a physical terminal from another incarnation.

use super::{
    PostcommitCoordinationError, SessionCoordinator, presentation_binding,
    process_observation::GOING_DOWN,
};
use crate::terminal_coordinator::{
    Completion, CreateInputs, PendingOperation, WorkerPlacement, prompting_shell,
};
use orchbee_client_server_protocol::{
    Geometry, LaunchSelection, StartMode, TerminalCreateRequest, WorkerConstraint, WorkerId,
    WorkingDirectory,
};
use orchbee_server::{RestartProgram, TerminalFacts, WorkbenchRestoreTarget};
use orchbee_workbench_protocol::{
    PresentationBinding, TerminalPresentationId, WorkbenchTerminalGeometry,
    WorkbenchTerminalOutcome,
};
use std::{io, time::Instant};

/// A bound terminal and the directory a save keeps for it.
type BoundDirectory = (
    PresentationBinding,
    orchbee_workbench_protocol::WorkbenchDirectoryPath,
);

/// What a save makes of an Agent or a terminal that ended no longer than [`GOING_DOWN`] before it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum JustEnded {
    /// It ended: the save belongs to the Session's own stop, until which all of it was watched.
    /// Only what ended as shortly before the Session lost sight of its terminal counts as still
    /// there.
    Ended,
    /// It counts as still there, since it may have ended because its computer goes down. No other
    /// save may follow.
    StillThere,
}

/// Where a checkpoint terminal stands.
#[derive(Clone, Copy)]
struct Standing {
    /// It is one of a remote node.
    on_node: bool,
    /// Its Host no longer runs it, and nothing took its place yet.
    gone: bool,
}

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
        self.observation_targets(|at| !at.on_node && !at.gone)
    }

    /// The live terminals of the Session's remote nodes and their exact targets, whose kept output
    /// a background save captures through each node's Worker; nothing else of them is observed.
    pub(crate) fn node_output_targets(&self) -> io::Result<Vec<super::ProcessObservationTarget>> {
        self.observation_targets(|at| at.on_node && !at.gone)
            .map(|(_, targets)| targets)
    }

    /// The terminals a save records the Agents of besides this computer's live ones, and their
    /// exact targets: those of the Session's remote nodes, also while a node cannot be reached, and
    /// on every machine those their Host no longer runs.
    pub(crate) fn other_agent_targets(&self) -> io::Result<Vec<super::ProcessObservationTarget>> {
        self.observation_targets(|at| at.on_node || at.gone)
            .map(|(_, targets)| targets)
    }

    /// The exact target of the checkpoint terminal `binding` names, on whichever machine and also
    /// where its Host no longer runs it.
    pub(super) fn agent_target(
        &self,
        binding: &PresentationBinding,
    ) -> Option<super::ProcessObservationTarget> {
        let (_, targets) = self.observation_targets(|_| true).ok()?;
        targets
            .into_iter()
            .find(|target| target.binding == *binding)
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

    /// The checkpoint terminals, live or gone, whose standing `admits` takes, and their exact
    /// targets. One that a Close removes is neither.
    fn observation_targets(
        &self,
        admits: impl Fn(Standing) -> bool,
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
            let standing = Standing {
                on_node: nodes.contains(&fact.binding().worker_id),
                gone: (self.terminals).terminal_gone(terminal_id, fact.worker_id()),
            };
            let there = if standing.gone {
                !self.binding_has_close(fact.binding())
            } else {
                self.target_lifecycle(target) == super::TargetLifecycle::Unfenced
            };
            if there && admits(standing) {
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
        just_ended: JustEnded,
    ) -> io::Result<Vec<u8>> {
        let recent = self
            .agent_catalogs
            .as_ref()
            .map(|catalogs| catalogs.recent())
            .unwrap_or_default();
        let workbench = self
            .workbench
            .as_ref()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?;
        let mut terminals = self.terminal_facts(&workbench.terminal_restart_bindings());
        let directories = self.with_known_directories(worker, directories, &terminals);
        self.take_for_still_there(&mut terminals, just_ended);
        workbench
            .checkpoint_with_terminal_facts(
                worker,
                &directories,
                agent_sessions,
                outputs,
                &recent,
                &terminals,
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
            self.terminals.note_end(target, end, Instant::now());
        }
    }

    /// The terminals that ended no longer than [`GOING_DOWN`] before their remote node was lost, or
    /// where `just_ended` takes that for still there, before this moment.
    fn just_ended_terminals(
        &self,
        just_ended: JustEnded,
    ) -> impl Iterator<Item = orchbee_capability_node_protocol::TerminalOperationAuthorization>
    {
        let now = (just_ended == JustEnded::StillThere).then(Instant::now);
        (self.terminals.binding_facts())
            .filter(move |facts| {
                let seen_until = self.node_lost(facts.authorization).or(now);
                (facts.end.zip(seen_until))
                    .is_some_and(|((_, at), seen)| seen.saturating_duration_since(at) < GOING_DOWN)
            })
            .map(|facts| facts.authorization)
    }

    /// Takes the ends that count for nothing by `just_ended` out of `terminals`.
    pub(super) fn take_for_still_there(
        &self,
        terminals: &mut TerminalFacts,
        just_ended: JustEnded,
    ) {
        let still: Vec<_> = self
            .just_ended_terminals(just_ended)
            .filter_map(presentation_binding)
            .collect();
        terminals.ends.retain(|(ended, _)| !still.contains(ended));
    }

    /// How many Agents and terminals a save counts as [still there](JustEnded::StillThere) now. Once
    /// that changes, a save says something else.
    pub(crate) fn just_ended(&self) -> usize {
        self.just_left_runs() + self.just_ended_terminals(JustEnded::StillThere).count()
    }

    /// What the Session knows of each of `bindings`, on whichever machine it runs: how its terminal
    /// ended, if it did, what a restart starts for one created with a program of its own, and the
    /// folder one on a remote node was last in.
    pub(super) fn terminal_facts(&self, bindings: &[PresentationBinding]) -> TerminalFacts {
        let mut terminals = TerminalFacts {
            node_directories: self.node_directories(bindings),
            ..TerminalFacts::default()
        };
        for facts in self.terminals.binding_facts() {
            if facts.end.is_none() && facts.restart_program.is_none() {
                continue;
            }
            let Some(binding) = presentation_binding(facts.authorization)
                .filter(|binding| bindings.contains(binding))
            else {
                continue;
            };
            if let Some(program) = facts.restart_program {
                terminals.programs.push((binding.clone(), program.clone()));
            }
            if let Some((end, _)) = facts.end {
                terminals.ends.push((binding, end));
            }
        }
        terminals
    }

    /// The folder each terminal of `bindings` on a remote node [opens in again](Self::opens_in): the
    /// one it still awaits, else by the one last sampled from it, which stays known while its machine
    /// cannot be reached, else the one its creation started it in, since no save samples a remote
    /// node afresh.
    fn node_directories(&self, bindings: &[PresentationBinding]) -> Vec<BoundDirectory> {
        let Some(workbench) = self.workbench.as_ref() else {
            return Vec::new();
        };
        let nodes = workbench.node_workers();
        let on_nodes: Vec<_> = bindings
            .iter()
            .filter(|binding| nodes.contains(&binding.worker_id))
            .cloned()
            .collect();
        // Terminals whose registration cannot be read keep the folders they retained.
        self.agent_registration_for_bindings(&on_nodes)
            .unwrap_or_default()
            .iter()
            .filter_map(|fact| {
                let binding = fact.binding();
                let directory = self
                    .awaited_folder(binding)
                    .cloned()
                    .or_else(|| self.opens_in(binding, self.sampled_directory(fact)))
                    .or_else(|| self.terminal_launch_directory(binding))?;
                Some((binding.clone(), directory))
            })
            .collect()
    }

    /// The folder each terminal [opens in again](Self::opens_in) by the `observed` one, and that of
    /// each terminal of `worker` no observation names one for: the one its Host no longer runs was
    /// last seen in, and the one its creation started one in that ended, as `terminals` says, since
    /// an ended terminal reports none of its own.
    fn with_known_directories(
        &self,
        worker: &orchbee_workbench_protocol::WorkerId,
        observed: &[BoundDirectory],
        terminals: &TerminalFacts,
    ) -> Vec<BoundDirectory> {
        let mut directories = observed.to_vec();
        let gone = self.observation_targets(|at| at.gone && !at.on_node);
        let gone = gone.map(|(_, gone)| gone).unwrap_or_default();
        for (binding, path) in self.cached_checkpoint_directories(&gone) {
            if !directories.iter().any(|(named, _)| *named == binding) {
                directories.push((binding, path));
            }
        }
        for facts in self.terminals.binding_facts() {
            let Some(path) = facts.end.and(facts.launch_directory).and_then(|directory| {
                orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(directory.as_str()).ok()
            }) else {
                continue;
            };
            if let Some(binding) = presentation_binding(facts.authorization)
                && &binding.worker_id == worker
                && terminals.ends.iter().any(|(ended, _)| *ended == binding)
                && !directories.iter().any(|(named, _)| *named == binding)
            {
                directories.push((binding, path));
            }
        }
        (directories.into_iter())
            .filter_map(|(binding, path)| {
                let path = self.opens_in(&binding, Some(path))?;
                Some((binding, path))
            })
            .collect()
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
    /// `end` names, or ran a command. Only used while this entire coordinator is unpublished.
    pub(crate) fn hold_ended_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        end: orchbee_workbench_protocol::PresentationTerminalEnd,
    ) -> io::Result<()> {
        self.workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?
            .hold_ended_terminal(target, end, None)
            .map(drop)
            .map_err(io::Error::other)
    }

    /// Only used while this entire coordinator is unpublished; no launch IPC is performed here. A
    /// retained Agent reference still pending for `target` resumes in the new terminal.
    pub(crate) fn prepare_checkpoint_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        inputs: CreateInputs,
        cwd: Option<WorkingDirectory>,
    ) -> io::Result<Box<PendingOperation>> {
        let agent = self.has_pending_agent_session(target.presentation_id());
        self.prepare_restore_binding(target, inputs, cwd, agent)
            .map(|(pending, _binding, _revision)| pending)
    }

    /// Reserves one restored terminal and binds `target` to it, committing both owners under this
    /// one gate. Startup restore and a held restore share it, so both launch the same request: the
    /// program the terminal was created with, where a restart starts it again, else the captured
    /// default program. Where an Agent resumes, `agent`, a program that comes to no shell's prompt
    /// gives way to the default one, and such a default one to the System shell.
    pub(crate) fn prepare_restore_binding(
        &mut self,
        target: &WorkbenchRestoreTarget,
        inputs: CreateInputs,
        cwd: Option<WorkingDirectory>,
        agent: bool,
    ) -> io::Result<(
        Box<PendingOperation>,
        orchbee_workbench_protocol::PresentationBinding,
        orchbee_workbench_protocol::WorkbenchRevision,
    )> {
        let (Some(reference), Some(expiry), Some(worker), capture) = inputs.into_parts() else {
            return Err(io::Error::other("restore admission inputs unavailable"));
        };
        let capture = if agent { capture.for_agent() } else { capture };
        let workbench = self
            .workbench
            .as_mut()
            .ok_or_else(|| io::Error::other("Workbench unavailable"))?;
        let worker_id = WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(worker.worker_id.as_bytes())
        ))
        .map_err(io::Error::other)?;
        let launch = restarted_launch(target.restored_program(), agent)?;
        let again = launch.is_some();
        let mut terminal = self
            .terminals
            .plan_create(
                TerminalCreateRequest::new(
                    reference.clone(),
                    Some(WorkerConstraint::Exact { worker_id }),
                    cwd,
                    StartMode::Immediate {
                        geometry: Geometry::new(80, 24, 8, 16).map_err(io::Error::other)?,
                    },
                    launch,
                ),
                Some(worker),
                Some(expiry),
                &capture,
            )
            .map_err(|_| io::Error::other("restored terminal reservation unavailable"))?;
        if again {
            // Its launch profile may be gone, yet the next restart starts it again too.
            terminal.start_again();
        }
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

/// The launch that starts `program` again; none for the default program, which also takes the place
/// of a command and, where an Agent resumes, `agent`, of a program that comes to no shell's prompt.
pub(super) fn restarted_launch(
    program: Option<&RestartProgram>,
    agent: bool,
) -> io::Result<Option<LaunchSelection>> {
    match program {
        Some(RestartProgram::Same(launch))
            if !agent || prompting_shell(launch.executable(), launch.arguments()).is_some() =>
        {
            LaunchSelection::new(launch.executable().to_owned(), launch.arguments().to_vec())
                .map(Some)
                .map_err(io::Error::other)
        }
        _ => Ok(None),
    }
}
