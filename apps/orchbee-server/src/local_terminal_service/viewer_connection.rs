//! Owns one Client connection's bounded viewers and their exact Worker attachments, including
//! deferred cleanup on owner release. It resolves exposed targets without granting input
//! authority or treating a dropped handle as confirmed physical detach.

use super::{LocalTerminalService, placement, projection::ViewerProjection};
use crate::session_coordinator::{
    BindingViewerPreparationError, PreparedBindingViewer, TargetLifecycle,
};
use crate::terminal_coordinator::{BindingViewerTarget, ViewerOperationIdentities};
use crate::viewer_ready::{ConnectionViewerReady, ViewerReadyRoute};
use crate::worker_obcn_carrier::{
    ExchangeWait, WORKER_RESPONSE_BUDGET, WorkerOperationRequest, WorkerOperationResult,
    WorkerRequestError, WorkerRequestHandle, WorkerResponseFailure,
};
use orchbee_capability_node_protocol::{
    OperationId, TerminalViewerAction as WorkerAction, TerminalViewerOutcome as WorkerOutcome,
    TerminalViewerRequest as WorkerRequest, ViewerDelivery, ViewerRejection,
};
use orchbee_client_server_protocol::{
    ClientMessage, HostEpoch, RequestId, ServerMessage, SessionId as ObcsSessionId,
    TerminalFileRequest, TerminalId as ClientTerminalId, TerminalViewerAction as Action,
    TerminalViewerOutcome as Outcome, TerminalViewerRequest, TerminalViewerResult, ViewerId,
    ViewerRejectedReason as Rejected, ViewerUnavailableReason as Unavailable,
    WorkerId as ClientWorkerId,
};
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant};

pub(in crate::local_terminal_service) mod process_sampling;
mod routing;
mod shown;
pub(super) use process_sampling::{
    CapturedAgentExplanation, NodeSample, PendingCleanup, SampledScreen, ScreenNeeds,
};
pub(super) use shown::ShownTerminals;

/// The viewers one Connection lane holds: room for a window's visible terminals with its
/// picture-in-picture and read-only viewers. A lane holds every slot in place from its first
/// request.
const MAXIMUM_CONNECTION_VIEWERS: usize = 32;
/// How often an attach waiting for a terminal's start looks again; a start answers in hundreds of
/// milliseconds.
const START_RECHECK_INTERVAL: Duration = Duration::from_millis(10);

pub(crate) struct LocalTerminalConnection<'service> {
    service: &'service LocalTerminalService,
    viewers: [Option<ViewerAttachment<'service>>; MAXIMUM_CONNECTION_VIEWERS],
    viewer_ready: Option<Arc<ConnectionViewerReady>>,
    /// Whether the Client negotiated `managed-fish`; any other reads that launch kind as `other`.
    managed_fish: bool,
}

pub(super) struct ViewerAttachment<'service> {
    pub(super) attachment_id: ViewerId,
    service: &'service LocalTerminalService,
    pub(super) handle: WorkerRequestHandle,
    pub(super) target: BindingViewerTarget,
    pub(super) controller: Option<super::controller_connection::ControllerLease<'service>>,
    pub(super) cleanup: Option<WorkerRequest>,
    projection: ViewerProjection,
    ready_route: Option<ViewerReadyRoute>,
    /// The steps a remote node's Worker took for this sampler's viewer, which answer its requests.
    sample: Option<process_sampling::Replay>,
    /// When an observation stops waiting for a remote node's Worker.
    until: Option<Instant>,
    /// A Client's viewer counts its terminal as shown while it lasts; a sampling viewer never does.
    shown: Option<shown::Shown<'service>>,
}

struct IssuedViewer<'service> {
    action: WorkerAction,
    request_id: OperationId,
    viewer: ViewerAttachment<'service>,
}

