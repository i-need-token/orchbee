//! Connects kept terminal output to the Session: it reads the setting, captures each live
//! terminal's recent output on a temporary viewer before a save, a remote node's through that
//! node's Worker before a background save only, and one terminal's before a restart in place stops
//! it, prunes files after a committed save, and builds the seed a restored, reopened or restarted
//! terminal shows before its program starts. The format, caps and storage belong to
//! `crate::terminal_output`.

use super::LocalTerminalService;
use super::observation::Failure;
use super::viewer_connection::process_sampling::screen::{ReplayCapture, replay_capture};
use crate::localization::{self, Locale};
use crate::session_coordinator::ProcessObservationTarget;
use crate::terminal_output::{self, TakenOver, TerminalOutput};
use orchbee_workbench_protocol::{PresentationBinding, TerminalPresentationId};
use std::{
    sync::{Arc, atomic::AtomicBool},
    time::{Instant, SystemTime, UNIX_EPOCH},
};

impl LocalTerminalService {
    pub(crate) fn install_terminal_output(&self, output: Arc<TerminalOutput>) -> bool {
        self.terminal_output.set(output).is_ok()
    }

    pub(crate) fn terminal_output(&self) -> Option<&Arc<TerminalOutput>> {
        self.terminal_output.get()
    }

    fn output_locale(&self) -> Locale {
        let preference = self
            .configuration
            .with_preferences(|values| values.locale)
            .unwrap_or_default();
        Locale::configured(
            preference,
            |name| std::env::var_os(name),
            orchbee_local_runtime::read_windows_display_language,
        )
    }

    /// The seed a restored `presentation` shows before its program starts: its kept output and
    /// the divider in the configured language. A missing, unreadable or foreign file yields none.
    pub(crate) fn restored_output_seed(
        &self,
        presentation: &TerminalPresentationId,
        token: u64,
    ) -> Option<Vec<u8>> {
        let (content, saved_at) = self.terminal_output()?.restored(presentation, token)?;
        let divider = localization::output_before_restart(
            self.output_locale(),
            orchbee_local_runtime::local_clock(saved_at),
        );
        Some(terminal_output::seed(&content, &divider))
    }

    /// After a committed save, removes every kept file the checkpoint does not name. With the
    /// setting off the checkpoint names none, so every file goes.
    pub(crate) fn terminal_output_after_save(&self, bytes: &[u8]) {
        let Some(output) = self.terminal_output() else {
            return;
        };
        let named = orchbee_server::WorkbenchCheckpoint::parse(bytes)
            .map(|checkpoint| checkpoint.terminal_output_tokens());
        let pruned = match named {
            Ok(named) => output.after_publish(&named),
            Err(_) => return,
        };
        if let Err(error) = pruned {
            diagnostic("prune", &error);
        }
    }

    /// Removes every kept file at once, when the setting has just been turned off.
    pub(crate) fn remove_terminal_output(&self) {
        if let Some(output) = self.terminal_output()
            && let Err(error) = output.remove_all()
        {
            diagnostic("remove", &error);
        }
    }

    /// The tokens the next checkpoint names for `targets` and for `nodes`, the terminals the
    /// Presentations of the Session's remote nodes show, or `None` when replay is off.
    pub(crate) fn checkpoint_outputs(
        &self,
        enabled: bool,
        targets: &[ProcessObservationTarget],
        nodes: &[PresentationBinding],
    ) -> Option<Vec<(PresentationBinding, u64)>> {
        enabled.then(|| {
            let bindings: Vec<_> = targets
                .iter()
                .map(|t| t.binding.clone())
                .chain(nodes.iter().cloned())
                .collect();
            self.terminal_output()
                .map(|output| output.tokens_for(&bindings))
                .unwrap_or_default()
        })
    }

    /// Captures every live terminal's recent output before a background save, one temporary
    /// viewer at a time through the shared observer, this computer's terminals first and then each
    /// remote node's through that node's Worker, which is waited for until the deadline at most. A
    /// busy observer, a failed capture or the deadline keeps that terminal's previous file, and a
    /// machine that owes the end of a viewer keeps those of its other terminals too.
    pub(crate) fn capture_terminal_output(&self, deadline: Instant) {
        let Some(output) = self.terminal_output() else {
            return;
        };
        let Ok(targets) = self.output_targets() else {
            return;
        };
        let mut owing = Vec::new();
        for (target, presentation) in targets {
            let worker = target.target.worker.worker_id;
            if owing.contains(&worker) {
                continue;
            }
            if Instant::now() >= deadline {
                eprintln!(
                    "orchbee-server diagnostic component=checkpoint operation=terminal-output stage=capture cause=deadline"
                );
                return;
            }
            if !self.capture_claimed(output, &target, &presentation, Some(deadline)) {
                owing.push(worker);
            }
        }
    }

