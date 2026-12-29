//! Temporary process and screen viewers. A viewer whose end is not proven leaves a cleanup, and
//! nothing else attaches at its Worker until that settles. This computer's Worker is waited for. A
//! remote node's is asked and its answer looked for later, or waited for until the read's own time
//! limit, so a machine whose link stands still holds up no other's terminals. Such a Worker takes
//! every step of an observer sample, and of a read for acting there, in one request.
use super::{
    BindingViewerTarget, ClientTerminalId, ClientWorkerId, IssuedViewer, LocalTerminalService,
    ObcsSessionId, TargetLifecycle, ViewerOperationIdentities, WORKER_RESPONSE_BUDGET,
    WorkerOperationRequest, WorkerOperationResult, WorkerOutcome, WorkerRequest,
    WorkerRequestError, WorkerRequestHandle, WorkerResponseFailure,
};
use crate::agent_screen::ScreenDetector;
use crate::local_terminal_service::agent_quota_resume::QuotaResumes;
use crate::session_coordinator::{HostAgentRun, ProcessObservationTarget};
use crate::worker_obcn_carrier::{ExchangeWait, PendingExchange};
use orchbee_capability_node_protocol::{
    OperationId, ViewerRejection, ViewerSampleRows, ViewerSampleStep,
};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Instant,
};
pub(in crate::local_terminal_service) mod screen;
pub(in crate::local_terminal_service) use screen::SampledScreen;

/// What an observer sample reads of a terminal's screen, from what earlier samples of it found. A
/// remote node's Worker takes the whole sample in one request, so it needs to know in advance; a
/// sampler that asks step by step reads what each step shows it needs.
#[derive(Default)]
pub(in crate::local_terminal_service) struct ScreenNeeds {
    /// An Agent runs there, whose screen a sample reads between two process samples.
    pub(in crate::local_terminal_service) agent: bool,
    /// The last screen captured held a dialog told apart by style, read with its text.
    pub(in crate::local_terminal_service) styles: bool,
    /// The generation and revision of the frame this sample found; none where it found none.
    pub(in crate::local_terminal_service) version: Option<(u64, u64)>,
    /// The screen the last sample of a remote node's terminal read, which the next one names as
    /// seen: while the terminal still shows it, the Worker sends neither its frame nor its rows.
    pub(in crate::local_terminal_service) last: Option<SampledScreen>,
}

impl ScreenNeeds {
    const fn rows(&self) -> ViewerSampleRows {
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
pub(in crate::local_terminal_service) struct Replay {
    steps: std::cell::RefCell<std::vec::IntoIter<ViewerSampleStep>>,
    /// The sample's own last step detached its viewer.
    detached: bool,
}

impl Replay {
    pub(in crate::local_terminal_service) fn answer(
        &self,
        action: &super::WorkerAction,
    ) -> Option<(OperationId, WorkerOutcome)> {
        self.steps
            .borrow_mut()
            .find(|step| step.action == *action)
            .map(|step| (step.request_id, step.outcome))
    }
}

/// A sample's result as the result of its first step, the Attach, which names `attach`; then
/// the steps after it.
fn split_sample(
    result: Result<WorkerOperationResult, WorkerRequestError>,
    attach: super::WorkerAction,
) -> (
    Result<WorkerOperationResult, WorkerRequestError>,
    Option<Replay>,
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
        Some(Replay {
            steps: std::cell::RefCell::new(steps),
            detached,
        }),
    )
}

/// One sample a remote node's Worker was asked for. The sampler looks for its answer and does not
/// wait for it; a read for acting there waits, on a thread of its own.
pub(in crate::local_terminal_service) struct NodeSample {
    handle: WorkerRequestHandle,
    target: BindingViewerTarget,
    identities: ViewerOperationIdentities,
    needs: ScreenNeeds,
    /// Nothing the sample reads is older.
    asked: Instant,
    exchange: PendingExchange,
}

impl NodeSample {
    /// The Worker's answer or the failure of its wire, if either has come.
    pub(in crate::local_terminal_service) fn answer(
        &self,
    ) -> Option<Result<WorkerOperationResult, WorkerRequestError>> {
        match self.exchange.recv_deadline(Instant::now()) {
            ExchangeWait::Ready(result) => Some(*result),
            ExchangeWait::Lost(error) => Some(Err(error)),
            ExchangeWait::Elapsed => None,
        }
    }

    /// The Worker's answer, waited for until `until`, after which nobody knows what became of it.
    fn wait(&self, until: Instant) -> Result<WorkerOperationResult, WorkerRequestError> {
        match self.exchange.recv_deadline(until) {
            ExchangeWait::Ready(result) => *result,
            ExchangeWait::Lost(error) => Err(error),
            ExchangeWait::Elapsed => Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
                WorkerResponseFailure::TimedOut,
            )),
        }
    }
}

