//! The native lane behind the copy query port: an owned connection, cancellation, worker, and
//! outcome lane.

// module-layer: workflow

use std::{
    sync::{
        Arc,
        atomic::{AtomicU8, Ordering},
        mpsc::{self, Receiver, SyncSender, TrySendError},
    },
    time::Instant,
};

use orchbee_local_ipc::{AsLocalIo, LocalStream};

use crate::background_thread::BackgroundThread;

use super::driver::{CopyQueryLane, Job, Refusal};
use super::{Action, Failure, Outcome, Value};
use crate::{
    local_client::{LocalClientOrigin, LocalOperationClock, cancellation::Cancellation},
    machine_observation,
    terminal_content::{Guard, ReadAttachment},
    terminal_copy::{self, CopyError},
};

pub(crate) struct Lane {
    sender: Option<SyncSender<Job>>,
    outcomes: Receiver<Outcome>,
    wake: LocalStream,
    stopping: Arc<AtomicU8>,
    task: BackgroundThread,
}

impl Lane {
    pub(crate) fn spawn(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
    ) -> std::io::Result<Self> {
        let (sender, commands) = mpsc::sync_channel::<Job>(1);
        let (output, outcomes) = mpsc::sync_channel(1);
        let (reader, wake) = LocalStream::pair()?;
        let stopping = Arc::new(AtomicU8::new(0));
        let stop = Arc::clone(&stopping);
        let task = BackgroundThread::spawn("orchbee-copy-query", move || {
            while let Ok(job) = commands.recv() {
                if stop.load(Ordering::Acquire) != 0 {
                    break;
                }
                let result = execute(&origin, &clock, &reader, &stop, &job);
                let outcome = Outcome {
                    identity: job.request.identity,
                    source: job.request.source,
                    result,
                };
                if output.send(outcome).is_err() {
                    break;
                }
            }
        })?;
        Ok(Self {
            sender: Some(sender),
            outcomes,
            wake,
            stopping,
            task,
        })
    }
}

impl CopyQueryLane for Lane {
    fn send(&self, job: Job) -> Result<(), Refusal> {
        let Some(sender) = self.sender.as_ref() else {
            return Err(Refusal::Ended);
        };
        match sender.try_send(job) {
            Ok(()) => Ok(()),
            Err(TrySendError::Full(_)) => Err(Refusal::Busy),
            Err(TrySendError::Disconnected(_)) => Err(Refusal::Ended),
        }
    }

    fn take_outcome(&self) -> Option<Outcome> {
        self.outcomes.try_recv().ok()
    }

    fn finished(&self) -> bool {
        self.task.is_finished()
    }

    fn interrupt(&mut self) {
        self.stopping.store(1, Ordering::Release);
        self.sender.take();
        let _ = self.wake.shutdown(std::net::Shutdown::Both);
    }

    /// Process exit: observes the thread's end against the shared deadline.
    fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.interrupt();
        self.task.join_before(deadline)
    }

    /// Joins the interrupted thread; only Client retirement waits here.
    fn close(mut self: Box<Self>) {
        self.interrupt();
        let _ = self.task.join();
    }
}
impl Drop for Lane {
    fn drop(&mut self) {
        // Only close and stop_before wait; an unfinished thread is detached here.
        self.interrupt();
    }
}

struct LaneGuard<'a> {
    clock: &'a LocalOperationClock,
    wake: &'a LocalStream,
    stopping: &'a AtomicU8,
}

impl Guard for LaneGuard<'_> {
    type Error = ();

    fn check(&mut self, deadline: Instant) -> Result<(), Self::Error> {
        if self.stopping.load(Ordering::Acquire) != 0 || self.clock.now() >= deadline {
            Err(())
        } else {
            Ok(())
        }
    }

    fn wake(&self) -> Option<orchbee_local_ipc::LocalIo<'_>> {
        Some(self.wake.as_local_io())
    }
}

