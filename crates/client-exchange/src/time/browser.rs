//! The browser's monotonic instant: the host reads its own clock and places each instant on it,
//! and the instant keeps the arithmetic that std's instant offers.

use std::ops::{Add, AddAssign, Sub, SubAssign};
use std::time::Duration;

/// How far after the instant's origin the host's clock starts. A native monotonic clock counts from
/// long before the program starts, so a look-back from any instant it reads stays in range; the
/// host's clock starts with the page, so its instants begin this far in.
const HOST_CLOCK_START: Duration = Duration::from_secs(1 << 32);

/// An instant on the host's monotonic clock, with the arithmetic of std's instant.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct Instant(Duration);

impl Instant {
    /// The instant `elapsed` after the host's clock started.
    #[must_use]
    pub const fn from_host_clock(elapsed: Duration) -> Self {
        Self(HOST_CLOCK_START.saturating_add(elapsed))
    }

    /// The time from `earlier` to this instant, or zero when `earlier` is later.
    #[must_use]
    pub const fn duration_since(&self, earlier: Self) -> Duration {
        self.saturating_duration_since(earlier)
    }

    /// The time from `earlier` to this instant; `None` when `earlier` is later.
    #[must_use]
    pub const fn checked_duration_since(&self, earlier: Self) -> Option<Duration> {
        self.0.checked_sub(earlier.0)
    }

    /// The time from `earlier` to this instant, or zero when `earlier` is later.
    #[must_use]
    pub const fn saturating_duration_since(&self, earlier: Self) -> Duration {
        self.0.saturating_sub(earlier.0)
    }

    /// The instant `duration` later; `None` past the clock's range.
    #[must_use]
    pub fn checked_add(&self, duration: Duration) -> Option<Self> {
        self.0.checked_add(duration).map(Self)
    }

    /// The instant `duration` earlier; `None` before the clock's origin.
    #[must_use]
    pub fn checked_sub(&self, duration: Duration) -> Option<Self> {
        self.0.checked_sub(duration).map(Self)
    }
}

/// Panics past the clock's range, as std's instant does.
impl Add<Duration> for Instant {
    type Output = Self;

    fn add(self, duration: Duration) -> Self {
        self.checked_add(duration)
            .expect("overflow when adding duration to instant")
    }
}

impl AddAssign<Duration> for Instant {
    fn add_assign(&mut self, duration: Duration) {
        *self = *self + duration;
    }
}

/// Panics before the clock's origin, as std's instant does.
impl Sub<Duration> for Instant {
    type Output = Self;

    fn sub(self, duration: Duration) -> Self {
        self.checked_sub(duration)
            .expect("overflow when subtracting duration from instant")
    }
}

impl SubAssign<Duration> for Instant {
    fn sub_assign(&mut self, duration: Duration) {
        *self = *self - duration;
    }
}

/// The time from `earlier` to this instant, or zero when `earlier` is later.
impl Sub<Self> for Instant {
    type Output = Duration;

    fn sub(self, earlier: Self) -> Duration {
        self.duration_since(earlier)
    }
}