pub(in crate::local_terminal_service) struct CapturedAgentExplanation {
    pub(in crate::local_terminal_service) explanation:
        orchbee_workbench_protocol::AgentScreenExplanation,
    pub(in crate::local_terminal_service) sample: orchbee_workbench_protocol::AgentDetectionSample,
    /// The input area's first row in `sample`'s screen, from the same capture.
    pub(in crate::local_terminal_service) input_row: Option<u16>,
}

/// Owned by the reader whose viewer it ends until exact Detach/Disposed, or matching Session shutdown proves Worker exit.
pub(in crate::local_terminal_service) struct PendingCleanup {
    handle: WorkerRequestHandle,
    target: BindingViewerTarget,
    template: WorkerRequest,
    /// The Detach a remote node's Worker has not answered yet.
    detach: Option<PendingExchange>,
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
    /// The Worker that owes this cleanup.
    pub(in crate::local_terminal_service) fn worker(
        &self,
    ) -> orchbee_capability_node_protocol::WorkerId {
        self.target.worker.worker_id
    }
    /// Whether this cleanup is owed to a remote node's Worker rather than this computer's.
    pub(in crate::local_terminal_service) fn addresses_node(
        &self,
        service: &LocalTerminalService,
    ) -> bool {
        service.viewer_worker_addresses_node(&self.handle)
    }
    /// Whether the viewer's end is proven. This computer's Worker is asked and waited for. A remote
    /// node's is waited for until `until`; the next call then looks for the answer to the same
    /// Detach, which that Worker gives once its link moves again.
    pub(in crate::local_terminal_service) fn settle(
        &mut self,
        service: &LocalTerminalService,
        until: Instant,
    ) -> bool {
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
        let answer = if self.addresses_node(service) {
            let asked = self.detach.take().or_else(|| {
                let detach = self.detach(service)?;
                self.handle.admit_observation(detach, None).ok()
            });
            let Some(asked) = asked else {
                return false;
            };
            match asked.recv_deadline(until) {
                ExchangeWait::Ready(answer) => *answer,
                ExchangeWait::Elapsed => {
                    self.detach = Some(asked);
                    return false;
                }
                ExchangeWait::Lost(_) => return false,
            }
        } else {
            let Some(detach) = self.detach(service) else {
                return false;
            };
            self.handle.request(WorkerOperationRequest::Viewer(detach))
        };
        // A Worker answers in the order it is asked. One that finds no such viewer therefore has
        // none any more: a sample's own last step ended it, or an earlier Detach whose answer came
        // too late to count.
        matches!(
            answer,
            Ok(WorkerOperationResult::Viewer(result)) if matches!(
                result.outcome,
                WorkerOutcome::Detached
                    | WorkerOutcome::Rejected(ViewerRejection::AttachmentUnavailable)
            )
        )
    }
    /// One more request to end the viewer, under a correlation of its own.
    fn detach(&self, service: &LocalTerminalService) -> Option<WorkerRequest> {
        Some(WorkerRequest {
            request_id: service.next_viewer_operation()?,
            ..self.template
        })
    }
}
impl LocalTerminalService {
    pub(in crate::local_terminal_service) fn sample_agent_explanation(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        until: Option<Instant>,
        detector: &ScreenDetector,
        provider: orchbee_agent_observation_protocol::AgentReportProvider,
    ) -> (Option<CapturedAgentExplanation>, Option<PendingCleanup>) {
        let mut explanation = None;
        let pending = self.with_observation_viewer(target, stop, until, |viewer, template| {
            explanation = screen::explain(viewer, template, stop, detector, provider);
        });
        (explanation, pending)
    }
    /// One read of `target`'s screen for acting on its Agent's interface, with the Agent run it
    /// shows, or that the Agent is gone where `run` ended there.
    pub(in crate::local_terminal_service) fn sample_interface_screen(
        &self,
        target: &ProcessObservationTarget,
        run: Option<HostAgentRun>,
        stop: &AtomicBool,
        until: Option<Instant>,
    ) -> (Option<screen::InterfaceRead>, Option<PendingCleanup>) {
        let mut screen = None;
        let pending = self.with_acting_viewer(target, stop, until, |viewer, template| {
            screen = screen::interface_screen(viewer, template, stop, run);
        });
        (screen, pending)
    }
    /// One live terminal's close evidence on a temporary viewer, each fact published as soon as
    /// it is read.
    pub(in crate::local_terminal_service) fn sample_close_facts(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        until: Option<Instant>,
        publish: &mut dyn FnMut(crate::local_terminal_service::tab_close::evidence::CloseFacts),
    ) -> Option<PendingCleanup> {
        self.with_observation_viewer(target, stop, until, |viewer, template| {
            screen::close_facts(viewer, template, stop, publish);
        })
    }
    /// One observer sample of `target`, a terminal of this computer, which reads its screen as
    /// `needs` says and leaves there what this sample found.
    pub(in crate::local_terminal_service) fn sample_process_target(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        detector: &ScreenDetector,
        quota_resumes: Option<&mut QuotaResumes>,
        needs: &mut ScreenNeeds,
    ) -> Option<PendingCleanup> {
        self.with_observation_viewer(target, stop, None, |viewer, template| {
            let started = Instant::now();
            screen::observe(
                viewer,
                template,
                stop,
                detector,
                quota_resumes,
                needs,
                started,
            );
        })
    }

