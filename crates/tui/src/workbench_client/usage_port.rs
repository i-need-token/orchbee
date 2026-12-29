//! The port through which the usage pages ask the Session's machines and have the answers added up,
//! both away from drawing and input: a report holds up to 60,000 rows.

// module-layer: workflow

use crate::usage_page::{Counted, Question};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{UsageRequest, UsageResult};
use std::io;

pub enum Job {
    /// Asks a machine. Only a Session that lists `workbench-usage` is asked.
    Ask {
        request: UsageRequest,
        deadline: Instant,
    },
    /// Adds up the reports of the question. A lane keeps what it made of them, so a second question
    /// about the same reports takes less.
    Count(Box<Question>),
}

pub enum Reply {
    /// None when no answer came.
    Answered(Option<UsageResult>),
    Counted(Box<Counted>),
}

/// A lane that carries one job at a time; the UI polls it and never waits on it.
pub trait UsageLane {
    /// No job is in flight and no reply waits.
    fn idle(&self) -> bool;
    /// Hands `job` to the lane; refused while another job or its reply is pending, or once the lane
    /// stopped or failed.
    fn submit(&self, job: Job) -> bool;
    /// The reply to the last job, once.
    fn take(&self) -> Option<Reply>;
    /// The lane can carry no further job.
    fn failed(&self) -> bool;
    /// Stops admission and wakes the lane without waiting.
    fn request_stop(&mut self);
    /// Process exit: observes the lane's end against the shared deadline.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
}