fn execute(
    origin: &LocalClientOrigin,
    clock: &LocalOperationClock,
    wake: &LocalStream,
    stopping: &AtomicU8,
    job: &Job,
) -> Result<Value, Failure> {
    let mut guard = LaneGuard {
        clock,
        wake,
        stopping,
    };
    guard
        .check(job.deadline)
        .map_err(|()| Failure::TransportUnavailable)?;
    let mut client = origin
        .lane_before_cancellable(job.deadline, clock.clone(), Some(wake.as_local_io()))
        .map_err(|_| Failure::TransportUnavailable)?;
    let snapshot = machine_observation::snapshot(
        &mut client,
        job.deadline,
        Cancellation::new(Some(wake.as_local_io())),
    )
    .map_err(|()| Failure::TransportUnavailable)?;
    if job.request.source.snapshot_member(&snapshot).is_none() {
        return Err(Failure::SourceChanged);
    }
    let value = {
        let mut reader = ReadAttachment::open(
            &mut client,
            &snapshot,
            &job.request.source,
            job.deadline,
            &mut guard,
        )
        .map_err(Failure::from)?;
        let result = evaluate(&mut reader, &job.request.action);
        if !reader.detach() {
            return Err(Failure::DetachUnknown);
        }
        result?
    };
    let current = machine_observation::snapshot(
        &mut client,
        job.deadline,
        Cancellation::new(Some(wake.as_local_io())),
    )
    .map_err(|()| Failure::TransportUnavailable)?;
    if job.request.source.snapshot_member(&current).is_none() {
        return Err(Failure::SourceChanged);
    }
    guard
        .check(job.deadline)
        .map_err(|()| Failure::TransportUnavailable)?;
    Ok(value)
}

fn evaluate(
    reader: &mut ReadAttachment<'_, LaneGuard<'_>>,
    action: &Action,
) -> Result<Value, Failure> {
    if reader.total_rows() > u64::from(u32::MAX) + 1 {
        return Err(Failure::LimitExceeded);
    }
    match action {
        Action::Motion { cursor, motion } => {
            reader.validate_point(*cursor).map_err(Failure::from)?;
            let columns = reader.columns();
            let total = reader.total_rows();
            terminal_copy::read_motion_with(
                columns,
                total,
                *cursor,
                *motion,
                |range| reader.rows(range),
                || crate::terminal_content::Error::LimitExceeded,
                || crate::terminal_content::Error::ProtocolInvalid,
            )
            .map(Value::Motion)
            .map_err(Failure::from)
        }
        Action::Search {
            cursor,
            query,
            case,
            direction,
            previous,
        } => {
            reader.validate_point(*cursor).map_err(Failure::from)?;
            if let Some(previous) = previous {
                reader
                    .validate_point(previous.start)
                    .map_err(Failure::from)?;
                reader.validate_point(previous.end).map_err(Failure::from)?;
            }
            // Every retained row is searched page by page at the reader's one revision.
            let mut scan = terminal_copy::SearchScan::new(
                reader.columns(),
                query,
                *case,
                *direction,
                *cursor,
                *previous,
            )
            .map_err(copy_failure)?;
            if scan.reads_rows() {
                let total = reader.total_rows();
                reader.pages(0..total, |rows| scan.page(rows).map_err(copy_failure))?;
            }
            scan.finish().map(Value::Search).map_err(copy_failure)
        }
    }
}

const fn copy_failure(error: CopyError) -> Failure {
    match error {
        CopyError::LimitExceeded => Failure::LimitExceeded,
        CopyError::PatternTooComplex => Failure::PatternTooComplex,
    }
}

impl From<crate::terminal_content::Error<()>> for Failure {
    fn from(value: crate::terminal_content::Error<()>) -> Self {
        match value {
            crate::terminal_content::Error::Gate(())
            | crate::terminal_content::Error::TransportUnavailable => Self::TransportUnavailable,
            crate::terminal_content::Error::IdentityUnavailable => Self::IdentityUnavailable,
            crate::terminal_content::Error::ProtocolInvalid => Self::ProtocolInvalid,
            crate::terminal_content::Error::LimitExceeded => Self::LimitExceeded,
            crate::terminal_content::Error::SourceChanged => Self::SourceChanged,
        }
    }
}
