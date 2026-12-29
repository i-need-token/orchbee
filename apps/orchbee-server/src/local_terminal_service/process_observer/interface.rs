//! Agent screens read on demand for acting on an Agent's interface: through the sampler thread, and
//! those of a remote node's terminals beside it.
use super::{LocalTerminalService, ProcessObservationTarget, Wake, on_demand};
use crate::local_terminal_service::viewer_connection::process_sampling::screen::InterfaceRead;
use crate::session_coordinator::HostAgentRun;
use std::time::{Duration, Instant};
/// How long one read may wait for the sampler, behind another terminal's read included.
const READ_WINDOW: Duration = Duration::from_secs(2);
const BUSY_WAIT: Duration = Duration::from_millis(20);

pub(super) type Requests =
    on_demand::Requests<(ProcessObservationTarget, Option<HostAgentRun>), InterfaceRead>;

impl LocalTerminalService {
    /// A fresh read of `target`'s screen and the Agent run it shows, or that the Agent is gone where
    /// `run`, whose screen it showed before, ended; none when the read failed.
    pub(in crate::local_terminal_service) fn request_interface_screen(
        &self,
        target: &ProcessObservationTarget,
        run: Option<HostAgentRun>,
    ) -> Option<InterfaceRead> {
        let deadline = Instant::now() + READ_WINDOW;
        if self.is_node_worker(target.target.worker.worker_id) {
            return self.request_of_node(target, deadline, |stop| {
                self.sample_interface_screen(target, run, stop, Some(deadline))
            });
        }
        loop {
            let window = deadline.saturating_duration_since(Instant::now());
            match self.request_on_demand(|wake| &wake.interfaces, (target.clone(), run), window) {
                Ok(screen) => return Some(screen),
                // Another terminal's read waits for the sampler: this one queues after it.
                Err(on_demand::Refusal::Busy) if Instant::now() + BUSY_WAIT < deadline => {
                    std::thread::sleep(BUSY_WAIT);
                }
                Err(on_demand::Refusal::Busy | on_demand::Refusal::Unavailable) => return None,
            }
        }
    }
}
pub(super) fn serve(service: &LocalTerminalService, wake: &Wake) {
    on_demand::serve(service, wake, &wake.interfaces, |job| {
        let (target, run) = &job.parameters;
        wake.read_at(target, || {
            service.sample_interface_screen(target, *run, &job.cancelled, Some(job.deadline))
        })
    });
}
