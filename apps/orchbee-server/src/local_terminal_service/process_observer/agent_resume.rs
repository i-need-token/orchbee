//! A terminal's prompt evidence read on demand for a restored shell's resume or a new shell's Agent
//! start: through the sampler thread, which keeps every temporary viewer of this computer's
//! serialized with the periodic samples and the retained cleanups, and that of a remote node's
//! terminal beside it.
use super::{LocalTerminalService, ProcessObservationTarget, Wake, on_demand};
use crate::local_terminal_service::prompt_readiness::ResumeFacts;
use std::time::{Duration, Instant};
/// One read attaches, reads a frame and a sample, and detaches; a read still waiting after this
/// gets nothing.
const READ_WINDOW: Duration = Duration::from_secs(2);

pub(super) type Requests = on_demand::Requests<ProcessObservationTarget, ResumeFacts>;

impl LocalTerminalService {
    /// What `target` shows now. Nothing when the read is refused, late or its viewer's cleanup is
    /// uncertain.
    pub(in crate::local_terminal_service) fn request_resume_facts(
        &self,
        target: ProcessObservationTarget,
    ) -> Option<ResumeFacts> {
        if self.is_node_worker(target.target.worker.worker_id) {
            let until = Instant::now() + READ_WINDOW;
            return self.request_of_node(&target, until, |stop| {
                self.sample_resume_facts(&target, stop, Some(until))
            });
        }
        self.request_on_demand(|wake| &wake.resumes, target, READ_WINDOW)
            .ok()
    }
}
pub(super) fn serve(service: &LocalTerminalService, wake: &Wake) {
    on_demand::serve(service, wake, &wake.resumes, |job| {
        wake.read_at(&job.parameters, || {
            service.sample_resume_facts(&job.parameters, &job.cancelled, Some(job.deadline))
        })
    });
}
