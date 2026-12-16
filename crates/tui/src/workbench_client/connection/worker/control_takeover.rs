//! Executes one captured controller takeover and reconciles its exact receipt and projection
//! through the UI handoff. It does not decide confirmation presentation or repeat a possibly
//! delivered takeover.

use super::{ClientExecutor, Result, SessionCarrier, closed, event, submission};
use crate::workbench_client::diagnostics_port::ContainedCommand;
use crate::workbench_client::mailbox::{
    CommandLease, EventDeadline, MutationResult, RefreshMarker, WorkerEvent,
};
use crate::workbench_state::control_takeover::{
    TakeoverEvidence, TakeoverOperation, TakeoverResult,
};
use crate::workbench_state::{CarrierFailure, ControllerMode};
use orchbee_client_exchange::terminal::SubmissionError;
use orchbee_client_server_protocol::{
    ControlRejectedReason, ProjectionDemand, TerminalControlAction, TerminalControlOutcome,
    TerminalControlRequest, TerminalViewerAction, TerminalViewerOutcome, ViewerRejectedReason,
    ViewerUnavailableReason,
};

/// How often an attachment that has held a grant or activated rereads published ownership.
pub(super) const CONTROL_OBSERVATION_INTERVAL: std::time::Duration =
    std::time::Duration::from_millis(250);

