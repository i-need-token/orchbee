//! A pasted image on its way to the machine its pane's terminal runs on, one chunk per lease as the
//! window sends it, each answered before the next, so typing and other work go between chunks.
//! Once that machine stored the whole image, its path is pasted there as one paste, quoted as the
//! window types it. The pane's viewer admits each chunk; a busy Server is asked again as a viewer's
//! work is, and any other refusal ends the transfer, whose notice says why.
use super::{
    CarrierFailure, ClientExecutor, ControlAction, Instant, ReadyFlowError, ReadyResult,
    SessionCarrier, SubmissionError, Tagged, TerminalControlAction, TerminalControlOutcome,
    VIEWER_BUSY_RETRY_PAUSES, WorkerEvent, closed, submission,
};
use crate::workbench_client::image_transfer::{ImagePasteFailure, ImageTransfer, typed_path};
use crate::workbench_client::mailbox::{AdmissionError, CommandLease};
use crate::workbench_state::PaneRef;
use orchbee_client_server_protocol::{
    FilePathStyle, FileTransferId, PasteContent, TerminalFileFailedReason, TerminalFileOutcome,
    TerminalFileUnavailableReason,
};
use orchbee_connection_handshake::TERMINAL_FILE_TRANSFER;

impl<C: SessionCarrier> ClientExecutor<C> {
    /// Sends the next chunk of the image `tagged` carries and queues the rest behind the work
    /// that came meanwhile; the last chunk's stored path is pasted. Every end publishes the
    /// image's settlement before the lease returns.
    pub(super) async fn run_paste_image(
        &mut self,
        lease: &CommandLease,
        tagged: &Tagged<ImageTransfer>,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let (key, transfer) = (tagged.key(), tagged.value());
        if self.attached_ref(key).is_err()
            || !self.pane_admitted(lease, key)?
            || !self.carrier.server_serves(TERMINAL_FILE_TRANSFER)
        {
            return self
                .settle_image_paste(lease, key, Some(ImagePasteFailure::NotSent), deadline)
                .await;
        }
        let transfer_id = match transfer.transfer_id() {
            Some(transfer_id) => transfer_id.clone(),
            None => {
                let identity = self.mailbox.allocate_obcs_request_id().map_err(closed)?;
                FileTransferId::parse(identity.as_str()).map_err(|_| CarrierFailure::Protocol)?
            }
        };
        let outcome = self
            .file_chunk_for_ready_lease(lease, key, transfer, &transfer_id, deadline)
            .await?;
        let failure = match outcome {
            Some(TerminalFileOutcome::Accepted {}) if !transfer.last_chunk() => {
                match self
                    .mailbox
                    .requeue_paste_image(Tagged::new(key.clone(), transfer.advanced(transfer_id)))
                {
                    Ok(()) => return Ok(()),
                    Err(AdmissionError::Closed(closed)) => {
                        return Err(ReadyFlowError::Carrier(closed.failure()));
                    }
                    Err(_) => ImagePasteFailure::NotSent,
                }
            }
            Some(TerminalFileOutcome::Stored { path, path_style }) if transfer.last_chunk() => {
                return self
                    .paste_stored_image(lease, key, path.as_str(), path_style, deadline)
                    .await;
            }
            Some(TerminalFileOutcome::Failed {
                reason: TerminalFileFailedReason::NoSpace,
            }) => ImagePasteFailure::NoSpace,
            _ => ImagePasteFailure::NotSent,
        };
        self.settle_image_paste(lease, key, Some(failure), deadline)
            .await
    }

    /// One chunk's outcome, or `None` once the pane left the reconciled set. A busy Server took
    /// nothing, so each retry sends the chunk again under a new request identity.
    async fn file_chunk_for_ready_lease(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        transfer: &ImageTransfer,
        transfer_id: &FileTransferId,
        deadline: Instant,
    ) -> ReadyResult<Option<TerminalFileOutcome>> {
        let mut pauses = VIEWER_BUSY_RETRY_PAUSES.into_iter();
        loop {
            if !self.pane_admitted(lease, key)? {
                return Ok(None);
            }
            let cutoff = self.effective_lease_cutoff(lease, deadline)?;
            self.ensure_ready_before(lease, key, deadline, cutoff)?;
            let request_id = self.mailbox.allocate_obcs_request_id().map_err(closed)?;
            let request = transfer
                .chunk(request_id, self.viewer_id_for(key)?, transfer_id.clone())
                .map_err(|_| CarrierFailure::Protocol)?;
            let outcome = match self
                .carrier
                .exchanges()
                .submit_terminal_file_before(request, cutoff)
            {
                Ok(result) => result.outcome().clone(),
                Err(SubmissionError::RequestNotSubmitted(_))
                    if !self.pane_admitted(lease, key)? =>
                {
                    return Ok(None);
                }
                Err(error) => {
                    return Err(
                        self.ready_submission_error(lease, key, deadline, error, submission)
                    );
                }
            };
            if !matches!(
                outcome,
                TerminalFileOutcome::Unavailable {
                    reason: TerminalFileUnavailableReason::ServerBusy
                }
            ) {
                return Ok(Some(outcome));
            }
            let Some(pause) = pauses.next() else {
                return Ok(Some(outcome));
            };
            let resume = (self.clock.now() + pause).min(cutoff);
            loop {
                let fence = self
                    .mailbox
                    .await_execution_change_before(lease, resume, &self.clock)
                    .await
                    .map_err(closed)?;
                if !fence.lease_current() {
                    return Err(ReadyFlowError::Carrier(CarrierFailure::Protocol));
                }
                if !fence.desired().admits(key) {
                    return Ok(None);
                }
                if self.clock.now() >= resume {
                    break;
                }
            }
        }
    }

    /// Pastes the stored image's path into the pane's terminal as one paste under the pane's
    /// control. A paste the terminal refused says so through its own notice.
    async fn paste_stored_image(
        &mut self,
        lease: &CommandLease,
        key: &PaneRef,
        path: &str,
        style: FilePathStyle,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let Ok(content) = PasteContent::new(typed_path(path, style).into_bytes()) else {
            return self
                .settle_image_paste(lease, key, Some(ImagePasteFailure::NotSent), deadline)
                .await;
        };
        let Some(controller) = self.controller_for(key)? else {
            return self
                .settle_image_paste(lease, key, Some(ImagePasteFailure::NotSent), deadline)
                .await;
        };
        if !self
            .sync_host_colors_for_lease(lease, key, controller.clone(), deadline)
            .await?
        {
            return self
                .settle_image_paste(lease, key, Some(ImagePasteFailure::NotSent), deadline)
                .await;
        }
        let sequence = self.next_control_sequence(key)?;
        let outcome = self
            .control_for_lease(
                lease,
                key,
                TerminalControlAction::Paste {
                    attachment_id: self.viewer_id_for(key)?,
                    controller_id: controller,
                    sequence,
                    content,
                },
                deadline,
            )
            .await?;
        if !matches!(outcome, TerminalControlOutcome::Pasted { .. }) {
            self.settle_control_failure(lease, key, ControlAction::Paste, &outcome, deadline)
                .await?;
        }
        self.settle_image_paste(lease, key, None, deadline).await
    }

    async fn settle_image_paste(
        &self,
        lease: &CommandLease,
        key: &PaneRef,
        failure: Option<ImagePasteFailure>,
        deadline: Instant,
    ) -> ReadyResult<()> {
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.mailbox
            .publish_notice_before(
                WorkerEvent::ImagePasteSettled {
                    key: key.clone(),
                    failure,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, key, deadline, error))?;
        Ok(())
    }
}
