//! The host's clocks, as the interface reads them. A host passes its clocks in, so the interface
//! never reads a clock of its own; its instants are the exchanges' shared instant, which a browser
//! host places on its own clock.

// module-layer: workflow

pub use orchbee_client_exchange::time::Instant;
use std::rc::Rc;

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

/// A monotonic clock that a test advances by hand: it reads the instant it was made at plus the
/// milliseconds its shared counter holds. Every clone reads the same counter.
#[cfg(any(test, feature = "test-support"))]
#[derive(Clone)]
pub struct TestClock {
    origin: Instant,
    elapsed_millis: std::sync::Arc<std::sync::atomic::AtomicU64>,
}

#[cfg(any(test, feature = "test-support"))]
impl TestClock {
    /// A clock that starts now and runs `elapsed_millis` milliseconds ahead of that.
    #[must_use]
    pub fn new(elapsed_millis: std::sync::Arc<std::sync::atomic::AtomicU64>) -> Self {
        Self {
            origin: Instant::now(),
            elapsed_millis,
        }
    }

    /// The clock's current instant.
    ///
    /// # Panics
    ///
    /// When the counter runs the clock past the monotonic clock's range.
    #[must_use]
    pub fn now(&self) -> Instant {
        self.origin
            .checked_add(std::time::Duration::from_millis(
                self.elapsed_millis
                    .load(std::sync::atomic::Ordering::SeqCst),
            ))
            .expect("a test clock stays inside the monotonic clock's range")
    }

    /// Moves this clock and every clone of it forward by the whole milliseconds of `time`.
    ///
    /// # Panics
    ///
    /// When `time` has more milliseconds than the counter can hold.
    pub fn advance(&self, time: std::time::Duration) {
        self.elapsed_millis.fetch_add(
            u64::try_from(time.as_millis()).expect("a test advances its clock by a short time"),
            std::sync::atomic::Ordering::SeqCst,
        );
    }

    /// The interface's clocks over this monotonic clock and this computer's wall clock.
    #[must_use]
    pub fn clock(&self) -> Clock {
        let clock = self.clone();
        Clock::new(
            move || clock.now(),
            || {
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .ok()
                    .and_then(|elapsed| u64::try_from(elapsed.as_millis()).ok())
            },
        )
    }
}
