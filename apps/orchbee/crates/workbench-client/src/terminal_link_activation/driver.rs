//! The UI-thread owner of link activation: one admitted click at a time, never queued behind
//! another, run by a lane that the Session's origin opens, and the notice its outcome leaves. The
//! native lane reads the clicked cell afresh and runs the one effect; a host without one answers
//! every click as unavailable.

use std::{
    io,
    ops::Range,
    rc::Rc,
    time::{Duration, Instant},
};

use crate::{local_client::LocalOperationClock, terminal_link_activation::PaintedLinkSource};

const JOB_BUDGET: Duration = Duration::from_secs(5);
const NOTICE_FOR: Duration = Duration::from_secs(3);

/// The immediate single-flight admission result returned to the pointer owner.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Admission {
    Accepted,
    Busy,
    Unavailable,
}

/// The localized terminal outcome that remains visible after one admitted click.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Notice {
    Opened,
    Handled,
    NoLink,
    Failed,
    Unknown,
    Unsupported,
}

/// One admitted click: the painted cell it hit and the deadline by which its lane ends it.
#[derive(Clone)]
pub(crate) struct Job {
    pub(crate) source: PaintedLinkSource,
    pub(crate) column: u16,
    pub(crate) row: u64,
    pub(crate) viewport: Range<u64>,
    pub(crate) deadline: Instant,
}

/// Opens the lanes that run one Session's link activations.
pub(crate) trait LinkLaneOrigin {
    /// Opens a lane whose deadlines `clock` measures.
    fn link_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn LinkLane>>;
}

/// Why a lane did not take a job.
pub(crate) enum Refusal {
    /// The last job is still queued.
    Busy,
    /// The lane ended; the next job opens another.
    Ended,
}

/// The lane that runs one link activation at a time and answers each with its notice.
pub(crate) trait LinkLane {
    /// Queues `job` without waiting.
    fn send(&self, job: Job) -> Result<(), Refusal>;
    /// The next outcome, once one is ready.
    fn take_outcome(&self) -> Option<Notice>;
    /// Whether the lane ended, with or without an outcome.
    fn finished(&self) -> bool;
    /// Asks the lane to end without waiting; an activation in flight is abandoned.
    fn interrupt(&mut self);
    /// Process exit: ends the lane and waits for it until `deadline`.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
    /// Ends the lane and returns once it has stopped.
    fn close(self: Box<Self>);
}

/// UI-thread owner for one bounded worker lane, its admission bit, and expiring notice.
pub(crate) struct Driver {
    clock: LocalOperationClock,
    origin: Option<Rc<dyn LinkLaneOrigin>>,
    lane: Option<Box<dyn LinkLane>>,
    inflight: bool,
    notice: Option<(Notice, Instant)>,
}

impl Driver {
    /// Create an inactive owner using the session's monotonic operation clock.
    pub(crate) fn new(clock: LocalOperationClock) -> Self {
        Self {
            clock,
            origin: None,
            lane: None,
            inflight: false,
            notice: None,
        }
    }

    /// Replace the reconnect origin after joining and clearing any older lane.
    pub(crate) fn set_origin(&mut self, origin: Rc<dyn LinkLaneOrigin>) {
        self.close();
        self.origin = Some(origin);
    }

    /// Stop admission, interrupt waits, join the owned lane, and clear transient state.
    pub(crate) fn close(&mut self) {
        if let Some(lane) = self.lane.take() {
            lane.close();
        }
        self.origin = None;
        self.inflight = false;
        self.notice = None;
    }

    /// Admit one exact painted cell without queueing behind an in-flight job.
    pub(crate) fn admit(
        &mut self,
        source: PaintedLinkSource,
        local_column: u16,
        local_row: u16,
    ) -> Admission {
        if self.inflight {
            return Admission::Busy;
        }
        let Some(origin) = self.origin.clone() else {
            return Admission::Unavailable;
        };
        let Some((column, row)) = source.rows.point(local_column, local_row) else {
            return Admission::Unavailable;
        };
        let Some(deadline) = self.clock.now().checked_add(JOB_BUDGET) else {
            return Admission::Unavailable;
        };
        let Some(viewport_end) = source
            .rows
            .start_row
            .checked_add(u64::from(source.rows.row_count))
        else {
            return Admission::Unavailable;
        };
        if self.lane.is_none() {
            let Ok(lane) = origin.link_lane(&self.clock) else {
                return Admission::Unavailable;
            };
            self.lane = Some(lane);
        }
        let job = Job {
            viewport: source.rows.start_row..viewport_end.min(source.rows.total_rows),
            source,
            column,
            row,
            deadline,
        };
        let Some(lane) = self.lane.as_ref() else {
            return Admission::Unavailable;
        };
        match lane.send(job) {
            Ok(()) => {
                self.inflight = true;
                self.notice = None;
                Admission::Accepted
            }
            Err(Refusal::Busy) => Admission::Busy,
            Err(Refusal::Ended) => {
                self.lane.take();
                Admission::Unavailable
            }
        }
    }

    /// Drain at most one outcome and expire its notice; returns whether the UI must redraw.
    pub(crate) fn tick(&mut self) -> bool {
        let now = self.clock.now();
        let mut changed = false;
        if let Some(result) = self.lane.as_ref().and_then(|lane| lane.take_outcome()) {
            self.inflight = false;
            self.notice = now.checked_add(NOTICE_FOR).map(|until| (result, until));
            changed = true;
        }
        if self.lane.as_ref().is_some_and(|lane| lane.finished()) {
            self.lane.take();
            if self.inflight {
                self.inflight = false;
                self.notice = now
                    .checked_add(NOTICE_FOR)
                    .map(|until| (Notice::Unknown, until));
                changed = true;
            }
        }
        if self.notice.is_some_and(|(_, until)| now >= until) {
            self.notice = None;
            changed = true;
        }
        changed
    }

    /// Return the unexpired outcome notice without changing lane state.
    pub(crate) fn notice(&self) -> Option<Notice> {
        self.notice
            .filter(|(_, until)| self.clock.now() < *until)
            .map(|(notice, _)| notice)
    }

    /// Retire an older completed-job notice before a newer synchronous
    /// admission failure is published by the UI owner.
    pub(crate) fn clear_notice(&mut self) {
        self.notice = None;
    }

    #[cfg(test)]
    pub(crate) fn set_notice_for_test(&mut self, notice: Notice) {
        self.notice = self
            .clock
            .now()
            .checked_add(NOTICE_FOR)
            .map(|until| (notice, until));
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

#[cfg(test)]
mod tests;
