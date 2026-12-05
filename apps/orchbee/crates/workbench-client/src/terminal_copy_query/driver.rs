//! The UI-thread owner of copy queries: one bounded query at a time, never queued behind another,
//! answered by a lane that the Session's origin opens. The native lane reads over its own Client
//! Connection; a host without one answers every query as unavailable.

// module-layer: workflow

use std::{
    io,
    rc::Rc,
    time::{Duration, Instant},
};

use super::{Action, Admission, Failure, Outcome, QueryIdentity, Request};
use crate::{local_client::LocalOperationClock, terminal_content::ContentSource};

/// Each job, including its source checks and detach, ends by this budget.
pub(crate) const JOB_BUDGET: Duration = Duration::from_secs(5);
const MAXIMUM_QUERY_BYTES: usize = 4096;

/// One admitted query and the deadline by which its lane ends it.
pub(crate) struct Job {
    pub(crate) request: Request,
    pub(crate) deadline: Instant,
}

#[derive(Clone)]
struct Pending {
    identity: QueryIdentity,
    source: ContentSource,
}

/// Opens the lanes that run one Session's copy queries.
pub(crate) trait CopyQueryLaneOrigin {
    /// Opens a lane whose deadlines `clock` measures.
    fn copy_query_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn CopyQueryLane>>;
}

/// Why a lane did not take a job.
pub(crate) enum Refusal {
    /// The last job is still queued.
    Busy,
    /// The lane ended; the next job opens another.
    Ended,
}

/// The lane that runs one copy query at a time and answers each with its outcome.
pub(crate) trait CopyQueryLane {
    /// Queues `job` without waiting.
    fn send(&self, job: Job) -> Result<(), Refusal>;
    /// The next outcome, once one is ready.
    fn take_outcome(&self) -> Option<Outcome>;
    /// Whether the lane ended, with or without an outcome.
    fn finished(&self) -> bool;
    /// Asks the lane to end without waiting; a query in flight is abandoned.
    fn interrupt(&mut self);
    /// Process exit: ends the lane and waits for it until `deadline`.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
    /// Ends the lane and returns once it has stopped.
    fn close(self: Box<Self>);
}

/// UI-thread owner for one independent, bounded, non-queueing read lane.
pub(crate) struct Driver {
    clock: LocalOperationClock,
    origin: Option<Rc<dyn CopyQueryLaneOrigin>>,
    lane: Option<Box<dyn CopyQueryLane>>,
    inflight: Option<Pending>,
}

impl Driver {
    pub(crate) fn new(clock: LocalOperationClock) -> Self {
        Self {
            clock,
            origin: None,
            lane: None,
            inflight: None,
        }
    }

    /// Replace the admitted Client-session reconnect origin after joining any older lane.
    pub(crate) fn set_origin(&mut self, origin: Rc<dyn CopyQueryLaneOrigin>) {
        self.close();
        self.origin = Some(origin);
    }

    /// Cancel one obsolete episode while retaining the reconnect origin for a later episode.
    pub(crate) fn cancel(&mut self) {
        self.lane.take();
        self.inflight = None;
    }

    /// Retire the Client-session lane and its reconnect origin.
    pub(crate) fn close(&mut self) {
        if let Some(lane) = self.lane.take() {
            lane.close();
        }
        self.cancel();
        self.origin = None;
    }

    /// Admit one exact query without queueing behind an in-flight job.
    pub(crate) fn admit(&mut self, request: Request) -> Admission {
        if self.inflight.is_some() {
            return Admission::Busy;
        }
        if matches!(&request.action, Action::Search { query, .. } if query.len() > MAXIMUM_QUERY_BYTES)
        {
            return Admission::LimitExceeded;
        }
        let Some(origin) = self.origin.clone() else {
            return Admission::Unavailable;
        };
        let Some(deadline) = self.clock.now().checked_add(JOB_BUDGET) else {
            return Admission::Unavailable;
        };
        if self.lane.is_none() {
            let Ok(lane) = origin.copy_query_lane(&self.clock) else {
                return Admission::Unavailable;
            };
            self.lane = Some(lane);
        }
        let pending = Pending {
            identity: request.identity,
            source: request.source.clone(),
        };
        let Some(lane) = self.lane.as_ref() else {
            return Admission::Unavailable;
        };
        match lane.send(Job { request, deadline }) {
            Ok(()) => {
                self.inflight = Some(pending);
                Admission::Accepted
            }
            Err(Refusal::Busy) => Admission::Busy,
            Err(Refusal::Ended) => {
                self.lane.take();
                Admission::Unavailable
            }
        }
    }

    /// Drain at most one exact outcome. Worker loss becomes a keyed unexpected failure.
    pub(crate) fn take_outcome(&mut self) -> Option<Outcome> {
        if let Some(outcome) = self.lane.as_ref().and_then(|lane| lane.take_outcome()) {
            let Some(pending) = self.inflight.take() else {
                self.lane.take();
                return Some(Outcome {
                    identity: outcome.identity,
                    source: outcome.source,
                    result: Err(Failure::Unexpected),
                });
            };
            if outcome.identity == pending.identity && outcome.source == pending.source {
                return Some(outcome);
            }
            self.lane.take();
            return Some(unexpected(pending));
        }
        if self.lane.as_ref().is_some_and(|lane| lane.finished()) {
            self.lane.take();
            return self.inflight.take().map(unexpected);
        }
        None
    }
}

impl Driver {
    /// Process exit: asks the lane thread to stop without waiting.
    pub(crate) fn request_stop(&mut self) {
        if let Some(lane) = &mut self.lane {
            lane.interrupt();
        }
    }

    /// Process exit: observes the lane thread's end against the shared deadline.
    pub(crate) fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.lane
            .as_mut()
            .map_or(Ok(()), |lane| lane.stop_before(deadline))
    }
}
impl Drop for Driver {
    fn drop(&mut self) {
        self.request_stop();
    }
}

fn unexpected(pending: Pending) -> Outcome {
    Outcome {
        identity: pending.identity,
        source: pending.source,
        result: Err(Failure::Unexpected),
    }
}

#[cfg(test)]
mod tests;
