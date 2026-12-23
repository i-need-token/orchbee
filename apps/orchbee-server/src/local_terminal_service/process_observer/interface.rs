//! Agent screens read on demand, through the sampler thread, for acting on an Agent's interface.
use super::{LocalTerminalService, ProcessObservationTarget, Wake, on_demand};
use crate::agent_interface::Capture;
use crate::session_coordinator::HostAgentRun;
use std::time::{Duration, Instant};
/// How long one read may wait for the sampler, behind another terminal's read included.
const READ_WINDOW: Duration = Duration::from_secs(2);
const BUSY_WAIT: Duration = Duration::from_millis(20);

pub(super) type Requests = on_demand::Requests<ProcessObservationTarget, (Capture, HostAgentRun)>;

impl LocalTerminalService {
    /// A fresh read of `target`'s screen and the Agent run it shows; none when the read failed.
    pub(in crate::local_terminal_service) fn request_interface_screen(
        &self,
        target: &ProcessObservationTarget,
    ) -> Option<(Capture, HostAgentRun)> {
        let deadline = Instant::now() + READ_WINDOW;
        loop {
            let window = deadline.saturating_duration_since(Instant::now());
            match self.request_on_demand(|wake| &wake.interfaces, target.clone(), window) {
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
        wake.read_at(&job.parameters, || {
            service.sample_interface_screen(&job.parameters, &job.cancelled, Some(job.deadline))
        })
    });
}