    /// Captures the recent output of the live terminal `binding` names, which `presentation`
    /// shows, through the shared observer before a restart in place stops it. A busy observer or a
    /// failed capture keeps its previous file.
    pub(crate) fn capture_output_before_restart(
        &self,
        binding: &PresentationBinding,
        presentation: &TerminalPresentationId,
    ) {
        let Some(output) = self.terminal_output() else {
            return;
        };
        let target = self.coordinator.lock().ok().and_then(|coordinator| {
            let (_, targets) = coordinator.checkpoint_observation_targets().ok()?;
            targets
                .into_iter()
                .find(|target| target.binding == *binding)
        });
        if let Some(target) = target {
            self.capture_claimed(output, &target, presentation, None);
        }
    }

    /// The seed a terminal that replaces `binding`'s shows before its program starts: the output
    /// last kept for it in this run, under `presentation`, which showed it.
    pub(crate) fn kept_output_seed(
        &self,
        binding: &PresentationBinding,
        presentation: &TerminalPresentationId,
    ) -> Option<Vec<u8>> {
        let (_, token) = *self
            .terminal_output()?
            .tokens_for(std::slice::from_ref(binding))
            .first()?;
        self.restored_output_seed(presentation, token)
    }

    /// Keeps `taken`, output another Presentation showed, for `presentation`, which took its place.
    pub(crate) fn keep_taken_over(&self, taken: TakenOver, presentation: &TerminalPresentationId) {
        if let Some(output) = self.terminal_output()
            && let Err(error) = output.keep_taken_over(&taken, presentation)
        {
            diagnostic("write", &error);
        }
    }

    /// Captures `target`'s recent output on a temporary viewer through the shared observer; a busy
    /// observer or a failed capture keeps its previous file. Answers false while its Worker owes
    /// the end of a viewer, which the observer retains and no later capture there may run past.
    fn capture_claimed(
        &self,
        output: &TerminalOutput,
        target: &ProcessObservationTarget,
        presentation: &TerminalPresentationId,
        until: Option<Instant>,
    ) -> bool {
        let mut pending = match self.observer.claim(self, target) {
            Ok(pending) => pending,
            Err(Failure::Busy) => return true,
            Err(Failure::PhysicalUnknown) => return false,
        };
        let stop = AtomicBool::new(false);
        let mut captured = None;
        *pending = self.with_observation_viewer(target, &stop, until, |viewer, template| {
            captured = Some(replay_capture(
                viewer,
                template,
                &stop,
                terminal_output::LINES,
                output.known(&target.binding),
            ));
        });
        if pending.is_some() {
            return false;
        }
        drop(pending);
        self.keep_capture(output, &target.binding, presentation, captured);
        true
    }

    /// Captures one terminal during the final save, whose viewer cleanup the caller settles.
    pub(super) fn capture_final_output(
        &self,
        target: &ProcessObservationTarget,
        presentation: Option<&TerminalPresentationId>,
    ) -> Option<super::viewer_connection::PendingCleanup> {
        let output = self.terminal_output()?;
        let presentation = presentation?;
        let stop = AtomicBool::new(false);
        let mut captured = None;
        let pending = self.with_observation_viewer(target, &stop, None, |viewer, template| {
            captured = Some(replay_capture(
                viewer,
                template,
                &stop,
                terminal_output::LINES,
                output.known(&target.binding),
            ));
        });
        self.keep_capture(output, &target.binding, presentation, captured);
        pending
    }

    fn keep_capture(
        &self,
        output: &TerminalOutput,
        binding: &PresentationBinding,
        presentation: &TerminalPresentationId,
        captured: Option<Result<ReplayCapture, orchbee_workbench_protocol::SemanticEventsFailure>>,
    ) {
        if let Some(Ok(ReplayCapture::Lines { version, lines })) = captured
            && let Err(error) = output.record(binding, presentation, version, &lines, now())
        {
            diagnostic("write", &error);
        }
    }

    /// Every live checkpoint terminal, this computer's and then the remote nodes', and the
    /// Presentation it shows.
    pub(crate) fn output_targets(
        &self,
    ) -> std::io::Result<Vec<(ProcessObservationTarget, TerminalPresentationId)>> {
        let coordinator = self
            .coordinator
            .lock()
            .map_err(|_| std::io::Error::other("coordinator failed"))?;
        let (_, mut targets) = coordinator.checkpoint_observation_targets()?;
        targets.extend(coordinator.node_output_targets()?);
        let presentations = coordinator.checkpoint_presentations();
        Ok(targets
            .into_iter()
            .filter_map(|target| {
                let presentation = presentations
                    .iter()
                    .find(|(binding, _)| binding == &target.binding)?
                    .1
                    .clone();
                Some((target, presentation))
            })
            .collect())
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|elapsed| u64::try_from(elapsed.as_millis()).ok())
        .unwrap_or(0)
}

fn diagnostic(stage: &str, error: &std::io::Error) {
    eprintln!(
        "orchbee-server diagnostic component=checkpoint operation=terminal-output stage={stage} cause=io:{:?}",
        error.kind()
    );
}
