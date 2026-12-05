//! One temporary process/screen viewer; unsettled cleanup blocks the sampler's next attachment.
use super::{
    BindingViewerTarget, ClientTerminalId, ClientWorkerId, IssuedViewer, LocalTerminalService,
    ObcsSessionId, TargetLifecycle, WorkerOperationRequest, WorkerOperationResult, WorkerOutcome,
    WorkerRequest, WorkerRequestError, WorkerRequestHandle,
};
use crate::agent_screen::ScreenDetector;
use crate::local_terminal_service::agent_quota_resume::QuotaResumes;
use crate::session_coordinator::ProcessObservationTarget;
use orchbee_capability_node_protocol::{OperationId, ViewerSampleRows, ViewerSampleStep};
use std::sync::atomic::{AtomicBool, Ordering};
pub(in crate::local_terminal_service) mod screen;

/// What an observer sample reads of a terminal's screen, from what earlier samples of it found. A
/// remote node's Worker takes the whole sample in one request, so it needs to know in advance; a
/// sampler that asks step by step reads what each step shows it needs.
#[derive(Clone, Copy, Default)]
pub(in crate::local_terminal_service) struct ScreenNeeds {
    /// An Agent runs there, whose screen a sample reads between two process samples.
    pub(in crate::local_terminal_service) agent: bool,
    /// The last screen captured held a dialog told apart by style, read with its text.
    pub(in crate::local_terminal_service) styles: bool,
}

impl ScreenNeeds {
    const fn rows(self) -> ViewerSampleRows {
        match (self.agent, self.styles) {
            (false, _) => ViewerSampleRows::Skip,
            (true, false) => ViewerSampleRows::Text,
            (true, true) => ViewerSampleRows::Styled,
        }
    }
}

/// The steps a remote node's Worker took for one sample after its Attach. Each request of the
/// sampler takes the next step that took that very action, past steps it did not ask for, and
/// none once they run out: a step the Worker did not take answers as a failed request would.
pub(in crate::local_terminal_service) struct Replay(
    std::cell::RefCell<std::vec::IntoIter<ViewerSampleStep>>,
);

impl Replay {
    pub(in crate::local_terminal_service) fn answer(
        &self,
        action: &super::WorkerAction,
    ) -> Option<(OperationId, WorkerOutcome)> {
        self.0
            .borrow_mut()
            .find(|step| step.action == *action)
            .map(|step| (step.request_id, step.outcome))
    }
}

/// A sample's result as the result of its first step, the Attach, which names `attach`; then
/// the steps after it, and whether its last step detached the viewer.
fn split_sample(
    result: Result<WorkerOperationResult, WorkerRequestError>,
    attach: super::WorkerAction,
) -> (
    Result<WorkerOperationResult, WorkerRequestError>,
    Option<(Replay, bool)>,
) {
    let Ok(WorkerOperationResult::Viewer(mut result)) = result else {
        return (result, None);
    };
    let WorkerOutcome::Sampled(steps) = &mut result.outcome else {
        return (Ok(WorkerOperationResult::Viewer(result)), None);
    };
    let steps = std::mem::take(steps);
    let detached = steps.last().is_some_and(|step| {
        step.action == super::WorkerAction::Detach && step.outcome == WorkerOutcome::Detached
    });
    let mut steps = steps.into_iter();
    result.outcome = match steps.next() {
        Some(step) if step.action == attach => step.outcome,
        // Not this viewer's Attach: nothing the sampler knows of attached.
        _ => WorkerOutcome::Empty,
    };
    (
        Ok(WorkerOperationResult::Viewer(result)),
        Some((Replay(std::cell::RefCell::new(steps)), detached)),
    )
}

pub(in crate::local_terminal_service) struct CapturedAgentExplanation {
    pub(in crate::local_terminal_service) explanation:
        orchbee_workbench_protocol::AgentScreenExplanation,
    pub(in crate::local_terminal_service) sample: orchbee_workbench_protocol::AgentDetectionSample,
    /// The input area's first row in `sample`'s screen, from the same capture.
    pub(in crate::local_terminal_service) input_row: Option<u16>,
}