impl<C: SessionCarrier> ClientExecutor<C> {
    pub(super) async fn run_takeover(
        &mut self,
        lease: &CommandLease,
        marker: RefreshMarker,
        operation: TakeoverOperation,
    ) -> Result<()> {
        if self.pending_takeover.is_some()
            || self
                .mailbox
                .mark_refresh_in_flight(operation.generation)
                .map_err(closed)?
                != MutationResult::Applied
            || self.execution_desired(lease)?.as_ref() != Some(operation.key.pane())
        {
            return Err(CarrierFailure::Protocol);
        }
        self.retain_takeover_result(&operation, TakeoverResult::NotSubmitted)?;
        let cutoff = self.effective_lease_cutoff(lease, operation.deadlines.forward_cutoff())?;
        // A lease queued before this one lost the focus viewer and parked the focus; nothing is
        // sent, and the takeover settles as refused.
        if self.attached_ref(&operation.key).is_err() {
            self.retain_takeover_result(&operation, TakeoverResult::Refused)?;
            return self.finish_control_activation(lease, marker, cutoff).await;
        }
        let viewer = self.viewer_id_for(&operation.key)?;
        self.ensure_before(cutoff)?;
        let observed_grant = if operation.automatic {
            let state = match self.control_once(
                TerminalControlAction::Activate {
                    attachment_id: viewer.clone(),
                    geometry: operation.geometry,
                },
                cutoff,
            ) {
                Ok(TerminalControlOutcome::Observed { state }) => state,
                Ok(
                    TerminalControlOutcome::Rejected { .. }
                    | TerminalControlOutcome::Unavailable { .. },
                ) => {
                    self.retain_takeover_result(&operation, TakeoverResult::Refused)?;
                    return self.finish_control_activation(lease, marker, cutoff).await;
                }
                Ok(TerminalControlOutcome::OutcomeUnknown {})
                | Err(CarrierFailure::OutcomeUnknown) => {
                    self.retain_takeover_result(&operation, TakeoverResult::Unknown)?;
                    return self
                        .finish_control_activation(lease, marker, operation.deadlines.total())
                        .await;
                }
                Err(failure) => return Err(failure),
                _ => return Err(CarrierFailure::Protocol),
            };
            self.attached_mut(&operation.key)?.control_observation_due =
                Some(self.clock.now() + CONTROL_OBSERVATION_INTERVAL);
            if let Some(id) = &state.controller_id {
                let attached = self.attached_mut(&operation.key)?;
                attached.next_sequence = attached.next_sequence.max(state.sequence);
                if attached.mode == Some(ControllerMode::Controlling(id.clone()))
                    && attached.accepted_geometry == Some(operation.geometry)
                    && attached.control_frame.is_none()
                {
                    self.retain_takeover_result(&operation, TakeoverResult::Unchanged(id.clone()))?;
                    return self.finish_control_activation(lease, marker, cutoff).await;
                }
            }
            state.controller_id
        } else {
            None
        };
        self.retain_takeover_result(&operation, TakeoverResult::Unknown)?;
        let outcome = if let Some(controller_id) = observed_grant {
            TerminalControlOutcome::Acquired { controller_id }
        } else {
            match self.carrier.exchanges().submit_terminal_control_before(
                TerminalControlRequest::new(
                    operation.request_id.clone(),
                    TerminalControlAction::Takeover {
                        attachment_id: viewer.clone(),
                    },
                ),
                cutoff,
            ) {
                Ok(reply) => reply.into_outcome(),
                Err(error) => {
                    if matches!(error, SubmissionError::OutcomeUnknown { .. }) {
                        return self
                            .finish_control_activation(lease, marker, operation.deadlines.total())
                            .await;
                    }
                    self.retain_takeover_result(&operation, TakeoverResult::NotSubmitted)?;
                    return Err(submission(error));
                }
            }
        };
        match outcome {
            TerminalControlOutcome::Acquired { controller_id } => {
                // Receipt first: subsequent allocation, resize or UI wait may fail.
                self.retain_takeover_result(
                    &operation,
                    TakeoverResult::Granted(controller_id.clone()),
                )?;
                self.set_attached_mode(
                    &operation.key,
                    ControllerMode::Controlling(controller_id.clone()),
                )?;
                self.attached_mut(&operation.key)?.accepted_geometry = None;
                // An unknown report parks the pane; the resize below then meets the released
                // grant and settles the takeover as lost.
                super::settle_ready_flow(
                    self.sync_host_colors_for_lease(
                        lease,
                        &operation.key,
                        controller_id.clone(),
                        cutoff,
                    )
                    .await
                    .map(drop),
                )?;
                self.attached_mut(&operation.key)?.control_frame =
                    Some(super::ControlFrame::Request);
                self.ensure_before(cutoff)?;
                let sequence = self.next_control_sequence(&operation.key)?;
                let resized = self.control_once(
                    TerminalControlAction::Resize {
                        attachment_id: viewer.clone(),
                        controller_id: controller_id.clone(),
                        sequence,
                        geometry: operation.geometry,
                    },
                    cutoff,
                )?;
                match resized {
                    TerminalControlOutcome::Resized { geometry }
                        if geometry == operation.geometry =>
                    {
                        self.set_accepted_geometry(&operation.key, geometry)?;
                        // A self-grant or same-size handoff need not change terminal content.
                        // Re-arm this Viewer so the UI's handoff gate always has a fresh full
                        // frame to draw and acknowledge, without replacing the attachment. The
                        // grant and size already hold, so a refused re-arm leaves the frame
                        // requested and the pane's next poll asks again.
                        let mut rearmed = true;
                        for demand in [ProjectionDemand::Paused, ProjectionDemand::Active] {
                            self.ensure_before(cutoff)?;
                            match self.viewer_once(
                                TerminalViewerAction::SetProjectionDemand {
                                    attachment_id: viewer.clone(),
                                    demand,
                                },
                                cutoff,
                            )? {
                                TerminalViewerOutcome::FeedbackAccepted {} => {}
                                refused => {
                                    self.diagnostics.viewer_fault_contained(
                                        ContainedCommand::ControlFrame,
                                        &refused,
                                    );
                                    rearmed = false;
                                    break;
                                }
                            }
                        }
                        if rearmed {
                            self.attached_mut(&operation.key)?.control_frame =
                                Some(super::ControlFrame::Waiting);
                        }
                        self.retain_takeover_result(
                            &operation,
                            TakeoverResult::Ready(controller_id),
                        )?;
                    }
                    TerminalControlOutcome::Rejected {
                        reason: ControlRejectedReason::NotController,
                    } => {
                        self.set_attached_mode(&operation.key, ControllerMode::ReadOnly)?;
                        self.retain_takeover_result(
                            &operation,
                            TakeoverResult::Lost(controller_id),
                        )?;
                    }
                    TerminalControlOutcome::OutcomeUnknown {} => {
                        return self.finish_control_activation(lease, marker, cutoff).await;
                    }
                    // The Host did not take this window's size, so the window cannot type at
                    // it: the takeover settles as lost and leaves the connection and every other
                    // Panel alone. Taking control again reuses the grant and resends the size.
                    refused => {
                        self.diagnostics
                            .fault_contained(ContainedCommand::Resize, &refused);
                        self.set_attached_mode(&operation.key, ControllerMode::ReadOnly)?;
                        self.retain_takeover_result(
                            &operation,
                            TakeoverResult::Lost(controller_id),
                        )?;
                    }
                }
            }
            // The one refusal a person can act on: the windows hold every controller the
            // terminal's machine allows. Another window taking this terminal at the same moment
            // answers the same, but only for that moment.
            TerminalControlOutcome::Rejected {
                reason: ControlRejectedReason::ControllerBusy,
            } => self.retain_takeover_result(&operation, TakeoverResult::Busy)?,
            TerminalControlOutcome::Rejected { .. }
            | TerminalControlOutcome::Unavailable { .. } => {
                self.retain_takeover_result(&operation, TakeoverResult::Refused)?
            }
            TerminalControlOutcome::OutcomeUnknown {} => {
                return self.finish_control_activation(lease, marker, cutoff).await;
            }
            TerminalControlOutcome::Observed { .. }
            | TerminalControlOutcome::InputAccepted {}
            | TerminalControlOutcome::Resized { .. }
            | TerminalControlOutcome::Pasted { .. }
            | TerminalControlOutcome::HostColorsAccepted {}
            | TerminalControlOutcome::Cleared { .. }
            | TerminalControlOutcome::ResetAccepted { .. } => return Err(CarrierFailure::Protocol),
        }
        self.finish_control_activation(lease, marker, cutoff).await
    }
    async fn finish_control_activation(
        &mut self,
        lease: &CommandLease,
        marker: RefreshMarker,
        cutoff: orchbee_client_exchange::time::Instant,
    ) -> Result<()> {
        let evidence = self
            .pending_takeover
            .clone()
            .ok_or(CarrierFailure::Protocol)?;
        let wait = self
            .mailbox
            .publish_event_before(
                WorkerEvent::ControlTakeoverResult { evidence },
                EventDeadline::PlacementOnly(cutoff),
                &self.clock,
            )
            .await
            .map_err(event)?;
        let result = self.finish_refresh(lease, &marker, &wait).await;
        if result.is_ok() {
            self.pending_takeover = None;
        }
        result
    }
    pub(super) async fn observe_controller(
        &mut self,
        lease: &CommandLease,
        key: &crate::workbench_state::PaneRef,
        deadline: orchbee_client_exchange::time::Instant,
    ) -> super::ReadyResult<()> {
        if self
            .attached_ref(key)?
            .control_observation_due
            .is_none_or(|due| self.clock.now() < due)
        {
            return Ok(());
        }
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        let outcome = self.control_once(
            TerminalControlAction::Observe {
                attachment_id: self.viewer_id_for(key)?,
            },
            cutoff,
        )?;
        let sampled = self.clock.now();
        let attached = self.attached_mut(key)?;
        attached.control_observation_due = Some(sampled + CONTROL_OBSERVATION_INTERVAL);
        let TerminalControlOutcome::Observed { state } = outcome else {
            return Ok(());
        };
        let (mode, geometry) = match (state.controller_id, state.geometry) {
            (Some(id), Some(geometry)) => (ControllerMode::Controlling(id), Some(geometry)),
            _ => (ControllerMode::ReadOnly, None),
        };
        attached.next_sequence = attached.next_sequence.max(state.sequence);
        if attached.mode.as_ref() == Some(&mode) && attached.accepted_geometry == geometry {
            return Ok(());
        }
        attached.control_frame =
            matches!(mode, ControllerMode::Controlling(_)).then_some(super::ControlFrame::Request);
        attached.mode = Some(mode.clone());
        attached.accepted_geometry = geometry;
        attached.reported_host_colors = None;
        // Keep the accepted picture while a newly learned grant waits for a compatible,
        // drawn frame. Ownership alone cannot open the input gate.
        self.mailbox
            .publish_notice_before(
                WorkerEvent::ControllerObserved {
                    key: key.clone(),
                    mode: ControllerMode::ReadOnly,
                    geometry: None,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, key, deadline, error))?;
        Ok(())
    }
    pub(super) async fn prepare_control_frame(
        &mut self,
        lease: &CommandLease,
        key: &crate::workbench_state::PaneRef,
        deadline: orchbee_client_exchange::time::Instant,
    ) -> super::ReadyResult<()> {
        if self.attached_ref(key)?.control_frame != Some(super::ControlFrame::Request) {
            return Ok(());
        }
        for demand in [ProjectionDemand::Paused, ProjectionDemand::Active] {
            let Some((_, outcome)) = self
                .viewer_for_ready_lease(
                    lease,
                    key,
                    TerminalViewerAction::SetProjectionDemand {
                        attachment_id: self.viewer_id_for(key)?,
                        demand,
                    },
                    deadline,
                )
                .await?
            else {
                return Ok(());
            };
            match outcome {
                TerminalViewerOutcome::FeedbackAccepted {} => {}
                TerminalViewerOutcome::Unavailable {
                    reason: ViewerUnavailableReason::TerminalRuntimeUnavailable,
                }
                | TerminalViewerOutcome::Rejected {
                    reason: ViewerRejectedReason::TerminalUnavailable,
                } => return self.dispose_lost_viewer(lease, key, deadline).await,
                // A refusal can leave the viewer paused: release it rather than wait for frames.
                refused => {
                    self.diagnostics
                        .viewer_fault_contained(ContainedCommand::ControlFrame, &refused);
                    return self.release_refused_viewer(lease, key, deadline).await;
                }
            }
        }
        self.attached_mut(key)?.control_frame = Some(super::ControlFrame::Waiting);
        Ok(())
    }
    pub(super) async fn finish_control_frame(
        &mut self,
        lease: &CommandLease,
        key: &crate::workbench_state::PaneRef,
        deadline: orchbee_client_exchange::time::Instant,
    ) -> super::ReadyResult<()> {
        let attached = self.attached_mut(key)?;
        if attached.control_frame.take().is_none() {
            return Ok(());
        }
        let mode = attached.mode.clone().ok_or(CarrierFailure::Protocol)?;
        let geometry = attached.accepted_geometry;
        let cutoff = self.effective_lease_cutoff(lease, deadline)?;
        self.mailbox
            .publish_notice_before(
                WorkerEvent::ControllerObserved {
                    key: key.clone(),
                    mode,
                    geometry,
                },
                cutoff,
                &self.clock,
            )
            .await
            .map_err(|error| self.ready_event_error(lease, key, deadline, error))?;
        Ok(())
    }
    fn retain_takeover_result(
        &mut self,
        operation: &TakeoverOperation,
        result: TakeoverResult,
    ) -> Result<()> {
        if self
            .pending_takeover
            .as_ref()
            .is_some_and(|prior| prior.operation != *operation || !result.retains(&prior.result))
        {
            return Err(CarrierFailure::Protocol);
        }
        self.pending_takeover = Some(TakeoverEvidence {
            operation: operation.clone(),
            result: result.clone(),
        });
        if !self.mailbox.retain_takeover_result(operation, result) {
            return Err(CarrierFailure::Protocol);
        }
        Ok(())
    }
}
