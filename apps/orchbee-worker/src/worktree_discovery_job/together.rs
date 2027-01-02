//! Runs several reads of one job at the same time, and joins the reports of those that ended it.

use super::{JobOutcome, OwnerReport, owner_report};
use std::{
    panic::resume_unwind,
    sync::atomic::{AtomicUsize, Ordering},
    thread,
};

/// The most reads of one job that run at the same time.
const AT_ONCE: usize = 6;

/// Runs `read` on each of `items`, a few at a time, and answers in their order.
pub(super) fn each<T: Sync, R: Send>(items: &[T], read: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let next = AtomicUsize::new(0);
    let work = || {
        let mut done = Vec::new();
        loop {
            let index = next.fetch_add(1, Ordering::Relaxed);
            let Some(item) = items.get(index) else {
                return done;
            };
            done.push((index, read(item)));
        }
    };
    let mut done = thread::scope(|scope| {
        let others: Vec<_> = (1..items.len().min(AT_ONCE))
            .map(|_| scope.spawn(work))
            .collect();
        let mut done = work();
        for other in others {
            done.extend(other.join().unwrap_or_else(|panic| resume_unwind(panic)));
        }
        done
    });
    done.sort_unstable_by_key(|(index, _)| *index);
    done.into_iter().map(|(_, result)| result).collect()
}

/// Ends a job with what ended some of its reads: each start of Git whose end is unproven is kept,
/// and unless the job was cancelled it says what ended the first of them.
pub(super) fn ended(reports: Vec<OwnerReport>) -> OwnerReport {
    let lost = reports
        .iter()
        .any(|report| !report.child_reaped && report.unsettled.is_empty());
    let cancelled = reports
        .iter()
        .any(|report| report.outcome == JobOutcome::Cancelled);
    let mut joined = owner_report(JobOutcome::Cancelled);
    for (index, mut report) in reports.into_iter().enumerate() {
        joined.child_reaped &= report.child_reaped;
        joined.pipes_closed &= report.pipes_closed;
        joined.unsettled.append(&mut report.unsettled);
        if index == 0 && !cancelled {
            joined.outcome = report.outcome;
        }
    }
    if lost {
        // One of them can never be proven ended, so nor can the job.
        joined.unsettled.clear();
    }
    joined
}