/// Owned by the periodic sampler until exact Detach/Disposed, or matching Session shutdown proves Worker exit.
pub(in crate::local_terminal_service) struct PendingCleanup {
    handle: WorkerRequestHandle,
    target: BindingViewerTarget,
    template: WorkerRequest,
}
impl PendingCleanup {
    pub(in crate::local_terminal_service) fn matches_target(
        &self,
        target: BindingViewerTarget,
    ) -> bool {
        self.target == target
    }
    pub(in crate::local_terminal_service) fn matches_worker(
        &self,
        handle: &WorkerRequestHandle,
    ) -> bool {
        self.handle.worker_id() == handle.worker_id()
            && self.handle.generation() == handle.generation()
    }
    /// Whether this cleanup is owed to a remote node's Worker rather than this computer's.
    pub(in crate::local_terminal_service) fn addresses_node(
        &self,
        service: &LocalTerminalService,
    ) -> bool {
        service.viewer_worker_addresses_node(&self.handle)
    }
    pub(in crate::local_terminal_service) fn settle(&self, service: &LocalTerminalService) -> bool {
        if service.target_lifecycle(self.target) == Some(TargetLifecycle::Disposed) {
            return true;
        }
        // A replacement serves only once the Worker it replaced is proven gone, and that Worker's
        // viewers ended with it.
        if service.viewer_worker_replaced(&self.handle) {
            return true;
        }
        // A remote node's Worker whose channel ended took its viewers with it, so no capture or
        // observation waits for that node to return.
        if service.viewer_worker_left_with_node(&self.handle) {
            return true;
        }
        if !service.viewer_worker_is_current(&self.handle) {
            return false;
        }
        let Some(request_id) = service.next_viewer_operation() else {
            return false;
        };
        // Exact-viewer Detach is idempotent. Every attempt gets a new correlation and consumes its completion.
        matches!(self.handle.request(WorkerOperationRequest::Viewer(WorkerRequest{request_id,..self.template})),
            Ok(WorkerOperationResult::Viewer(result)) if result.outcome==WorkerOutcome::Detached)
    }
}
impl LocalTerminalService {
    pub(in crate::local_terminal_service) fn sample_agent_explanation(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        detector: &ScreenDetector,
        provider: orchbee_agent_observation_protocol::AgentReportProvider,
    ) -> (Option<CapturedAgentExplanation>, Option<PendingCleanup>) {
        let mut explanation = None;
        let pending = self.with_observation_viewer(target, stop, |viewer, template| {
            explanation = screen::explain(viewer, template, stop, detector, provider);
        });
        (explanation, pending)
    }
    /// One live terminal's close evidence on a temporary viewer, each fact published as soon as
    /// it is read.
    pub(in crate::local_terminal_service) fn sample_close_facts(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        publish: &mut dyn FnMut(crate::local_terminal_service::tab_close::evidence::CloseFacts),
    ) -> Option<PendingCleanup> {
        self.with_observation_viewer(target, stop, |viewer, template| {
            screen::close_facts(viewer, template, stop, publish);
        })
    }
    /// One observer sample of `target`, which reads its screen as `needs` says and leaves there
    /// what this sample found.
    pub(in crate::local_terminal_service) fn sample_process_target(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        detector: &ScreenDetector,
        quota_resumes: Option<&mut QuotaResumes>,
        needs: &mut ScreenNeeds,
    ) -> Option<PendingCleanup> {
        self.observation_viewer(target, stop, Some(needs.rows()), |viewer, template| {
            screen::observe(
                viewer,
                template,
                stop,
                detector,
                quota_resumes,
                &mut needs.styles,
            );
        })
    }

    /// One terminal's prompt evidence on a temporary viewer, for a resume or an Agent start.
    pub(in crate::local_terminal_service) fn sample_resume_facts(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
    ) -> (
        Option<crate::local_terminal_service::prompt_readiness::ResumeFacts>,
        Option<PendingCleanup>,
    ) {
        let mut facts = None;
        let pending = self.with_observation_viewer(target, stop, |viewer, template| {
            facts = Some(screen::resume_facts(viewer, template, stop));
        });
        (facts, pending)
    }

    pub(in crate::local_terminal_service) fn sample_checkpoint_directory(
        &self,
        target: &ProcessObservationTarget,
    ) -> (
        Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        Option<PendingCleanup>,
    ) {
        self.sample_current_directory(target, &AtomicBool::new(false))
    }

    /// The directory `target`'s shell reported, else its root process's.
    pub(in crate::local_terminal_service) fn sample_current_directory(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
    ) -> (
        Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        Option<PendingCleanup>,
    ) {
        let mut directory = None;
        let pending = self.with_observation_viewer(target, stop, |viewer, template| {
            directory = screen::directory(viewer, template, stop);
        });
        (directory, pending)
    }

