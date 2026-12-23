//! Admits retained close lifecycle work into the Worker carrier and wakes its owner when the
//! exact result settles. It preserves an outstanding physical request after local wait
//! cancellation without advancing the close state machine itself.

use std::{
    fmt,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::{self, Receiver, TryRecvError},
    },
    time::Instant,
};

use orchbee_capability_node_protocol::{
    TerminalLifecycleRequest, TerminalLifecycleResult, encode_message,
};

use super::{
    AdmitOutcome, CompletionDelivery, PendingRequest, RequestLane, WorkerOperationRequest,
    WorkerOperationResult, WorkerRequestError, WorkerRequestHandle, WorkerResponseFailure,
};

#[must_use = "an admitted lifecycle request must be settled even after its attempt deadline"]
pub(crate) struct PendingLifecycleResult {
    result: Receiver<Result<WorkerOperationResult, WorkerRequestError>>,
    complete_write: Arc<AtomicBool>,
    admitted_observed_at: Instant,
}

impl PendingLifecycleResult {
    pub(crate) const fn admitted_observed_at(&self) -> Instant {
        self.admitted_observed_at
    }

    pub(crate) fn wait(self) -> Result<TerminalLifecycleResult, WorkerRequestError> {
        self.read(self.result.recv().ok())
    }

    /// The answer once there is one, without waiting for it. Whoever read it asks no more.
    pub(crate) fn answered(&self) -> Option<Result<TerminalLifecycleResult, WorkerRequestError>> {
        match self.result.try_recv() {
            Ok(result) => Some(self.read(Some(result))),
            Err(TryRecvError::Disconnected) => Some(self.read(None)),
            Err(TryRecvError::Empty) => None,
        }
    }

    /// What `delivered` answers, `None` being a carrier that went without one.
    fn read(
        &self,
        delivered: Option<Result<WorkerOperationResult, WorkerRequestError>>,
    ) -> Result<TerminalLifecycleResult, WorkerRequestError> {
        match delivered {
            Some(Ok(WorkerOperationResult::Lifecycle(result))) => Ok(result),
            Some(Ok(_)) => Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
                WorkerResponseFailure::WrongResultKind,
            )),
            Some(Err(error)) => Err(error),
            None if self.complete_write.load(Ordering::Acquire) => {
                Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
                    WorkerResponseFailure::CarrierStopped,
                ))
            }
            None => Err(WorkerRequestError::Unavailable),
        }
    }
}

/// Tells a requester that does not wait that its request settled, by going with it: it is dropped
/// once the answer was delivered, or none can come any more.
pub(super) struct SettledNotice(pub(super) Arc<dyn Fn() + Send + Sync>);

impl Drop for SettledNotice {
    fn drop(&mut self) {
        (self.0)();
    }
}

impl fmt::Debug for SettledNotice {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("SettledNotice")
    }
}

impl WorkerRequestHandle {
    /// Queues `request` for a requester that waits for its answer.
    pub(crate) fn submit_lifecycle(
        &self,
        request: TerminalLifecycleRequest,
    ) -> Result<PendingLifecycleResult, WorkerRequestError> {
        self.admit_lifecycle(request, None)
    }

    /// Queues `request` for a requester that goes on: `wake` runs, on the wire owner's thread, once
    /// [`PendingLifecycleResult::answered`] has the answer. It must not block.
    pub(crate) fn submit_lifecycle_waking(
        &self,
        request: TerminalLifecycleRequest,
        wake: Arc<dyn Fn() + Send + Sync>,
    ) -> Result<PendingLifecycleResult, WorkerRequestError> {
        self.admit_lifecycle(request, Some(SettledNotice(wake)))
    }

    fn admit_lifecycle(
        &self,
        request: TerminalLifecycleRequest,
        settled: Option<SettledNotice>,
    ) -> Result<PendingLifecycleResult, WorkerRequestError> {
        if !self.is_active() {
            return Err(WorkerRequestError::Unavailable);
        }
        if request.authorization.worker_id.as_bytes() != self.worker_id.as_bytes() {
            return Err(WorkerRequestError::WrongWorker);
        }
        if request.authorization.worker_generation.get() != self.generation.get() {
            return Err(WorkerRequestError::WrongGeneration);
        }
        let request = WorkerOperationRequest::Lifecycle(request);
        let encoded =
            encode_message(&request.message()).map_err(WorkerRequestError::InvalidRequest)?;
        let (completion, result) = mpsc::sync_channel(1);
        let complete_write = Arc::new(AtomicBool::new(false));
        let pending = PendingRequest {
            completion: CompletionDelivery::for_request(&request, completion),
            complete_write: Arc::clone(&complete_write),
            encoded,
            request,
            wait: super::UnwrittenWait::Since(Instant::now()),
            place: super::WindowPlace::Taken,
            _settled: settled,
        };
        match self.queue.try_admit(RequestLane::High, pending) {
            AdmitOutcome::Admitted => Ok(PendingLifecycleResult {
                result,
                complete_write,
                // An observation after enqueue, not the queue's linearization instant.
                admitted_observed_at: Instant::now(),
            }),
            AdmitOutcome::Full if self.is_active() => Err(WorkerRequestError::Backpressure),
            AdmitOutcome::Full | AdmitOutcome::Closed => Err(WorkerRequestError::Unavailable),
        }
    }
}