    /// Asks a remote node's Worker for one observer sample of `target`, which spares the link a
    /// round trip for each step. It reads the rows `needs` names, and neither those nor the fresh
    /// frame when that frame is of the screen the last sample read. `answered` runs once
    /// [`NodeSample::answer`] has the answer. None when nothing was asked.
    pub(in crate::local_terminal_service) fn ask_node_sample(
        &self,
        target: &ProcessObservationTarget,
        needs: ScreenNeeds,
        answered: Option<Arc<dyn Fn() + Send + Sync>>,
    ) -> Option<NodeSample> {
        let mut issued = self.issued_observation_viewer(target, None)?;
        // Nothing owns an attachment before the Worker takes the sample.
        let template = issued.viewer.cleanup.take()?;
        if issued.viewer.target != target.target {
            return None;
        }
        let rows = needs.rows();
        let seen = needs
            .last
            .as_ref()
            .and_then(|last| last.seen(target.target.identity, rows));
        let asked = Instant::now();
        let request = WorkerRequest {
            request_id: issued.request_id,
            action: super::WorkerAction::Sample {
                target: target.target.identity,
                rows,
                seen,
            },
            ..template
        };
        let exchange = (issued.viewer.handle)
            .admit_observation(request, answered)
            .ok()?;
        Some(NodeSample {
            handle: issued.viewer.handle.clone(),
            target: issued.viewer.target,
            identities: ViewerOperationIdentities {
                attachment: template.attachment_id,
                request: issued.request_id,
                cleanup: template.request_id,
            },
            needs,
            asked,
            exchange,
        })
    }

    /// Weighs the answer to `sample` and gives back what the terminal's next sample needs.
    pub(in crate::local_terminal_service) fn take_node_sample(
        &self,
        mut sample: NodeSample,
        answer: Result<WorkerOperationResult, WorkerRequestError>,
        stop: &AtomicBool,
        detector: &ScreenDetector,
        quota_resumes: &mut QuotaResumes,
    ) -> (ScreenNeeds, Option<PendingCleanup>) {
        let mut needs = std::mem::take(&mut sample.needs);
        let asked = sample.asked;
        let pending = self.read_node_sample(sample, answer, stop, |viewer, template| {
            needs.last = screen::observe(
                viewer,
                template,
                stop,
                detector,
                Some(quota_resumes),
                &mut needs,
                asked,
            );
        });
        (needs, pending)
    }

    /// Has `observe` read what the `answer` to `sample` holds, as if through a viewer of its own.
    fn read_node_sample(
        &self,
        sample: NodeSample,
        answer: Result<WorkerOperationResult, WorkerRequestError>,
        stop: &AtomicBool,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        let NodeSample {
            handle,
            target,
            identities,
            ..
        } = sample;
        let mut issued = self.build_issued_viewer(handle, target, identities).ok()?;
        let (attach, steps) = split_sample(answer, issued.action);
        issued.viewer.sample = steps;
        // A later turn looks for the end of a viewer the sample did not end itself.
        issued.viewer.until = Some(Instant::now());
        self.observe_attached(issued.viewer, attach, stop, observe)
    }