    pub(in crate::local_terminal_service) fn with_observation_viewer(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        self.observation_viewer(target, stop, None, observe)
    }

    /// With `rows`, a remote node's Worker takes the whole sample in one request, reading those
    /// rows, which spares the link a round trip for each step.
    fn observation_viewer(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        rows: Option<ViewerSampleRows>,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        if stop.load(Ordering::Acquire) {
            return None;
        }
        let (Ok(session), Ok(worker), Ok(terminal)) = (
            ObcsSessionId::parse(target.session_id.as_str()),
            ClientWorkerId::parse(target.binding.worker_id.as_str()),
            ClientTerminalId::parse(target.binding.terminal_id.as_str()),
        ) else {
            return None;
        };
        let Ok(issued) = self.issue_binding_viewer(&session, &worker, &terminal) else {
            return None;
        };
        self.with_issued_observation_viewer(target, stop, issued, rows, observe)
    }

    pub(in crate::local_terminal_service) fn with_reference_observation_viewer(
        &self,
        target: &ProcessObservationTarget,
        reference: &orchbee_client_server_protocol::RequestId,
        stop: &AtomicBool,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        if stop.load(Ordering::Acquire) {
            return None;
        }
        let Ok(issued) = self.issue_viewer(reference) else {
            return None;
        };
        self.with_issued_observation_viewer(target, stop, issued, None, observe)
    }

    fn with_issued_observation_viewer(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        mut issued: IssuedViewer<'_>,
        rows: Option<ViewerSampleRows>,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        if issued.viewer.target != target.target || stop.load(Ordering::Acquire) {
            // Nothing was submitted; this candidate never owned an attachment.
            issued.viewer.cleanup = None;
            return None;
        }
        let template = issued.viewer.cleanup.expect("issued viewer cleanup");
        let rows = rows.filter(|_| self.viewer_worker_addresses_node(&issued.viewer.handle));
        let action = match rows {
            Some(rows) => super::WorkerAction::Sample {
                target: issued.viewer.target.identity,
                rows,
            },
            None => issued.action,
        };
        let result = issued
            .viewer
            .handle
            .request(WorkerOperationRequest::Viewer(WorkerRequest {
                request_id: issued.request_id,
                action,
                ..template
            }));
        let (result, sample) = match rows {
            Some(_) => split_sample(result, issued.action),
            None => (result, None),
        };
        let detached = sample.as_ref().is_some_and(|(_, detached)| *detached);
        issued.viewer.sample = sample.map(|(replay, _)| replay);
        let attached = match result {
            Ok(WorkerOperationResult::Viewer(result))
                if result.outcome == WorkerOutcome::Attached =>
            {
                true
            }
            Ok(WorkerOperationResult::Viewer(result))
                if matches!(result.outcome, WorkerOutcome::Rejected(_)) =>
            {
                issued.viewer.cleanup = None;
                return None;
            }
            Err(
                WorkerRequestError::Backpressure
                | WorkerRequestError::Unavailable
                | WorkerRequestError::InvalidRequest(_)
                | WorkerRequestError::WrongWorker
                | WorkerRequestError::WrongGeneration
                | WorkerRequestError::NotDelivered(_)
                | WorkerRequestError::Declined,
            ) => {
                issued.viewer.cleanup = None;
                return None;
            }
            // Action/result admission belongs to the protocol; this step consumes only its requested viewer record or acknowledgment.
            _ => false,
        };
        if attached
            && !stop.load(Ordering::Acquire)
            && self.viewer_worker_is_current(&issued.viewer.handle)
            && self.target_lifecycle(issued.viewer.target) == Some(TargetLifecycle::Unfenced)
        {
            observe(&mut issued.viewer, template);
        }
        if detached {
            // The sample's own last step detached the viewer.
            issued.viewer.cleanup = None;
            return None;
        }
        let pending = PendingCleanup {
            handle: issued.viewer.handle.clone(),
            target: issued.viewer.target,
            template: issued
                .viewer
                .cleanup
                .take()
                .expect("transfer owned cleanup"),
        };
        // The Attach attempt has settled before this cleanup; no Required receiver is abandoned.
        (!pending.settle(self)).then_some(pending)
    }
}