impl ViewerAttachment<'_> {
    /// The mailbox of a viewer whose Worker pushes its records.
    pub(super) fn pushed(&self) -> Option<&Arc<crate::viewer_ready::PushedViewer>> {
        self.ready_route.as_ref()?.pushed()
    }

    /// Sends one request of an observation and waits for its answer, as long as the wire does or
    /// until `until`, after which nobody knows what became of it.
    fn ask(&self, request: WorkerRequest) -> Result<WorkerOperationResult, WorkerRequestError> {
        let Some(until) = self.until else {
            return self.handle.request(WorkerOperationRequest::Viewer(request));
        };
        let exchange = self.handle.admit_observation(request, None)?;
        match exchange.recv_deadline(until) {
            ExchangeWait::Ready(answer) => *answer,
            ExchangeWait::Lost(error) => Err(error),
            ExchangeWait::Elapsed => Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
                WorkerResponseFailure::TimedOut,
            )),
        }
    }
}

impl Drop for ViewerAttachment<'_> {
    fn drop(&mut self) {
        if let Ok(mut focus) = self.service.controller_focus.lock() {
            focus.remove(
                super::controller_connection::ControlTarget::from(self.target),
                &self.attachment_id,
            );
        }
        self.controller.take();
        if self.cleanup.is_some()
            && self.service.target_lifecycle(self.target) == Some(TargetLifecycle::Disposed)
        {
            self.cleanup = None;
        }
        if let Some(cleanup) = self.cleanup.take() {
            self.handle.enqueue_detach(cleanup);
        }
    }
}

impl<'service> LocalTerminalConnection<'service> {
    pub(super) const fn new(service: &'service LocalTerminalService) -> Self {
        Self {
            service,
            viewers: [const { None }; MAXIMUM_CONNECTION_VIEWERS],
            viewer_ready: None,
            managed_fish: false,
        }
    }

    /// Viewers attached through this connection report ready records to `ready`.
    pub(crate) fn with_viewer_ready(mut self, ready: Arc<ConnectionViewerReady>) -> Self {
        self.viewer_ready = Some(ready);
        self
    }

    /// Process samples name the launch kind `managed-fish` when `named`, and `other` in its place
    /// otherwise.
    pub(crate) const fn naming_managed_fish(mut self, named: bool) -> Self {
        self.managed_fish = named;
        self
    }

