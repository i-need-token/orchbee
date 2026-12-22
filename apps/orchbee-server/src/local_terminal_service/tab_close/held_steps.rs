//! The lifecycle steps a Session's Workers hold for its Closes: each Worker one at a time, so a
//! machine that answers late delays what ends there and nothing else. This hands a reserved step to
//! its Worker, learns of the answer without waiting for it, and settles it into the Close that
//! reserved it. The Close decides which step comes next and what an answer means.

use std::time::Instant;

use orchbee_capability_node_protocol::{
    LifecycleUnknownReason, TerminalLifecycleRequest, TerminalLifecycleResult, WorkerGeneration,
    WorkerId,
};
use orchbee_server::{CloseStepObservation, CloseStepPrequeueFailure, CloseStepToken};
use orchbee_workbench_protocol::WorkbenchRequestId;

use super::LocalTerminalService;
use crate::{
    session_coordinator::PostcommitCoordinationError,
    worker_obcn_carrier::{
        PendingLifecycleResult, WorkerRequestError, WorkerRequestHandle, WorkerResponseFailure,
    },
};

/// The steps handed out and not settled yet. An answer nobody takes ends its Worker's carrier, so
/// whoever stops handing out steps [settles these](LocalTerminalService::settle_held_steps) first.
#[derive(Default)]
pub(in crate::local_terminal_service) struct HeldSteps(Vec<HeldStep>);

struct HeldStep {
    worker: (WorkerId, WorkerGeneration),
    answer: PendingLifecycleResult,
    /// The Close that reserved it. A Worker forgets a disposed terminal for none.
    close: Option<(WorkbenchRequestId, CloseStepToken)>,
}

impl HeldSteps {
    /// The Workers that hold a step, and take no other until they answered it.
    pub(super) fn workers(&self) -> Vec<(WorkerId, WorkerGeneration)> {
        self.0.iter().map(|step| step.worker).collect()
    }

    fn hold(
        &mut self,
        request: &TerminalLifecycleRequest,
        answer: PendingLifecycleResult,
        close: Option<(WorkbenchRequestId, CloseStepToken)>,
    ) {
        self.0.push(HeldStep {
            worker: (
                request.authorization.worker_id,
                request.authorization.worker_generation,
            ),
            answer,
            close,
        });
    }
}

impl LocalTerminalService {
    /// Hands the step `token` that `close` reserved to the Worker behind `handle`. The Close learns
    /// at once when there is none, or it does not take the step.
    pub(super) fn hand_out_close_step(
        &self,
        held: &mut HeldSteps,
        handle: Option<&WorkerRequestHandle>,
        close: WorkbenchRequestId,
        token: CloseStepToken,
    ) -> Result<(), PostcommitCoordinationError> {
        let request = token.request();
        let submitted = handle
            .ok_or(WorkerRequestError::Unavailable)
            .and_then(|handle| {
                handle.submit_lifecycle_waking(request, self.close_maintenance.release_waker())
            });
        let answer = match submitted {
            Ok(answer) => answer,
            Err(error) => {
                let failure = match error {
                    WorkerRequestError::Backpressure => CloseStepPrequeueFailure::Backpressure,
                    WorkerRequestError::Unavailable => CloseStepPrequeueFailure::Unavailable,
                    _ => CloseStepPrequeueFailure::IdentityConflict,
                };
                return self
                    .coordinator
                    .lock()
                    .map_err(|_| PostcommitCoordinationError)?
                    .close_authority()?
                    .reject_terminal_tab_close_step_prequeue(&close, token, Instant::now(), failure)
                    .map_err(|_| PostcommitCoordinationError);
            }
        };
        // Confirmation cannot be suppressed by attempt expiry or Worker replacement.
        #[cfg(test)]
        self.run_close_admission_hook();
        let confirmation = self
            .coordinator
            .lock()
            .map_err(|_| PostcommitCoordinationError)
            .and_then(|mut coordinator| {
                coordinator
                    .close_authority()?
                    .confirm_terminal_tab_close_step_admitted(
                        &close,
                        &token,
                        answer.admitted_observed_at(),
                    )
                    .map_err(|_| PostcommitCoordinationError)
            });
        held.hold(&request, answer, Some((close, token)));
        confirmation
    }

    /// Has the Worker behind `handle` forget the disposed terminal `request` names. Every answer
    /// ends it: Retired, or a refusal that leaves the Worker a record it no longer counts.
    pub(super) fn hand_out_retirement(
        &self,
        held: &mut HeldSteps,
        handle: &WorkerRequestHandle,
        request: TerminalLifecycleRequest,
    ) {
        if let Ok(answer) =
            handle.submit_lifecycle_waking(request, self.close_maintenance.release_waker())
        {
            held.hold(&request, answer, None);
        }
    }

    /// Settles the steps whose Workers answered.
    pub(super) fn settle_answered_steps(
        &self,
        held: &mut HeldSteps,
    ) -> Result<(), PostcommitCoordinationError> {
        let mut index = 0;
        while let Some(step) = held.0.get(index) {
            let Some(answer) = step.answer.answered() else {
                index += 1;
                continue;
            };
            if let Some((close, token)) = held.0.swap_remove(index).close {
                self.settle_close_step(&close, token, &answer)?;
            }
        }
        Ok(())
    }

    /// Waits for the answer of each step still held and settles it, for an owner that ends.
    pub(in crate::local_terminal_service) fn settle_held_steps(&self, held: &mut HeldSteps) {
        for step in held.0.drain(..) {
            let answer = step.answer.wait();
            if let Some((close, token)) = step.close {
                // The owner ends either way; the steps left still have their answers to take.
                let _settled = self.settle_close_step(&close, token, &answer);
            }
        }
    }

    fn settle_close_step(
        &self,
        close: &WorkbenchRequestId,
        token: CloseStepToken,
        answer: &Result<TerminalLifecycleResult, WorkerRequestError>,
    ) -> Result<(), PostcommitCoordinationError> {
        #[cfg(test)]
        self.run_close_result_hook();
        let observation = match answer {
            Ok(result) => CloseStepObservation::Result(result),
            // A decline means the Worker did nothing for this step.
            Err(
                WorkerRequestError::Unavailable
                | WorkerRequestError::NotDelivered(_)
                | WorkerRequestError::Declined,
            ) => CloseStepObservation::NotDelivered,
            Err(WorkerRequestError::PostDeliveryOutcomeUnknown(reason)) => {
                CloseStepObservation::OutcomeUnknown(match reason {
                    WorkerResponseFailure::TimedOut => LifecycleUnknownReason::Deadline,
                    WorkerResponseFailure::Disconnected
                    | WorkerResponseFailure::CarrierStopped
                    | WorkerResponseFailure::Io(_) => LifecycleUnknownReason::TransportLost,
                    _ => LifecycleUnknownReason::InvalidResponse,
                })
            }
            Err(_) => CloseStepObservation::OutcomeUnknown(LifecycleUnknownReason::InvalidResponse),
        };
        self.coordinator
            .lock()
            .map_err(|_| PostcommitCoordinationError)?
            .close_authority()?
            .settle_terminal_tab_close_step(close, token, Instant::now(), observation)
            .map_err(|_| PostcommitCoordinationError)
    }
}
