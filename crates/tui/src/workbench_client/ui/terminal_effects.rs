//! Pane effect intake and post-flush dispatch through one lifecycle-owned FIFO.
use super::{ClientProjectionStatus, WorkbenchClientUi};
use crate::localization::WorkbenchClientNotice;
use crate::terminal_input::ModeRequest;
use crate::workbench_client::terminal_effects::{Kind, Outcome, Payload, Scope};
use std::io;

impl WorkbenchClientUi {
    pub(super) fn apply_program_effect(&mut self, index: usize, record: &[u8]) -> Result<bool, ()> {
        let projection = &mut self.projections[index];
        let Some(payload) = projection.effect_stream.receive(record).map_err(|_| ())? else {
            return Ok(false);
        };
        let bell = matches!(payload, Payload::Bell);
        if !self.effects.enqueue_program(
            projection.key.clone(),
            *projection.value.attachment(),
            *projection.value.epoch(),
            payload,
        ) && let Some(state) = self.state.as_mut()
        {
            state.set_notice(if bell {
                WorkbenchClientNotice::BellFailed
            } else {
                WorkbenchClientNotice::CopyFailed
            });
        }
        Ok(true)
    }

    pub(super) fn reconcile_effects(&mut self) {
        let projections = &self.projections;
        let state = self.state.as_ref();
        let copy_mode = &self.copy_mode;
        self.effects.reconcile(|key, scope| {
            let Some(state) = state else {
                return false;
            };
            let Some(key) = key else {
                return scope == Scope::Chrome;
            };
            if scope == Scope::Diagnostic {
                return state.focus_pane_ref().as_ref() == Some(key)
                    && state
                        .view()
                        .selected_provenance()
                        .is_some_and(|provenance| {
                            matches!(
                                provenance,
                                crate::workbench_state::CreateTerminalProvenance::Failed(_)
                            )
                        })
                    && !state.close_suppresses_attachment(key.pane().anchor());
            }
            if !state.pane_attached(key)
                || state
                    .desired()
                    .is_none_or(|desired| desired.anchor() != key.pane().anchor())
                || state.close_suppresses_attachment(key.pane().anchor())
            {
                return false;
            }
            projections.iter().any(|projection| {
                if &projection.key != key {
                    return false;
                }
                match scope {
                    Scope::Diagnostic | Scope::Chrome => false,
                    Scope::Program { attachment, epoch } => {
                        *projection.value.attachment() == attachment
                            && *projection.value.epoch() == epoch
                    }
                    Scope::Selection {
                        generation,
                        export,
                        episode,
                    } => {
                        let current_projection = state.ready().is_some()
                            && state.panel_viewer_live(key.pane().panel())
                            && projection.status == ClientProjectionStatus::FrameAvailable
                            && projection
                                .value
                                .frame()
                                .is_some_and(|frame| frame.route.generation == generation);
                        if !current_projection {
                            return false;
                        }
                        match (export, episode) {
                            // A plain copy, and a Ctrl+C copy whose selection clears only after
                            // its delivery, are dropped once the selection they read is gone.
                            (_, None) => projection.selection.as_ref().is_some_and(|driver| {
                                matches!(
                                    driver.selection(),
                                    orchbee_terminal_protocol::SelectionChangedState::Active { .. }
                                )
                            }),
                            (Some(export), Some(episode)) => {
                                copy_mode.effect_current(key, generation, export, episode)
                            }
                            (None, Some(_)) => false,
                        }
                    }
                }
            })
        });
        self.discard_cancelled_terminal_effect();
    }

    pub(super) fn discard_cancelled_terminal_effect(&mut self) {
        if self
            .terminal_effect
            .as_ref()
            .is_some_and(|job| job.cancelled())
        {
            self.terminal_effect.take();
        }
    }

    pub(super) fn dispatch_effect_after_draw(&mut self) {
        self.reconcile_effects();
        if self.retirement_failure.is_none()
            && let Some(job) = self.effects.dispatch()
        {
            match job.kind() {
                // A clipboard route through the outer terminal hands the job back for its writer.
                Kind::Clipboard => match &mut self.clipboard {
                    Some(clipboard) => {
                        if let Some(job) = clipboard.submit(job) {
                            self.terminal_effect = Some(job);
                        }
                    }
                    None => job.dispatch_clipboard(|_text| Outcome::Unsupported),
                },
                Kind::Bell => self.terminal_effect = Some(job),
            }
        }
    }

    pub fn deliver_terminal_effect(
        &mut self,
        emit: &mut dyn FnMut(ModeRequest) -> io::Result<()>,
    ) -> io::Result<()> {
        self.reconcile_effects();
        let Some(job) = self.terminal_effect.take() else {
            return Ok(());
        };
        if !job.begin() {
            return Ok(());
        }
        let result = emit(match job.text() {
            Some(text) => ModeRequest::Clipboard(text.to_owned()),
            None => ModeRequest::Bell,
        });
        job.settle(if result.is_ok() {
            Outcome::Delivered
        } else {
            Outcome::Unknown
        });
        result
    }

    pub(super) fn settle_effect_delivery(&mut self) -> bool {
        self.reconcile_effects();
        let Some(completion) = self.effects.take_completion() else {
            return false;
        };
        if let Scope::Selection {
            generation,
            export: Some(export),
            episode: Some(episode),
        } = completion.scope
            && let Some(key) = &completion.key
        {
            let _ = self.copy_effect_outcome(key, generation, export, episode, completion.outcome);
            return true;
        }
        // Only a delivered Ctrl+C copy clears its selection; any other outcome keeps it and
        // reports like a plain copy.
        if let Scope::Selection {
            generation,
            export: Some(export),
            episode: None,
        } = completion.scope
            && completion.outcome == Outcome::Delivered
            && let Some(key) = &completion.key
        {
            self.clear_copied_selection(key, generation, export);
        }
        let kind = completion.kind;
        let outcome = completion.outcome;
        let notice = match (kind, outcome) {
            (_, Outcome::Delivered | Outcome::Cancelled) => None,
            (_, Outcome::Unsupported) => Some(WorkbenchClientNotice::Unsupported(
                crate::tui_capabilities::Capability::Clipboard,
            )),
            (Kind::Clipboard, Outcome::Failed) => Some(WorkbenchClientNotice::CopyFailed),
            (Kind::Clipboard, Outcome::Unknown) => Some(WorkbenchClientNotice::CopyUnknown),
            (Kind::Bell, Outcome::Failed) => Some(WorkbenchClientNotice::BellFailed),
            (Kind::Bell, Outcome::Unknown) => Some(WorkbenchClientNotice::BellUnknown),
        };
        if let Some(notice) = notice
            && let Some(state) = self.state.as_mut()
        {
            state.set_notice(notice);
        }
        true
    }
}
