//! Agent resume and output replay ride on a checkpoint: a save records each terminal's retained
//! Agent session and kept output, a restore resumes the one and replays the other, and a held
//! restore does both for its one Presentation. A restart in place of a terminal left on an older
//! Terminal Host does both too, as a restart would: it reads the terminal's Agent session and
//! recent output before that terminal stops. The Session's settings turn each on. Agent resume
//! rides through `resume`, and a Presentation whose Agent resumes replays no output. One setting
//! turns both on.
//! It does not sample directories or publish a checkpoint.

use super::super::LocalTerminalService;
use crate::{
    session_coordinator::{
        JustEnded, PendingHeldRestore, ProcessObservationTarget, SessionCoordinator,
    },
    terminal_coordinator::{PendingOperation, WorkerPlacement},
    terminal_output::TakenOver,
};
use orchbee_server::{RetainedAgentSession, WorkbenchRestoreTarget};
use orchbee_workbench_protocol::{
    PresentationBinding, PresentationTerminalEnd, TerminalPresentationId, UserSettingsValues,
    WorkbenchDirectoryPath, WorkerId,
};
use std::{
    io,
    sync::Arc,
    time::{Duration, Instant},
};

mod resume;
pub(super) use resume::{Resumes, resumes};

/// The kept output one restored Presentation replays before its program starts, if any.
pub(super) type Output = Option<RestoredOutput>;

pub(super) struct RestoredOutput {
    presentation_id: TerminalPresentationId,
    token: u64,
}

/// Earlier output a held Presentation shows when it starts, if any.
pub(in crate::local_terminal_service) type Seed = Option<Vec<u8>>;

/// What a restart in place carries from the terminal it replaces, read outside every gate while
/// that terminal still runs.
pub(in crate::local_terminal_service) struct RestartReads {
    entries: resume::Entries,
    seed: Seed,
}

impl RestartReads {
    /// The earlier output the new terminal shows before its program starts, if any.
    pub(in crate::local_terminal_service) fn into_seed(self) -> Seed {
        self.seed
    }
}

/// Whether Agent resume and output replay are on for one save or restore.
#[derive(Clone, Copy)]
pub(in crate::local_terminal_service) struct Riders {
    restore: bool,
}

impl Riders {
    /// The Session's current choice, read before the caller takes any lock.
    pub(in crate::local_terminal_service) fn current(service: &LocalTerminalService) -> Self {
        Self {
            restore: service.restores_terminals(),
        }
    }

    /// The startup read's choice, which decides a restore once.
    pub(super) fn startup(values: &UserSettingsValues) -> Self {
        Self {
            restore: values.restore_terminals,
        }
    }

    /// Agent resume, which the same setting turns on.
    const fn resume(self) -> resume::Resume {
        resume::Resume::new(self.restore)
    }

    /// What Agent resume reads for a save while no lock is held.
    pub(super) fn entries(self, service: &LocalTerminalService) -> resume::Entries {
        self.resume().entries(service)
    }

