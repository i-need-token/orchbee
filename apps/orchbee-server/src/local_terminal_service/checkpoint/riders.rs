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
    WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPlacement, WorkerId,
};
use std::{
    io,
    sync::Arc,
    time::{Duration, Instant},
};

mod resume;
pub(super) use resume::{Entries, Resumes, resumes};

/// How long a final save and a restart in place wait for another machine to tell which sessions the
/// Agents there hold. What it told before, half a minute ago at most, stands in where that takes
/// longer.
const TELLS_WITHIN: Duration = Duration::from_secs(1);
/// How long a machine that is back is waited for before its terminals start again, whose process
/// has to start first for that.
const BACK_TELLS_WITHIN: Duration = Duration::from_secs(3);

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
    entries: Entries,
    seed: Seed,
}

impl RestartReads {
    /// The earlier output the new terminal shows before its program starts, if any.
    pub(in crate::local_terminal_service) fn into_seed(self) -> Seed {
        self.seed
    }
}

/// What one save records, as it was observed and read before the save took its locks.
pub(super) struct Observed<'a> {
    /// This computer's live terminals, and the folder each is in where one was seen.
    pub(super) targets: &'a [ProcessObservationTarget],
    pub(super) directories: &'a [(PresentationBinding, WorkbenchDirectoryPath)],
    pub(super) entries: &'a Entries,
    pub(super) just_ended: JustEnded,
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
    pub(super) fn entries(self, service: &LocalTerminalService) -> Entries {
        self.resume().entries(service)
    }

    /// Has other machines tell Agent resume for the final save what nothing can ask them any more
    /// once the Session's processes there stop.
    pub(super) fn hear_entries(self, service: &LocalTerminalService) {
        self.resume().hear_entries(service, TELLS_WITHIN);
    }

    /// What Agent resume reads of `machine`, which is back, before the terminals it no longer runs
    /// start there again.
    pub(super) fn entries_back(
        self,
        service: &LocalTerminalService,
        machine: &WorkbenchMachineId,
    ) -> Entries {
        let machine = WorkbenchPlacement::Machine(machine.clone());
        (self.resume()).entries_on(service, &machine, BACK_TELLS_WITHIN)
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

    /// The checkpoint of `coordinator`'s Workbench with what was `observed`, recording the Agent
    /// session and kept output of each terminal that runs here, where those are on. A remote node's
    /// terminals keep theirs too, whether or not they still run, for the node to start them again
    /// with, and one here that its Host no longer runs keeps its Agent session.
    pub(super) fn checkpoint(
        self,
        service: &LocalTerminalService,
        coordinator: &mut SessionCoordinator,
        worker: &WorkerId,
        observed: &Observed<'_>,
    ) -> io::Result<Vec<u8>> {
        let (targets, just_ended) = (observed.targets, observed.just_ended);
        let agents = {
            let mut everywhere = targets.to_vec();
            everywhere.extend(coordinator.other_agent_targets()?);
            (self.resume()).agent_sessions(coordinator, &everywhere, observed.entries, just_ended)
        };
        let outputs =
            service.checkpoint_outputs(self.restore, targets, &coordinator.node_bindings());
        coordinator.checkpoint_with_observations(
            worker,
            observed.directories,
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

    /// The Agent reference the terminal a remote node starts again for `target` carries, while
    /// Agent resume is on: that of the terminal it replaces, as `entries` tell it, else the one it
    /// was restored with.
    pub(super) fn reopened_agent(
        self,
        service: &LocalTerminalService,
        target: &WorkbenchRestoreTarget,
        entries: &Entries,
    ) -> Option<RetainedAgentSession> {
        let mut coordinator = service.coordinator.lock().ok()?;
        (self.resume()).reopened_agent(&mut coordinator, target, entries)
    }

    /// Whether a terminal a remote node starts again after a restart comes back with its Agent.
    pub(super) const fn resumes_agents(self) -> bool {
        self.restore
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
        let machine = (service.coordinator.lock().ok())
            .and_then(|coordinator| coordinator.presentation_machine(presentation.as_str()));
        Some(RestartReads {
            entries: machine.map_or_else(Entries::new, |machine| {
                (self.resume()).entries_on(service, &machine, TELLS_WITHIN)
            }),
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
