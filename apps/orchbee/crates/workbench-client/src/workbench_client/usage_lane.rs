//! The native lane behind the usage pages: one thread that asks a machine over the Client carrier,
//! reads its answer and adds up reports, so that neither drawing nor input waits for any of it.

// module-layer: workflow

use crate::background_thread::BackgroundThread;
use crate::local_client::{LocalClient, LocalClientOrigin, LocalOperationClock};
use orchbee_local_ipc::{AsLocalIo, LocalStream};
use orchbee_tui::usage_page::Counter;
use orchbee_tui::workbench_client::usage_port::{Job, Reply, UsageLane};
use orchbee_workbench_protocol::{UsageRequest, UsageResult};
use std::{
    io,
    sync::{Arc, Condvar, Mutex},
    time::{Duration, Instant},
};

/// How long the lane waits for a connection.
const CONNECT: Duration = Duration::from_secs(2);

type Done = Arc<dyn Fn() + Send + Sync>;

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
    /// A lane to `origin` that calls `done` once a reply waits, or once it ends.
    pub(super) fn spawn(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
        done: Done,
    ) -> io::Result<Self> {
        let shared = Shared::default();
        let (read, wake) = LocalStream::pair()?;
        let handed = Arc::clone(&shared);
        let task = BackgroundThread::spawn("orchbee-usage", move || {
            let end = End(handed, done);
            let worker = Worker {
                origin,
                clock,
                wake: read,
                client: None,
                counter: Counter::default(),
            };
            worker.run(&end);
        })?;
        Ok(Self { shared, wake, task })
    }
}

impl UsageLane for Lane {
    fn idle(&self) -> bool {
        self.shared.0.lock().is_ok_and(|handoff| {
            !handoff.failed && !handoff.stopped && !handoff.busy && handoff.reply.is_none()
        })
    }

    fn submit(&self, job: Job) -> bool {
        let Ok(mut handoff) = self.shared.0.lock() else {
            return false;
        };
        if handoff.stopped || handoff.failed || handoff.busy || handoff.reply.is_some() {
            return false;
        }
        handoff.busy = true;
        handoff.job = Some(job);
        self.shared.1.notify_one();
        true
    }

    fn take(&self) -> Option<Reply> {
        self.shared.0.lock().ok()?.reply.take()
    }

    fn failed(&self) -> bool {
        self.shared.0.lock().map_or(true, |handoff| handoff.failed)
    }

    fn request_stop(&mut self) {
        if let Ok(mut handoff) = self.shared.0.lock() {
            handoff.stopped = true;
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
        // Only stop_before waits; an unfinished thread is detached here.
        self.request_stop();
    }
}

/// Tells that the thread ended, however it did.
struct End(Shared, Done);

impl Drop for End {
    fn drop(&mut self) {
        if let Ok(mut handoff) = self.0.0.lock() {
            handoff.failed = true;
        }
        (self.1)();
    }
}

struct Worker {
    origin: LocalClientOrigin,
    clock: LocalOperationClock,
    /// Ends every wait of the lane once its other side closes.
    wake: LocalStream,
    client: Option<LocalClient>,
    counter: Counter,
}

impl Worker {
    fn run(mut self, End(shared, done): &End) {
        let (lock, signal) = &**shared;
        loop {
            let Ok(mut handoff) = lock.lock() else {
                return;
            };
            let job = loop {
                if handoff.stopped {
                    return;
                }
                if let Some(job) = handoff.job.take() {
                    break job;
                }
                let Ok(next) = signal.wait(handoff) else {
                    return;
                };
                handoff = next;
            };
            drop(handoff);
            let reply = match job {
                Job::Ask { request, deadline } => Reply::Answered(self.ask(request, deadline)),
                Job::Count(question) => Reply::Counted(Box::new(self.counter.count(*question))),
            };
            let Ok(mut handoff) = lock.lock() else {
                return;
            };
            handoff.busy = false;
            handoff.reply = Some(reply);
            drop(handoff);
            done();
        }
    }

    /// Asks over the connection it has, or over a new one where that ended.
    fn ask(&mut self, request: UsageRequest, deadline: Instant) -> Option<UsageResult> {
        if self
            .client
            .as_ref()
            .is_none_or(|client| client.generation().is_none())
        {
            self.client = self
                .origin
                .lane_before_cancellable(
                    deadline.min(self.clock.now() + CONNECT),
                    self.clock.clone(),
                    Some(self.wake.as_local_io()),
                )
                .ok();
        }
        self.client
            .as_mut()?
            .usage(request, deadline, Some(self.wake.as_local_io()))
            .ok()
    }
}