    /// Every bound checkpoint member and the Presentation it shows, which a final save captures
    /// output for.
    pub(super) fn presentations(
        self,
        service: &LocalTerminalService,
    ) -> io::Result<Vec<(PresentationBinding, TerminalPresentationId)>> {
        if !self.restore {
            return Ok(Vec::new());
        }
        Ok(service
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("coordinator failed"))?
            .checkpoint_presentations())
    }

    /// The final save's output capture, which spends at most half of what remains before
    /// `deadline`.
    pub(super) fn final_output(
        self,
        presentations: Vec<(PresentationBinding, TerminalPresentationId)>,
        deadline: Instant,
    ) -> FinalOutput {
        FinalOutput {
            replay: self.restore,
            presentations,
            deadline: Instant::now() + deadline.saturating_duration_since(Instant::now()) / 2,
            deadline_noted: false,
        }
    }

    /// The checkpoint of `coordinator`'s Workbench with these directories, recording each
    /// terminal's Agent session and kept output where those are on. A remote node's terminals
    /// keep their output whether or not they still run, for the node to replay where it starts them
    /// again.
    pub(super) fn checkpoint(
        self,
        service: &LocalTerminalService,
        coordinator: &mut SessionCoordinator,
        worker: &WorkerId,
        directories: &[(PresentationBinding, WorkbenchDirectoryPath)],
        targets: &[ProcessObservationTarget],
        entries: &resume::Entries,
        just_ended: JustEnded,
    ) -> io::Result<Vec<u8>> {
        let agents = (self.resume()).agent_sessions(coordinator, targets, entries, just_ended);
        let outputs =
            service.checkpoint_outputs(self.restore, targets, &coordinator.node_bindings());
        coordinator.checkpoint_with_observations(
            worker,
            directories,
            agents.as_deref(),
            outputs.as_deref(),
            just_ended,
        )
    }

    /// Whether a Presentation held for an unavailable directory keeps its Agent reference; one it
    /// does not keep is dropped.
    pub(super) fn hold_agent(
        self,
        coordinator: &mut SessionCoordinator,
        target: &WorkbenchRestoreTarget,
    ) -> bool {
        self.resume().hold_agent(coordinator, target)
    }

    /// Drops the Agent reference of a Presentation held because its terminal had ended: a shell
    /// reopened there resumes no Agent.
    pub(super) fn drop_agent(
        self,
        coordinator: &mut SessionCoordinator,
        target: &WorkbenchRestoreTarget,
    ) {
        coordinator.take_pending_agent_session(target.presentation_id());
    }

    /// Queues a restored Presentation's Agent reference to resume where it was recorded, or drops
    /// it; answers whether it queued one.
    pub(super) fn restore_agent(
        self,
        coordinator: &mut SessionCoordinator,
        target: &WorkbenchRestoreTarget,
        resumes: &mut Resumes,
    ) -> bool {
        self.resume().restore_agent(coordinator, target, resumes)
    }

    /// The kept output a restored Presentation replays, while replay is on. A Presentation whose
    /// Agent resumes replays none: the Agent shows its own conversation.
    pub(super) fn restored_output(self, target: &WorkbenchRestoreTarget, agent: bool) -> Output {
        target
            .restored_output()
            .filter(|_| self.restore && !agent)
            .map(|token| RestoredOutput {
                presentation_id: target.presentation_id().clone(),
                token,
            })
    }

    /// The kept output a Presentation a remote node starts again replays, while replay is on: the
    /// output kept in this run for the terminal it still shows, else the output it was restored
    /// with. It is read before the Presentation changes, while the checkpoint still names it, and
    /// is kept under the Presentation that showed it, which a fresh one may replace.
    pub(super) fn reopened_seed(
        self,
        service: &LocalTerminalService,
        target: &WorkbenchRestoreTarget,
    ) -> Seed {
        if !self.restore {
            return None;
        }
        let token = kept_output(service, target).or(target.restored_output())?;
        service.restored_output_seed(target.presentation_id(), token)
    }

    /// Holds the Presentation `target` of a remote node ended, as `end` names, instead of starting
    /// its terminal again. While replay is on, a fresh Presentation held in the place of one that
    /// still showed the terminal keeps the output kept for it, for the shell a person reopens there.
    pub(super) fn hold_node_terminal(
        self,
        service: &LocalTerminalService,
        target: &WorkbenchRestoreTarget,
        end: PresentationTerminalEnd,
    ) {
        let kept = kept_output(service, target)
            .filter(|_| self.restore)
            .and_then(|token| {
                service
                    .terminal_output()?
                    .take_over(target.presentation_id(), token)
            });
        let held = service.coordinator.lock().ok().and_then(|mut coordinator| {
            coordinator
                .hold_node_terminal(target, end, kept.as_ref().map(TakenOver::token))
                .ok()
        });
        if let (Some(kept), Some(held)) = (kept, held) {
            service.keep_taken_over(kept, &held);
        }
    }

    /// The kept output a held Presentation replays when it starts, read outside every gate.
    pub(in crate::local_terminal_service) fn held_seed(
        self,
        service: &LocalTerminalService,
        output: Option<&(TerminalPresentationId, u64)>,
    ) -> Seed {
        output
            .filter(|_| self.restore)
            .and_then(|(presentation, token)| service.restored_output_seed(presentation, *token))
    }

    /// What a restart in place of the terminal `binding` names, which `presentation` shows, carries
    /// to the terminal that replaces it, read outside every gate while it still runs: what Agent
    /// resume reads, and its recent output, captured now where the shared observer is free, else
    /// the output a save kept for it in this run. None while both are off.
    pub(in crate::local_terminal_service) fn restart_reads(
        self,
        service: &LocalTerminalService,
        binding: &PresentationBinding,
        presentation: &TerminalPresentationId,
    ) -> Option<RestartReads> {
        if !self.restore {
            return None;
        }
        service.capture_output_before_restart(binding, presentation);
        Some(RestartReads {
            entries: self.entries(service),
            seed: service.kept_output_seed(binding, presentation),
        })
    }

    /// The Agent reference a restart in place carries from the terminal `binding` names, which
    /// `presentation` shows, read under the coordinator gate before that terminal's stop is
    /// recorded; none without `reads`, as while Agent resume is off.
    pub(in crate::local_terminal_service) fn restart_agent(
        self,
        coordinator: &mut SessionCoordinator,
        binding: &PresentationBinding,
        presentation: &TerminalPresentationId,
        reads: Option<&RestartReads>,
    ) -> Option<RetainedAgentSession> {
        let reads = reads.filter(|_| self.restore)?;
        coordinator.replaced_agent_session(binding, presentation, &reads.entries)
    }

    /// Hands a held Presentation's retained Agent reference to the resume driver once its shell
    /// started where the reference was recorded. It joins the running driver or starts a new run;
    /// only a stopping Server refuses, and the final checkpoint then carries the reference.
    pub(in crate::local_terminal_service) fn resume_held_agent(
        self,
        service: &Arc<LocalTerminalService>,
        coordinator: &SessionCoordinator,
        current: Option<WorkerPlacement>,
        started: Option<(TerminalPresentationId, WorkbenchDirectoryPath)>,
    ) {
        self.resume()
            .resume_held_agent(service, coordinator, current, started);
    }
}

