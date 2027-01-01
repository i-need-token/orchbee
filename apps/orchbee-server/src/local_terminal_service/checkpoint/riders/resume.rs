//! Agent resume rides on a checkpoint: a save records each terminal's retained Agent session, a
//! restore resumes it where it was recorded, in managed PowerShell or cmd on Windows and managed
//! zsh, bash or fish on macOS and Linux, and a held restore resumes its one Presentation once its
//! shell started there. The Session's settings turn it on.

use crate::{
    agent_files::SeenRuns,
    local_terminal_service::{LocalTerminalService, agent_resume::AgentResumeCandidates},
    session_coordinator::{
        JustEnded, ProcessObservationTarget, ProcessSourceEntry, SessionCoordinator,
    },
    terminal_coordinator::WorkerPlacement,
};
use orchbee_server::{RetainedAgentSession, WorkbenchRestoreTarget};
use orchbee_workbench_protocol::{
    PresentationBinding, TerminalPresentationId, WorkbenchDirectoryPath, WorkbenchPlacement,
};
use std::{sync::Arc, time::Duration};

/// Agent references a restore resumes once the Session runs.
pub(in crate::local_terminal_service::checkpoint) type Resumes = AgentResumeCandidates;

/// No Agent reference yet.
pub(in crate::local_terminal_service::checkpoint) fn resumes() -> Resumes {
    Resumes::default()
}

/// What each published Agent run's own files name: its Agent's run table or session store.
pub(in crate::local_terminal_service::checkpoint) type Entries = Vec<ProcessSourceEntry>;

/// Whether Agent resume is on for one save or restore.
#[derive(Clone, Copy)]
pub(super) struct Resume(bool);

/// What the files of `runs` name, on another machine as it told last.
fn told(service: &LocalTerminalService, runs: Vec<(WorkbenchPlacement, SeenRuns)>) -> Entries {
    (runs.into_iter())
        .flat_map(|(machine, runs)| service.agent_files.sessions(&machine, runs))
        .map(ProcessSourceEntry::from)
        .collect()
}

impl Resume {
    /// Agent resume, on or off.
    pub(super) const fn new(on: bool) -> Self {
        Self(on)
    }

    /// What each published Agent run's own files name: on this computer as they are read now, while
    /// no lock is held, and on another one as it told last, without waiting for it. Capture admits
    /// an entry only for a run still published as that exact process, so any change in between
    /// gains nothing. Resuming off, or an unreadable coordinator, reads nothing.
    pub(super) fn entries(self, service: &LocalTerminalService) -> Entries {
        told(service, self.runs(service))
    }

    /// As [`Self::entries`] of the runs on `machine` alone. Another computer is asked for how it is
    /// this moment, and waited for no longer than `within`.
    pub(super) fn entries_on(
        self,
        service: &LocalTerminalService,
        machine: &WorkbenchPlacement,
        within: Duration,
    ) -> Entries {
        let runs = || {
            let mut runs = self.runs(service);
            runs.retain(|(of, _)| of == machine);
            runs
        };
        service.agent_files.hear_sessions(runs(), within);
        told(service, runs())
    }

    /// Has every other machine tell what the files of the Agents there name this moment, for the
    /// next [`Self::entries`], and waits for that no longer than `within`; not at all where no
    /// Agent runs on one. Call it with no lock held.
    pub(super) fn hear_entries(self, service: &LocalTerminalService, within: Duration) {
        (service.agent_files).hear_sessions(self.runs(service), within);
    }

    /// The published Agent runs whose files may tell their sessions, by their machine.
    fn runs(self, service: &LocalTerminalService) -> Vec<(WorkbenchPlacement, SeenRuns)> {
        // The Worker registry is released before the coordinator is taken.
        let titles = service
            .workers
            .lock()
            .map(|workers| workers.terminal_titles());
        match (titles, service.coordinator.lock()) {
            (Ok(titles), Ok(coordinator)) if self.0 => coordinator.process_source_probes(&titles),
            _ => Vec::new(),
        }
    }

    /// Each terminal's Agent session for the checkpoint, or none while resuming is off; `just_ended`
    /// says whether that of an Agent that ended a moment ago is among them.
    pub(super) fn agent_sessions(
        self,
        coordinator: &mut SessionCoordinator,
        targets: &[ProcessObservationTarget],
        entries: &[ProcessSourceEntry],
        just_ended: JustEnded,
    ) -> Option<Vec<(PresentationBinding, RetainedAgentSession)>> {
        if !self.0 {
            return None;
        }
        let mut sessions = coordinator.checkpoint_agent_sessions(targets, entries);
        let mut left = coordinator.just_left_agent_sessions(targets, just_ended);
        left.retain(|(binding, _)| sessions.iter().all(|(live, _)| live != binding));
        sessions.append(&mut left);
        Some(sessions)
    }

    /// Whether a Presentation held for an unavailable directory keeps its Agent reference; one it
    /// does not keep is dropped.
    pub(super) fn hold_agent(
        self,
        coordinator: &mut SessionCoordinator,
        target: &WorkbenchRestoreTarget,
    ) -> bool {
        let agent_resume =
            self.0 && coordinator.has_pending_agent_session(target.presentation_id());
        if !agent_resume {
            coordinator.take_pending_agent_session(target.presentation_id());
        }
        agent_resume
    }

    /// Queues a restored Presentation's Agent reference to resume where it was recorded, or drops
    /// it; answers whether it queued one.
    pub(super) fn restore_agent(
        self,
        coordinator: &mut SessionCoordinator,
        target: &WorkbenchRestoreTarget,
        resumes: &mut Resumes,
    ) -> bool {
        if !coordinator.has_pending_agent_session(target.presentation_id()) {
            return false;
        }
        // A reference resumes only where it was recorded.
        match target
            .restored_directory()
            .filter(|p| std::path::Path::new(p.as_str()).is_dir())
        {
            Some(directory) if self.0 => {
                resumes.push(target.presentation_id().clone(), directory.clone());
                true
            }
            _ => {
                coordinator.take_pending_agent_session(target.presentation_id());
                false
            }
        }
    }

    /// The Agent reference the terminal a remote node starts again for `target` carries: that of
    /// the one it replaces, as `entries` and the Session tell it, else the one still pending for
    /// its Presentation. None where that terminal had ended.
    pub(super) fn reopened_agent(
        self,
        coordinator: &mut SessionCoordinator,
        target: &WorkbenchRestoreTarget,
        entries: &[ProcessSourceEntry],
    ) -> Option<RetainedAgentSession> {
        if !self.0 || target.restored_end().is_some() {
            return None;
        }
        (target.replaces())
            .and_then(|gone| coordinator.gone_agent_session(gone, entries))
            .or_else(|| coordinator.pending_agent_session(target.presentation_id()))
    }

    /// Hands a held Presentation's retained Agent reference to the resume driver once its shell
    /// started where the reference was recorded. It joins the running driver or starts a new run;
    /// only a stopping Server refuses, and the final checkpoint then carries the reference.
    pub(super) fn resume_held_agent(
        self,
        service: &Arc<LocalTerminalService>,
        coordinator: &SessionCoordinator,
        current: Option<WorkerPlacement>,
        started: Option<(TerminalPresentationId, WorkbenchDirectoryPath)>,
    ) {
        if let Some((presentation, directory)) = started
            && self.0
            && coordinator.has_pending_agent_session(&presentation)
        {
            let _kept_pending =
                service.resume_retried_agent(coordinator, current, presentation, directory);
        }
    }
}