    pub(crate) fn execute(&mut self, request: ClientMessage) -> ServerMessage {
        let request = match request {
            ClientMessage::TerminalControl(request) => {
                let outcome = super::controller_connection::execute(
                    self.service,
                    self.viewers
                        .iter_mut()
                        .flatten()
                        .find(|viewer| &viewer.attachment_id == request.action().attachment_id()),
                    &request,
                );
                return ServerMessage::TerminalControlResult(
                    orchbee_client_server_protocol::TerminalControlResult::new(
                        request.request_id().clone(),
                        outcome,
                    ),
                );
            }
            // A connection without streams takes its next request only after this one's answer.
            ClientMessage::TerminalFile(request) => {
                let unanswered = super::file_transfer::result(
                    request.request_id(),
                    orchbee_client_server_protocol::TerminalFileOutcome::OutcomeUnknown {},
                );
                let (answer, answered) = mpsc::sync_channel(1);
                self.store_file_chunk(request, move |message| drop(answer.send(message)));
                return answered.recv().unwrap_or(unanswered);
            }
            request => request,
        };
        let ClientMessage::TerminalViewer(request) = request else {
            return self.service.execute(request);
        };
        let outcome = self.execute_viewer(&request);
        ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
            request.request_id().clone(),
            outcome,
        ))
    }

    /// Has the Worker of the viewer `request` names store its chunk of a file, and returns without
    /// waiting. `answer` gets the one answer, maybe before this returns; it runs on the thread that
    /// reads the Worker's answers otherwise, and must not hold it up.
    pub(crate) fn store_file_chunk(
        &self,
        request: TerminalFileRequest,
        answer: impl FnOnce(ServerMessage) + Send + 'static,
    ) {
        let request_id = request.request_id().clone();
        let viewer = self
            .viewers
            .iter()
            .flatten()
            .find(|viewer| &viewer.attachment_id == request.attachment_id())
            .map(|viewer| super::file_transfer::ChunkViewer {
                handle: &viewer.handle,
                target: viewer.target,
                cleanup: viewer.cleanup,
            });
        super::file_transfer::store(self.service, viewer, request, move |outcome| {
            answer(super::file_transfer::result(&request_id, outcome));
        });
    }

    fn admit_viewer_slot(&mut self) -> bool {
        for entry in &mut self.viewers {
            let disposed = entry.as_ref().is_some_and(|viewer| {
                self.service.target_lifecycle(viewer.target) == Some(TargetLifecycle::Disposed)
            });
            // The exact monotonic proof was observed above; its gate is no longer held.
            if disposed && let Some(mut viewer) = entry.take() {
                viewer.cleanup = None;
                if let Some(controller) = viewer.controller.as_mut() {
                    controller.disarm_known_disposed();
                }
                drop(viewer);
            }
        }
        self.viewers.iter().any(Option::is_none)
    }
    fn attach(&mut self, issued: Result<IssuedViewer<'service>, Outcome>) -> Outcome {
        let IssuedViewer {
            action,
            request_id,
            mut viewer,
        } = match issued {
            Ok(issued) => issued,
            Err(outcome) => return outcome,
        };
        let Some(cleanup) = viewer.cleanup else {
            return unavailable(Unavailable::ServerBusy);
        };
        if self
            .viewers
            .iter()
            .flatten()
            .any(|existing| existing.target == viewer.target)
        {
            // This candidate never reached Worker Attach and owns no viewer cleanup.
            viewer.cleanup = None;
            return rejected(Rejected::AlreadyAttached);
        }
        // A remote node's Worker pushes the records of a viewer it can route, which saves the
        // Poll's round trip on that wire; this computer's Worker hints.
        let delivery = if self.viewer_ready.is_some()
            && self.service.viewer_worker_addresses_node(&viewer.handle)
        {
            ViewerDelivery::Pushed
        } else {
            ViewerDelivery::Hinted
        };
        // Routed first: the Worker can report the first frame ahead of its Attach reply.
        viewer.ready_route = self.viewer_ready.as_ref().and_then(|ready| {
            let routes = self.service.workers.lock().ok()?.viewer_ready_routes();
            Some(routes.route(cleanup.attachment_id, Arc::clone(ready), delivery))
        });
        let action = match action {
            WorkerAction::Attach {
                host_epoch,
                terminal_id,
                ..
            } => WorkerAction::Attach {
                host_epoch,
                terminal_id,
                delivery: if viewer.pushed().is_some() {
                    ViewerDelivery::Pushed
                } else {
                    ViewerDelivery::Hinted
                },
            },
            action => action,
        };
        let completion = viewer
            .handle
            .request(WorkerOperationRequest::Viewer(WorkerRequest {
                request_id,
                action,
                ..cleanup
            }));
        self.publish_attach(viewer, completion)
    }

    fn publish_attach(
        &mut self,
        mut viewer: ViewerAttachment<'service>,
        completion: Result<WorkerOperationResult, WorkerRequestError>,
    ) -> Outcome {
        if !self.service.viewer_worker_is_current(&viewer.handle) {
            return unavailable(Unavailable::TerminalRuntimeUnavailable);
        }
        match completion {
            Ok(WorkerOperationResult::Viewer(result)) => match result.outcome {
                WorkerOutcome::Attached => {
                    let attachment_id = ViewerId::parse(&viewer.projection.attachment_id.to_text());
                    let host_epoch = HostEpoch::parse(&viewer.projection.host_epoch.to_text());
                    let (Ok(attachment_id), Ok(host_epoch)) = (attachment_id, host_epoch) else {
                        return unavailable(Unavailable::TerminalRuntimeUnavailable);
                    };
                    let mut candidate = Some(viewer);
                    self.install_viewer(&mut candidate, attachment_id, host_epoch)
                }
                WorkerOutcome::Rejected(reason) => {
                    // A rejected Attach did not grant ownership, even on an identity collision.
                    viewer.cleanup = None;
                    if reason == ViewerRejection::CapacityExceeded {
                        unavailable(Unavailable::ServerBusy)
                    } else {
                        rejected(Rejected::TerminalUnavailable)
                    }
                }
                WorkerOutcome::Empty
                | WorkerOutcome::Record(..)
                | WorkerOutcome::FeedbackAccepted
                | WorkerOutcome::LifecycleObserved { .. }
                | WorkerOutcome::LocalTime(..)
                | WorkerOutcome::Detached
                | WorkerOutcome::RowsRejected(..)
                | WorkerOutcome::Sampled(..)
                | WorkerOutcome::FrameSuperseded
                | WorkerOutcome::FrameUnchanged => {
                    unavailable(Unavailable::TerminalRuntimeUnavailable)
                }
            },
            Err(WorkerRequestError::Backpressure) => {
                viewer.cleanup = None;
                unavailable(Unavailable::ServerBusy)
            }
            // A declined attach attached nothing, so nothing is left to detach.
            Err(
                WorkerRequestError::NotDelivered(_)
                | WorkerRequestError::Unavailable
                | WorkerRequestError::InvalidRequest(_)
                | WorkerRequestError::WrongWorker
                | WorkerRequestError::WrongGeneration
                | WorkerRequestError::Declined,
            ) => {
                viewer.cleanup = None;
                unavailable(Unavailable::TerminalRuntimeUnavailable)
            }
            _ => unavailable(Unavailable::TerminalRuntimeUnavailable),
        }
    }

    fn install_viewer(
        &mut self,
        candidate: &mut Option<ViewerAttachment<'service>>,
        attachment_id: ViewerId,
        host_epoch: HostEpoch,
    ) -> Outcome {
        let service = self.service;
        let Ok(workers) = service.workers.lock() else {
            return unavailable(Unavailable::ServerBusy);
        };
        let Some(viewer) = candidate.as_ref() else {
            return unavailable(Unavailable::TerminalRuntimeUnavailable);
        };
        if !workers.is_current(&viewer.handle) {
            return unavailable(Unavailable::TerminalRuntimeUnavailable);
        }
        let Ok(coordinator) = service.coordinator.lock() else {
            return unavailable(Unavailable::ServerBusy);
        };
        if coordinator.target_lifecycle(viewer.target) != TargetLifecycle::Unfenced {
            return unavailable(Unavailable::TerminalRuntimeUnavailable);
        }
        let Some(slot) = self.viewers.iter_mut().find(|entry| entry.is_none()) else {
            return unavailable(Unavailable::ServerBusy);
        };
        let Ok(host_terminal_id) = orchbee_client_server_protocol::HostTerminalId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(viewer.target.identity.terminal_id().as_bytes())
        )) else {
            return unavailable(Unavailable::TerminalRuntimeUnavailable);
        };
        let Ok(creation_id) = orchbee_client_server_protocol::HostCreationId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(viewer.target.identity.creation_id().as_bytes())
        )) else {
            return unavailable(Unavailable::TerminalRuntimeUnavailable);
        };
        // The first Client view opens the resume gate; observation viewers never come here.
        service.note_client_view(viewer.target);
        *slot = candidate.take().map(|mut viewer| {
            viewer.shown = Some(service.shown_terminals.show(viewer.target));
            viewer
        });
        Outcome::Attached {
            attachment_id,
            creation_id,
            host_epoch,
            host_terminal_id,
        }
    }
}

