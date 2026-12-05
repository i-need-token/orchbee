//! The host's clocks, as the interface reads them. A host passes its clocks in, so the interface
//! never reads a clock of its own.

// module-layer: workflow

use std::{rc::Rc, time::Instant};

/// The host's monotonic clock, for deadlines and elapsed time, and its wall clock, for the times
/// that the Server's facts carry. Every clone reads the same clocks.
#[derive(Clone)]
pub struct Clock {
    now: Rc<dyn Fn() -> Instant>,
    unix_millis: Rc<dyn Fn() -> Option<u64>>,
}

impl Clock {
    /// The clocks that `now` and `unix_millis` read.
    pub fn new(
        now: impl Fn() -> Instant + 'static,
        unix_millis: impl Fn() -> Option<u64> + 'static,
    ) -> Self {
        Self {
            now: Rc::new(now),
            unix_millis: Rc::new(unix_millis),
        }
    }

    /// The monotonic clock's current instant.
    #[must_use]
    pub fn now(&self) -> Instant {
        (self.now)()
    }

    /// The wall clock's current time in Unix milliseconds; `None` when the host cannot tell it.
    #[must_use]
    pub fn unix_millis(&self) -> Option<u64> {
        (self.unix_millis)()
    }
}
