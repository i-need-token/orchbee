//! The native start workflow behind the start port: one Agent startup workflow on its own thread
//! over the Session's Client Connection, woken by its cancellation stream. It reports the
//! workflow's progress and its report as the board's start phases.

// module-layer: workflow

use std::time::Instant;

use orchbee_client_server_protocol::SendPromptState;
use orchbee_local_ipc::{AsLocalIo, LocalStream};

use crate::{
    agent_board::start::jobs::{RunRequest, StartRun},
    agent_start::{Failure, Progress, Report, Request, ReservationState, StartFailure, Verdict},
    background_thread::BackgroundThread,
    local_client::{LocalClientOrigin, LocalOperationClock},
    localization::AgentStartRefusal,
    workbench_state::AgentStartPhase as Phase,
};

#[cfg(test)]
mod tests;

pub(super) struct Run {
    wake: LocalStream,
    task: BackgroundThread,
    cancelled: bool,
}

impl Run {
    pub(super) fn spawn(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
        run: RunRequest,
    ) -> std::io::Result<Self> {
        let RunRequest {
            panel,
            provider,
            deadline,
            progress,
            reports,
        } = run;
        let (reader, wake) = LocalStream::pair()?;
        let task = BackgroundThread::spawn("orchbee-agent-start", move || {
            let report = crate::agent_start::run_on_origin(
                Request::new(None, provider, Vec::new()),
                Instant::now(),
                deadline,
                Some(reader.as_local_io()),
                &origin,
                clock,
                panel,
                &|value| {
                    if let Ok(mut progress) = progress.lock() {
                        *progress = Some(match value {
                            Progress::Observing => Phase::Starting,
                            Progress::WaitingInput => Phase::WaitingInput,
                        });
                    }
                },
            );
            let _ = reports.send(report_phase(&report));
        })?;
        Ok(Self {
            wake,
            task,
            cancelled: false,
        })
    }
}

impl StartRun for Run {
    fn cancel(&mut self) {
        if self.cancelled {
            return;
        }
        self.cancelled = true;
        let _ = self.wake.shutdown(std::net::Shutdown::Both);
    }

    fn join(&mut self) {
        let _ = self.task.join();
    }

    fn join_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.task.join_before(deadline)
    }
}

impl Drop for Run {
    fn drop(&mut self) {
        self.cancel();
    }
}

fn report_phase(report: &Report) -> Phase {
    let product = || {
        crate::agent_provider::choice(report.provider.as_str())
            .map_or("Agent", |choice| choice.product)
    };
    match &report.verdict {
        Verdict::Started { .. } | Verdict::Observed { .. } | Verdict::Sent { .. } => Phase::Started,
        // Observation showed the Panel back at its shell prompt: no Agent holds it.
        Verdict::Failed {
            failure: Failure::Start(StartFailure::AgentExited),
            ..
        } => Phase::Exited(product()),
        Verdict::Failed {
            failure: Failure::Start(StartFailure::CommandNotFound),
            ..
        } => Phase::NotFound(product()),
        Verdict::Failed {
            failure: Failure::Start(StartFailure::LaunchFailed),
            ..
        } => Phase::Failed,
        Verdict::Failed { failure, .. }
            if failure.unknown()
                || matches!(
                    report.reservation_state,
                    ReservationState::Pending | ReservationState::Unknown
                )
                || report.delivery.possibly_applied() =>
        {
            Phase::Unknown
        }
        Verdict::Failed { failure, .. } if failure.cancelled() => Phase::Cancelled,
        Verdict::Failed { failure, .. } => refusal(failure).map_or(Phase::Failed, Phase::Refused),
    }
}

/// The prompt refusals that typed nothing. The Host's `busy` and `not-shell` read like the
/// workflow's own idle-shell refusal: the shell is not at an empty prompt.
fn refusal(failure: &Failure) -> Option<AgentStartRefusal> {
    let Failure::Start(failure) = failure else {
        return None;
    };
    Some(match failure {
        StartFailure::PromptUnconfirmed(SendPromptState::Unmarked) => AgentStartRefusal::Unmarked,
        StartFailure::TerminalNotIdle | StartFailure::PromptUnconfirmed(_) => {
            AgentStartRefusal::NotAtPrompt
        }
        StartFailure::SessionTooOld => AgentStartRefusal::SessionTooOld,
        StartFailure::TerminalTooOld => AgentStartRefusal::TerminalTooOld,
        _ => return None,
    })
}