impl LocalTerminalService {
    pub(crate) const fn client_connection(&self) -> LocalTerminalConnection<'_> {
        LocalTerminalConnection::new(self)
    }

    pub(super) fn next_viewer_operation(&self) -> Option<OperationId> {
        OperationId::from_bytes(self.coordinator.lock().ok()?.allocate_identity()?).ok()
    }

    pub(super) fn viewer_worker_is_current(&self, handle: &WorkerRequestHandle) -> bool {
        let Ok(workers) = self.workers.lock() else {
            return false;
        };
        workers.is_current(handle)
    }

    /// Whether a later generation of `handle`'s Worker serves now.
    pub(super) fn viewer_worker_replaced(&self, handle: &WorkerRequestHandle) -> bool {
        let Ok(workers) = self.workers.lock() else {
            return false;
        };
        workers
            .current_for(handle)
            .is_some_and(|current| current.generation() > handle.generation())
    }

    /// Whether `handle` addresses a remote node's Worker rather than this computer's.
    pub(super) fn viewer_worker_addresses_node(&self, handle: &WorkerRequestHandle) -> bool {
        self.workers
            .lock()
            .is_ok_and(|workers| workers.addresses_node(handle))
    }

    /// Whether `worker` is a remote node's rather than this computer's.
    pub(super) fn is_node_worker(
        &self,
        worker: orchbee_capability_node_protocol::WorkerId,
    ) -> bool {
        self.workers
            .lock()
            .is_ok_and(|workers| workers.is_node(worker))
    }

    /// Whether `handle` addresses a remote node's Worker whose carrier ended. Nothing reaches that
    /// Worker any more, and its viewers end with it: it exits once its channel ends, and the node's
    /// helper ends it before the node's next Worker adopts the Host.
    pub(super) fn viewer_worker_left_with_node(&self, handle: &WorkerRequestHandle) -> bool {
        !handle.is_active() && self.viewer_worker_addresses_node(handle)
    }

    fn issue_viewer(&self, reference: &RequestId) -> Result<IssuedViewer<'_>, Outcome> {
        let workers = self
            .workers
            .lock()
            .map_err(|_| unavailable(Unavailable::ServerBusy))?;
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_| unavailable(Unavailable::ServerBusy))?;
        // The terminal's own Worker serves its viewer, on whichever node it runs.
        let handle = coordinator
            .reference_worker(reference)
            .map_or_else(
                || workers.request_handle(),
                |worker| workers.handle_for_worker(worker),
            )
            .ok_or_else(|| unavailable(Unavailable::TerminalRuntimeUnavailable))?;
        let worker = placement(Some(&handle))
            .ok_or_else(|| unavailable(Unavailable::TerminalRuntimeUnavailable))?;
        let target = coordinator
            .viewer_target(reference, worker)
            .ok_or_else(|| rejected(Rejected::TerminalUnavailable))?;
        let mut next = || {
            coordinator
                .allocate_identity()
                .and_then(|bytes| OperationId::from_bytes(bytes).ok())
                .ok_or_else(|| unavailable(Unavailable::ServerBusy))
        };
        let attachment_id = next()?;
        let request_id = next()?;
        let cleanup_id = next()?;
        drop(coordinator);
        drop(workers);
        self.build_issued_viewer(
            handle,
            target,
            ViewerOperationIdentities {
                attachment: attachment_id,
                request: request_id,
                cleanup: cleanup_id,
            },
        )
    }

    /// Attaches the exact binding. Another Client's change can expose a terminal before its start
    /// answers, so a terminal still starting is waited for, until `until` or at most as long as its
    /// Worker has to answer that start, and every check runs again each time.
    fn issue_binding_viewer(
        &self,
        session_id: &ObcsSessionId,
        worker_id: &ClientWorkerId,
        terminal_id: &ClientTerminalId,
        until: Option<Instant>,
    ) -> Result<IssuedViewer<'_>, Outcome> {
        let cap = until.or_else(|| Instant::now().checked_add(WORKER_RESPONSE_BUDGET));
        let (handle, prepared) = loop {
            match self.resolve_binding_viewer(session_id, worker_id, terminal_id) {
                Err(BindingViewerPreparationError::Starting)
                    if cap.is_some_and(|cap| Instant::now() < cap) =>
                {
                    std::thread::sleep(START_RECHECK_INTERVAL);
                }
                resolved => break resolved.map_err(binding_preparation_outcome)?,
            }
        };
        let PreparedBindingViewer { target, identities } = prepared;
        self.build_issued_viewer(handle, target, identities)
    }

    /// One resolution of the exact binding under both admission locks, released on return.
    fn resolve_binding_viewer(
        &self,
        session_id: &ObcsSessionId,
        worker_id: &ClientWorkerId,
        terminal_id: &ClientTerminalId,
    ) -> Result<(WorkerRequestHandle, PreparedBindingViewer), BindingViewerPreparationError> {
        let workers = self
            .workers
            .lock()
            .map_err(|_| BindingViewerPreparationError::ServerBusy)?;
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_| BindingViewerPreparationError::ServerBusy)?;
        // Resolve samples the carrier of the named Worker only after both admission locks are
        // held.
        let handle = super::worker_named(worker_id.as_str())
            .and_then(|worker| workers.handle_for_worker(worker));
        let prepared = coordinator.prepare_binding_viewer(
            session_id,
            worker_id,
            terminal_id,
            placement(handle.as_ref()),
        )?;
        let handle = handle.ok_or(BindingViewerPreparationError::TerminalRuntimeUnavailable)?;
        Ok((handle, prepared))
    }

    fn build_issued_viewer(
        &self,
        handle: WorkerRequestHandle,
        target: BindingViewerTarget,
        identities: ViewerOperationIdentities,
    ) -> Result<IssuedViewer<'_>, Outcome> {
        let projection = ViewerProjection::new(
            orchbee_terminal_protocol::AttachmentId::from_bytes(identities.attachment.as_bytes())
                .map_err(|_| unavailable(Unavailable::ServerBusy))?,
            orchbee_terminal_protocol::HostEpoch::from_bytes(
                target.identity.host_epoch().as_bytes(),
            )
            .map_err(|_| unavailable(Unavailable::ServerBusy))?,
        );
        Ok(IssuedViewer {
            viewer: ViewerAttachment {
                attachment_id: ViewerId::parse(&format!(
                    "{:032x}",
                    u128::from_be_bytes(identities.attachment.as_bytes())
                ))
                .map_err(|_| unavailable(Unavailable::ServerBusy))?,
                service: self,
                target,
                controller: None,
                handle,
                projection,
                ready_route: None,
                sample: None,
                until: None,
                shown: None,
                cleanup: Some(WorkerRequest {
                    request_id: identities.cleanup,
                    worker_id: target.worker.worker_id,
                    worker_generation: target.worker.generation,
                    attachment_id: identities.attachment,
                    action: WorkerAction::Detach,
                }),
            },
            request_id: identities.request,
            // The connection that routes the viewer chooses how its records come.
            action: WorkerAction::Attach {
                host_epoch: target.identity.host_epoch(),
                terminal_id: target.identity.terminal_id(),
                delivery: ViewerDelivery::Hinted,
            },
        })
    }
}

