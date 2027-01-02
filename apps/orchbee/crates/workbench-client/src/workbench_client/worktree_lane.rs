//! The native lane behind the Worktree port: bounded Worktree commands share the Client carrier and
//! retain joined domain cancellation.

// module-layer: workflow

use crate::local_client::{LocalClient, LocalClientOrigin, LocalOperationClock};
use crate::workbench_state::worktree_launch::WorktreeNotice;
use orchbee_local_ipc::{AsLocalIo, LocalStream};
use orchbee_tui::workbench_client::worktree_port::{Action, Exchange, Job, Reply, WorktreeLane};
use orchbee_workbench_protocol::{
    ProtocolVersion, Snapshot, SnapshotReadIntent, WorkbenchRequestId, WorkbenchSnapshotOutcome,
    WorkbenchWorktreeAction, WorkbenchWorktreeOutcome, WorkbenchWorktreeRequest,
    WorktreeOperationStatus,
};
use std::{
    io,
    sync::{Arc, Condvar, Mutex},
    time::{Duration, Instant},
};
mod listing;
use crate::background_thread::BackgroundThread;
#[derive(Default)]
struct Handoff {
    job: Option<Job>,
    busy: bool,
    reply: Option<Reply>,
    stopped: bool,
    failed: bool,
}
type Shared = Arc<(Mutex<Handoff>, Condvar)>;
pub(super) struct Lane {
    shared: Shared,
    wake: LocalStream,
    task: BackgroundThread,
}
impl Lane {
    pub(crate) fn spawn(origin: LocalClientOrigin, clock: LocalOperationClock) -> io::Result<Self> {
        let shared = Arc::new((Mutex::new(Handoff::default()), Condvar::new()));
        let (read, wake) = LocalStream::pair()?;
        let worker = Arc::clone(&shared);
        let task = BackgroundThread::spawn("orchbee-worktree", move || {
            let _end = End(Arc::clone(&worker));
            run(&worker, origin, clock, &read);
        })?;
        Ok(Self { shared, wake, task })
    }
}
impl WorktreeLane for Lane {
    fn idle(&self) -> bool {
        self.shared
            .0
            .lock()
            .is_ok_and(|h| !h.failed && !h.stopped && !h.busy && h.reply.is_none())
    }
    fn submit(&self, job: Job) -> bool {
        let Ok(mut h) = self.shared.0.lock() else {
            return false;
        };
        if h.stopped || h.failed || h.busy || h.reply.is_some() {
            return false;
        }
        h.busy = true;
        h.job = Some(job);
        self.shared.1.notify_one();
        true
    }
    fn take(&self) -> Option<Reply> {
        self.shared.0.lock().ok()?.reply.take()
    }
    fn failed(&self) -> bool {
        self.shared.0.lock().map_or(true, |h| h.failed)
    }
    fn close(&mut self) -> bool {
        self.request_stop();
        self.task.join().is_none_or(|joined| joined.is_ok())
    }
    fn request_stop(&mut self) {
        if let Ok(mut h) = self.shared.0.lock() {
            h.stopped = true;
        }
        self.shared.1.notify_all();
        let _wake_closed = self.wake.shutdown(std::net::Shutdown::Both);
    }
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.request_stop();
        self.task.join_before(deadline)
    }
}
impl Drop for Lane {
    fn drop(&mut self) {
        // Only close and stop_before wait; an unfinished thread is detached here.
        self.request_stop();
    }
}
struct End(Shared);
impl Drop for End {
    fn drop(&mut self) {
        if let Ok(mut h) = self.0.0.lock() {
            h.failed = true;
        }
        self.0.1.notify_all();
    }
}
fn run(shared: &Shared, origin: LocalClientOrigin, clock: LocalOperationClock, wake: &LocalStream) {
    let mut client = None;
    loop {
        let (lock, signal) = &**shared;
        let Ok(mut h) = lock.lock() else {
            return;
        };
        while !h.stopped && h.job.is_none() {
            let Ok(next) = signal.wait(h) else {
                return;
            };
            h = next;
        }
        if h.stopped {
            return;
        }
        let Some(job) = h.job.take() else {
            return;
        };
        drop(h);
        if client
            .as_ref()
            .is_none_or(|c: &LocalClient| c.generation().is_none())
        {
            client = origin
                .lane_before_cancellable(
                    job.deadline.min(clock.now() + Duration::from_secs(2)),
                    clock.clone(),
                    Some(wake.as_local_io()),
                )
                .ok();
        }
        let reply = execute(&mut client, job, &clock, wake);
        let Ok(mut h) = lock.lock() else {
            return;
        };
        h.busy = false;
        if h.stopped {
            return;
        }
        if h.reply.is_some() {
            return;
        }
        h.reply = Some(reply);
        signal.notify_all();
    }
}
fn snapshot(
    client: &mut LocalClient,
    id: WorkbenchRequestId,
    deadline: Instant,
    clock: &LocalOperationClock,
    wake: &LocalStream,
) -> Option<Snapshot> {
    let result = client
        .submit_workbench_snapshot_read_before_cancellable(
            SnapshotReadIntent {
                protocol_version: ProtocolVersion,
                request_id: id,
            },
            deadline.min(clock.now() + Duration::from_secs(2)),
            Some(wake.as_local_io()),
        )
        .ok()?;
    match result.outcome {
        WorkbenchSnapshotOutcome::Available { snapshot } => Some(snapshot),
        WorkbenchSnapshotOutcome::Denied { .. } | WorkbenchSnapshotOutcome::Unavailable { .. } => {
            None
        }
    }
}
fn execute(
    client: &mut Option<LocalClient>,
    job: Job,
    clock: &LocalOperationClock,
    wake: &LocalStream,
) -> Reply {
    let (plan, exchange, expected_attempt) = match job.action {
        Action::Listing { addressed, source } => {
            let [first, second, third, fourth, ..] = job.requests;
            return Reply::Listing(
                listing::list(
                    client,
                    listing::Listing {
                        addressed: *addressed,
                        source,
                        requests: [first, second, third, fourth],
                    },
                    job.deadline,
                    clock,
                    wake,
                )
                .map(Box::new),
            );
        }
        Action::Start(plan) => (plan, Exchange::Start, None),
        Action::Read(plan) => (plan, Exchange::Read, None),
        Action::Resume {
            plan,
            expected_attempt,
        } => (plan, Exchange::Resume, Some(expected_attempt)),
    };
    let start = exchange == Exchange::Start;
    let resume = exchange == Exchange::Resume;
    let operation = plan.operation_id.clone();
    let [before, submitted, after, ..] = job.requests;
    let Some(client) = client.as_mut() else {
        return Reply::Operation {
            operation,
            exchange,
            result: Err(!start && !resume),
            snapshot: None,
        };
    };
    let session = plan.origin.cache.session_id();
    let result = (|| {
        // What was confirmed may have changed since the surface showed it.
        if start
            && snapshot(client, before, job.deadline, clock, wake)
                .is_none_or(|fresh| fresh.session_id != *session || !plan.still_stands(&fresh))
        {
            return Err(false);
        }
        let action = if let Some(expected_attempt) = expected_attempt {
            WorkbenchWorktreeAction::Resume {
                operation_id: operation.clone(),
                expected_attempt,
            }
        } else if start {
            WorkbenchWorktreeAction::Start {
                operation_id: operation.clone(),
                // The source names a Workspace, whose Project the new one joins.
                project_id: None,
                intent: plan.intent.clone(),
            }
        } else {
            WorkbenchWorktreeAction::Read {
                operation_id: operation.clone(),
            }
        };
        client
            .submit_worktree_operation(
                WorkbenchWorktreeRequest {
                    protocol_version: ProtocolVersion,
                    request_id: submitted,
                    session_id: session.clone(),
                    action,
                },
                job.deadline.min(clock.now() + Duration::from_secs(2)),
                Some(wake.as_local_io()),
            )
            .map(|result| result.outcome)
            .map_err(|failed| {
                if start || resume {
                    failed.submitted
                } else {
                    true
                }
            })
    })();
    let opened = matches!(
        &result,
        Ok(WorkbenchWorktreeOutcome::Available { status, .. })
            if matches!(status.as_ref(), WorktreeOperationStatus::Opened { .. })
    );
    let snapshot = opened
        .then(|| snapshot(client, after, job.deadline, clock, wake))
        .flatten()
        .map(Box::new);
    Reply::Operation {
        operation,
        exchange,
        result,
        snapshot,
    }
}
#[cfg(test)]
mod tests;
