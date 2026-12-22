//! The wait before the Worker tries something again that failed. It doubles with every failure in a
//! row up to a bound, so a cause that ends by itself is found soon, while one that lasts costs
//! little; nothing the Worker cares for is given up for good.

use std::time::{Duration, Instant};

/// The first wait and the longest.
pub(super) type Waits = (Duration, Duration);

/// How long to wait after `failures` in a row.
pub(super) fn wait_after(failures: u32, (first, longest): Waits) -> Duration {
    let doublings = failures.saturating_sub(1);
    first
        .saturating_mul(1_u32.checked_shl(doublings).unwrap_or(u32::MAX))
        .min(longest)
}

/// Failures in a row, and when the next try is due.
#[derive(Clone, Copy, Debug)]
pub(super) struct Backoff {
    failures: u32,
    due: Instant,
}

impl Backoff {
    /// No failure yet, and the first try due at `now`.
    pub(super) const fn new(now: Instant) -> Self {
        Self {
            failures: 0,
            due: now,
        }
    }

    /// One failure, and the next try due at `now`.
    pub(super) const fn after_failure(now: Instant) -> Self {
        Self {
            failures: 1,
            due: now,
        }
    }

    pub(super) fn is_due(&self, now: Instant) -> bool {
        now >= self.due
    }

    pub(super) const fn failures(&self) -> u32 {
        self.failures
    }

    /// Notes a failure at `now`.
    pub(super) fn failed(&mut self, now: Instant, waits: Waits) {
        self.failures += 1;
        self.due = now + wait_after(self.failures, waits);
    }
}