fn binding_preparation_outcome(error: BindingViewerPreparationError) -> Outcome {
    match error {
        BindingViewerPreparationError::ServerBusy => unavailable(Unavailable::ServerBusy),
        BindingViewerPreparationError::TerminalRuntimeUnavailable => {
            unavailable(Unavailable::TerminalRuntimeUnavailable)
        }
        // A start that has not answered within the wait cannot attach.
        BindingViewerPreparationError::TerminalUnavailable
        | BindingViewerPreparationError::Starting => rejected(Rejected::TerminalUnavailable),
        BindingViewerPreparationError::WorkbenchUnavailable => {
            unavailable(Unavailable::WorkbenchUnavailable)
        }
    }
}

fn rejected(reason: Rejected) -> Outcome {
    Outcome::Rejected { reason }
}
fn unavailable(reason: Unavailable) -> Outcome {
    Outcome::Unavailable { reason }
}
fn snapshot_reason(
    reason: orchbee_client_server_protocol::ViewerSnapshotReason,
) -> orchbee_capability_node_protocol::ViewerSnapshotReason {
    use orchbee_capability_node_protocol::ViewerSnapshotReason as Worker;
    use orchbee_client_server_protocol::ViewerSnapshotReason as Client;
    match reason {
        Client::BaseMismatch => Worker::BaseMismatch,
        Client::DecoderRejected => Worker::DecoderRejected,
        Client::DimensionsMismatch => Worker::DimensionsMismatch,
        Client::GenerationMismatch => Worker::GenerationMismatch,
        Client::IdentityMismatch => Worker::IdentityMismatch,
        Client::SequenceGap => Worker::SequenceGap,
        Client::StoreReset => Worker::StoreReset,
    }
}

#[cfg(test)]
mod tests;
