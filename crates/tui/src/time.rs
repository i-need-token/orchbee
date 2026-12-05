//! The host's monotonic clock, as the interface reads it. A host passes its clock in, so the
//! interface never reads a clock of its own.

// module-layer: workflow

use std::{rc::Rc, time::Instant};

/// The host's monotonic clock; every clone reads the same clock.
#[derive(Clone)]
pub struct Clock(Rc<dyn Fn() -> Instant>);

impl Clock {
    /// The clock that `now` reads.
    pub fn new(now: impl Fn() -> Instant + 'static) -> Self {
        Self(Rc::new(now))
    }

    /// The clock's current instant.
    #[must_use]
    pub fn now(&self) -> Instant {
        (self.0)()
    }
}