    /// One terminal's prompt evidence on a temporary viewer, for a resume or an Agent start.
    pub(in crate::local_terminal_service) fn sample_resume_facts(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        until: Option<Instant>,
    ) -> (
        Option<crate::local_terminal_service::prompt_readiness::ResumeFacts>,
        Option<PendingCleanup>,
    ) {
        let mut facts = None;
        let pending = self.with_acting_viewer(target, stop, until, |viewer, template| {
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
        self.sample_current_directory(target, &AtomicBool::new(false), None)
    }

    /// The directory `target`'s shell reported, else its root process's.
    pub(in crate::local_terminal_service) fn sample_current_directory(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        until: Option<Instant>,
    ) -> (
        Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        Option<PendingCleanup>,
    ) {
        let mut directory = None;
        let pending = self.with_observation_viewer(target, stop, until, |viewer, template| {
            directory = screen::directory(viewer, template, stop);
        });
        (directory, pending)
    }

    /// Attaches a temporary viewer to `target`, has `observe` read through it, and ends it. A
    /// remote node's Worker is waited for until `until` in all, or like this computer's without it.
    pub(in crate::local_terminal_service) fn with_observation_viewer(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        until: Option<Instant>,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        if stop.load(Ordering::Acquire) {
            return None;
        }
        let mut issued = self.issued_observation_viewer(target, until)?;
        issued.viewer.until =
            until.filter(|_| self.viewer_worker_addresses_node(&issued.viewer.handle));
        self.with_issued_observation_viewer(target, stop, issued, observe)
    }

    /// [`Self::with_observation_viewer`] for a read that decides what is typed, which takes several
    /// steps and is one of several: a remote node's Worker takes them all in one request, as an
    /// observer sample's, whose steps `observe` asks for in their order.
    fn with_acting_viewer(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        until: Option<Instant>,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        let node = until.filter(|_| self.is_node_worker(target.target.worker.worker_id));
        let Some(until) = node else {
            return self.with_observation_viewer(target, stop, until, observe);
        };
        if stop.load(Ordering::Acquire) {
            return None;
        }
        let needs = ScreenNeeds {
            agent: true,
            ..ScreenNeeds::default()
        };
        let sample = self.ask_node_sample(target, needs, None)?;
        let answer = sample.wait(until);
        self.read_node_sample(sample, answer, stop, observe)
    }

    fn issued_observation_viewer(
        &self,
        target: &ProcessObservationTarget,
        until: Option<Instant>,
    ) -> Option<IssuedViewer<'_>> {
        self.issue_binding_viewer(
            &ObcsSessionId::parse(target.session_id.as_str()).ok()?,
            &ClientWorkerId::parse(target.binding.worker_id.as_str()).ok()?,
            &ClientTerminalId::parse(target.binding.terminal_id.as_str()).ok()?,
            until,
        )
        .ok()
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
        self.with_issued_observation_viewer(target, stop, issued, observe)
    }

    fn with_issued_observation_viewer(
        &self,
        target: &ProcessObservationTarget,
        stop: &AtomicBool,
        mut issued: IssuedViewer<'_>,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        if issued.viewer.target != target.target || stop.load(Ordering::Acquire) {
            // Nothing was submitted; this candidate never owned an attachment.
            issued.viewer.cleanup = None;
            return None;
        }
        let template = issued.viewer.cleanup.expect("issued viewer cleanup");
        let answer = issued.viewer.ask(WorkerRequest {
            request_id: issued.request_id,
            action: issued.action,
            ..template
        });
        self.observe_attached(issued.viewer, answer, stop, observe)
    }

    /// What follows the answer to a viewer's Attach: `observe` where it attached, then its end, and
    /// the cleanup while that is not proven.
    fn observe_attached(
        &self,
        mut viewer: super::ViewerAttachment<'_>,
        answer: Result<WorkerOperationResult, WorkerRequestError>,
        stop: &AtomicBool,
        observe: impl FnOnce(&mut super::ViewerAttachment<'_>, WorkerRequest),
    ) -> Option<PendingCleanup> {
        let template = viewer.cleanup.expect("issued viewer cleanup");
        let attached = match answer {
            Ok(WorkerOperationResult::Viewer(result))
                if result.outcome == WorkerOutcome::Attached =>
            {
                true
            }
            Ok(WorkerOperationResult::Viewer(result))
                if matches!(result.outcome, WorkerOutcome::Rejected(_)) =>
            {
                viewer.cleanup = None;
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
                viewer.cleanup = None;
                return None;
            }
            // Action/result admission belongs to the protocol; this step consumes only its requested viewer record or acknowledgment.
            _ => false,
        };
        if attached
            && !stop.load(Ordering::Acquire)
            && self.viewer_worker_is_current(&viewer.handle)
            && self.target_lifecycle(viewer.target) == Some(TargetLifecycle::Unfenced)
        {
            observe(&mut viewer, template);
        }
        let cleanup = viewer.cleanup.take().expect("transfer owned cleanup");
        if viewer.sample.as_ref().is_some_and(|sample| sample.detached) {
            return None;
        }
        let mut pending = PendingCleanup {
            handle: viewer.handle.clone(),
            target: viewer.target,
            template: cleanup,
            detach: None,
        };
        // The Attach attempt has settled before this cleanup; no Required receiver is abandoned.
        let until = (viewer.until).unwrap_or_else(|| Instant::now() + WORKER_RESPONSE_BUDGET);
        (!pending.settle(self, until)).then_some(pending)
    }
}