/// The output kept in this run for the terminal the Presentation of `target` still shows, if any.
fn kept_output(service: &LocalTerminalService, target: &WorkbenchRestoreTarget) -> Option<u64> {
    let shown = target.replaces()?;
    service
        .terminal_output()?
        .tokens_for(std::slice::from_ref(shown))
        .first()
        .map(|(_, token)| *token)
}

/// One final save's output capture across its terminals.
pub(super) struct FinalOutput {
    replay: bool,
    presentations: Vec<(PresentationBinding, TerminalPresentationId)>,
    deadline: Instant,
    deadline_noted: bool,
}

impl FinalOutput {
    /// Captures `target`'s output; past the capture deadline each terminal keeps its previous
    /// file and the save goes on.
    pub(super) fn capture(
        &mut self,
        service: &LocalTerminalService,
        target: &ProcessObservationTarget,
    ) -> io::Result<()> {
        if !self.replay {
            return Ok(());
        }
        if Instant::now() >= self.deadline {
            if !self.deadline_noted {
                self.deadline_noted = true;
                eprintln!(
                    "orchbee-server diagnostic component=checkpoint operation=terminal-output stage=final-capture cause=deadline"
                );
            }
            return Ok(());
        }
        let presentation = self
            .presentations
            .iter()
            .find(|(binding, _)| binding == &target.binding)
            .map(|(_, presentation)| presentation);
        let pending = service.capture_final_output(target, presentation);
        service.settle_checkpoint_viewer(pending)
    }
}

/// Attaches a restored launch's kept output, which reaches the Host before the program's first
/// byte; a file that cannot replay here is never attached elsewhere.
pub(super) fn attach_seed(
    service: &LocalTerminalService,
    terminal: &mut PendingOperation,
    output: Output,
) {
    let seed = output
        .and_then(|output| service.restored_output_seed(&output.presentation_id, output.token));
    attach_read_seed(terminal, seed);
}

/// Attaches kept output already read to a launch, which reaches the Host before the program's
/// first byte.
pub(in crate::local_terminal_service) fn attach_read_seed(
    terminal: &mut PendingOperation,
    seed: Seed,
) {
    if let Some(seed) = seed
        && terminal.set_output_seed(seed).is_err()
    {
        eprintln!(
            "orchbee-server diagnostic component=checkpoint operation=terminal-output stage=seed cause=refused"
        );
    }
}

/// Attaches a held Presentation's kept output to its reserved launch.
pub(in crate::local_terminal_service) fn attach_held_seed(
    pending: &mut PendingHeldRestore,
    seed: Seed,
) {
    if let Some(seed) = seed {
        pending.set_output_seed(seed);
    }
}

/// Captures kept output for the next background save within `budget`, while replay is on.
pub(super) fn capture_background(service: &LocalTerminalService, budget: Duration) {
    if service.restores_terminals() {
        service.capture_terminal_output(Instant::now() + budget);
    }
}

/// Removes every kept file a committed save no longer names.
pub(super) fn after_save(service: &LocalTerminalService, bytes: &[u8]) {
    service.terminal_output_after_save(bytes);
}
