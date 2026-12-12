//! Image pastes into the focused terminal: which terminal an image pasted now reaches, the image
//! on its way to that terminal's machine, and what the status says of it. One image travels at a
//! time; a failure says why and types nothing.
use super::{AdmissionError, QueuedCommand, Tagged, WorkbenchClientNotice, WorkbenchClientUi};
use crate::terminal_clipboard::Failure;
use crate::terminal_events::clipboard::Image;
use crate::workbench_client::image_transfer::{ImagePasteFailure, ImageTransfer};
use crate::workbench_client::input::ImagePasteTarget;
use crate::workbench_client::mailbox::CommandMailbox;
use crate::workbench_state::PaneRef;
use orchbee_client_exchange::time::Instant;
use std::sync::Arc;
use std::time::Duration;

impl WorkbenchClientUi {
    /// The focused terminal an image pasted now reaches, where its terminal runs, and whether the
    /// Session stores a pasted file on that machine.
    pub fn image_paste_target(&self) -> Option<ImagePasteTarget> {
        if self.focus_input_dropped() {
            return None;
        }
        let pane = self.settled_focus_input_target()?;
        let state = self.state.as_ref()?;
        let presentation = state
            .focus_panel_id()
            .and_then(|panel| state.shown_presentation_id(panel))?
            .clone();
        let on_another_machine = state.cache().terminal_context_id().is_some_and(|context| {
            crate::machine_marks::Placements::of(state.cache().canonical_snapshot(), context)
                .terminal(&presentation)
                .and_then(|(machine, _)| machine.machine())
                .is_some()
        });
        let files_travel = self
            .start_jobs
            .session_capabilities()
            .is_some_and(|capabilities| {
                capabilities.contains(orchbee_connection_handshake::TERMINAL_FILE_TRANSFER)
            });
        Some(ImagePasteTarget {
            pane,
            presentation,
            on_another_machine,
            files_travel,
        })
    }

    pub fn begin_image_paste(&mut self, target: &ImagePasteTarget, now: Instant) {
        self.image_pastes.begin(target.pane.clone(), now);
    }

    pub fn finish_image_paste(&mut self, target: ImagePasteTarget, image: Result<Image, Failure>) {
        let transfer = match image {
            Ok(image) => ImageTransfer::new(image.bytes, image.media_type),
            Err(Failure::NotRead) => Err(ImagePasteFailure::NotRead),
            Err(Failure::TooLarge) => Err(ImagePasteFailure::TooLarge),
        };
        let transfer = match transfer {
            Ok(transfer) => transfer,
            Err(failure) => {
                self.image_pastes.not_read(&target.pane);
                self.note_image_paste_failure(failure);
                return;
            }
        };
        if !self
            .image_pastes
            .arrived(target.pane, transfer, self.clock.now())
        {
            self.note_image_paste_failure(ImagePasteFailure::NotSent);
            return;
        }
        self.send_next_image();
    }

    /// Hands the oldest read image to the worker once none travels; one the mailbox refuses
    /// fails and the next goes.
    fn send_next_image(&mut self) {
        while let Some((pane, transfer)) = self.image_pastes.next() {
            let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
                self.image_pastes.settled();
                self.note_image_paste_failure(ImagePasteFailure::NotSent);
                continue;
            };
            match mailbox.try_enqueue(QueuedCommand::PasteImage(Tagged::new(pane, transfer))) {
                Ok(_) => {
                    self.next_empty_poll = None;
                    return;
                }
                Err(AdmissionError::Closed(closed)) => {
                    self.retire(closed.failure());
                    return;
                }
                Err(_) => {
                    self.image_pastes.settled();
                    self.note_image_paste_failure(ImagePasteFailure::NotSent);
                }
            }
        }
    }

    /// The image that travelled settled; a failure no other notice reported says why.
    pub(super) fn apply_image_paste_settled(
        &mut self,
        _key: PaneRef,
        failure: Option<ImagePasteFailure>,
    ) -> bool {
        if !self.image_pastes.travelling() {
            return false;
        }
        self.image_pastes.settled();
        if let Some(failure) = failure {
            self.note_image_paste_failure(failure);
        }
        self.send_next_image();
        true
    }

    /// Settles an image the worker dropped without a settlement, such as when a Workspace switch
    /// took its lease away, so the status never waits on it.
    pub(super) fn reconcile_image_paste(&mut self, mailbox: &Arc<CommandMailbox>) -> bool {
        if !self.image_pastes.travelling() {
            return false;
        }
        match mailbox.image_paste_continues() {
            Ok(true) => false,
            Ok(false) => {
                self.image_pastes.settled();
                self.note_image_paste_failure(ImagePasteFailure::NotSent);
                self.send_next_image();
                true
            }
            Err(closed) => {
                self.retire(closed.failure());
                true
            }
        }
    }

    pub(super) fn image_paste_notice(&self) -> Option<WorkbenchClientNotice> {
        self.image_pastes
            .shown()
            .then_some(WorkbenchClientNotice::ImagePasteSending)
    }

    fn note_image_paste_failure(&mut self, failure: ImagePasteFailure) {
        let notice = match failure {
            ImagePasteFailure::NoSpace => WorkbenchClientNotice::ImagePasteNoSpace,
            ImagePasteFailure::TooLarge => WorkbenchClientNotice::ImagePasteTooLarge,
            ImagePasteFailure::NotRead => WorkbenchClientNotice::ImagePasteNotRead,
            ImagePasteFailure::NotSent => WorkbenchClientNotice::ImagePasteNotSent,
        };
        let until = self.clock.now().checked_add(Duration::from_secs(5));
        self.command_notice.set(until.map(|until| (notice, until)));
    }
}
