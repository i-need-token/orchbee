//! The page's clocks as the interface reads them. The page passes its monotonic clock's reading
//! into every call that reads the time, so a page that keeps its own time, paused or skipped, sets
//! the interface's; the wall clock runs beside it from the reading the page gave at the start.

use orchbee_tui::time::{Clock, Instant};
use std::{cell::Cell, rc::Rc, time::Duration};
use wasm_bindgen::JsError;

/// The page's monotonic clock as of its latest reading, which never goes back, and its wall clock.
pub(crate) struct PageClock {
    /// The latest reading, as time since the page's clock started.
    now: Cell<Duration>,
    /// The reading the interface started at.
    start: Duration,
    /// The wall clock at `start`, as time since the Unix epoch, when the page tells it.
    unix_start: Option<Duration>,
}

impl PageClock {
    /// The clocks of a page whose monotonic clock reads `now` milliseconds while its wall clock
    /// reads `unix_millis`.
    ///
    /// # Errors
    /// Refuses a reading that is not a finite number of milliseconds from zero.
    pub(crate) fn start(now: f64, unix_millis: Option<f64>) -> Result<Rc<Self>, JsError> {
        let now = reading(now, "now")?;
        let unix_start = unix_millis
            .map(|unix| reading(unix, "unixMillis"))
            .transpose()?;
        Ok(Rc::new(Self {
            now: Cell::new(now),
            start: now,
            unix_start,
        }))
    }

    /// Takes the page's reading `now`; one earlier than the last leaves the clock where it was.
    ///
    /// # Errors
    /// Refuses a reading that is not a finite number of milliseconds from zero.
    pub(crate) fn advance(&self, now: f64) -> Result<(), JsError> {
        let now = reading(now, "now")?;
        if now > self.now.get() {
            self.now.set(now);
        }
        Ok(())
    }

    /// The clocks the interface reads.
    pub(crate) fn clock(self: &Rc<Self>) -> Clock {
        let monotonic = Rc::clone(self);
        let wall = Rc::clone(self);
        Clock::new(
            move || Instant::from_host_clock(monotonic.now.get()),
            move || wall.unix_millis(),
        )
    }

    fn unix_millis(&self) -> Option<u64> {
        let elapsed = self.now.get().saturating_sub(self.start);
        let unix = self.unix_start?.checked_add(elapsed)?;
        u64::try_from(unix.as_millis()).ok()
    }
}

/// The reading of `millis` milliseconds, which the page names `name`.
fn reading(millis: f64, name: &str) -> Result<Duration, JsError> {
    Duration::try_from_secs_f64(millis / 1000.0).map_err(|_| {
        JsError::new(&format!(
            "{name} must be a finite number of milliseconds from zero"
        ))
    })
}
