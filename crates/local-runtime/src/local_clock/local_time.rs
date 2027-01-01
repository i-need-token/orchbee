//! A computer's clock and time zone around its present, as plain values that another computer can
//! convert local times with.

use std::time::{SystemTime, UNIX_EPOCH};

use orchbee_user_settings::local_clock::LocalClock;

use super::{local_seconds, wall_clock};

const MINUTE_MS: u64 = 60_000;
const DAY_MINUTES: u64 = 24 * 60;
/// How far before and after `now` the zone is known: more than any reader converts, so a clock that
/// is a day wrong still covers it.
const BEFORE_MINUTES: u64 = 2 * DAY_MINUTES;
const AFTER_MINUTES: u64 = 10 * DAY_MINUTES;

/// One computer's clock, and its time zone from two days before that to ten days after. The offset
/// in force now is not the one in force after daylight saving time starts or ends, so the change is
/// named beside it; no zone changes twice in so few days.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct LocalTime {
    /// That computer's clock, in Unix milliseconds.
    pub now: u64,
    /// Its seconds east of UTC, until `change`.
    pub offset: i32,
    /// The Unix milliseconds from which its seconds east of UTC are others, and those.
    pub change: Option<(u64, i32)>,
}

impl LocalTime {
    /// This computer's; none when its time zone cannot be read.
    #[must_use]
    pub fn here() -> Option<Self> {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?;
        Self::read(u64::try_from(now.as_millis()).ok()?, super::local_clock)
    }

    fn read(now: u64, clock_at: impl Fn(u64) -> Option<LocalClock>) -> Option<Self> {
        let offset_at = |minute: u64| {
            let local = local_seconds(clock_at(minute * MINUTE_MS)?)?;
            i32::try_from(local - i64::try_from(minute * 60).ok()?).ok()
        };
        let mut before = (now / MINUTE_MS).checked_sub(BEFORE_MINUTES)?;
        let mut after = before + BEFORE_MINUTES + AFTER_MINUTES;
        let offset = offset_at(before)?;
        let mut last = offset_at(after)?;
        if last == offset {
            return Some(Self {
                now,
                offset,
                change: None,
            });
        }
        while after - before > 1 {
            let middle = before.midpoint(after);
            let there = offset_at(middle)?;
            if there == offset {
                before = middle;
            } else {
                (after, last) = (middle, there);
            }
        }
        Some(Self {
            now,
            offset,
            change: Some((after * MINUTE_MS, last)),
        })
    }

    /// The date and minute there at `unix_milliseconds`; none outside the days its zone is known.
    #[must_use]
    pub fn clock_at(&self, unix_milliseconds: u64) -> Option<LocalClock> {
        let seconds = i64::try_from(unix_milliseconds / 1000).ok()?;
        wall_clock(seconds, self.offset_at(unix_milliseconds)?)
    }

    /// The start of a minute there. One that is skipped or repeated has no unique instant.
    #[must_use]
    pub fn unix_milliseconds_at(&self, clock: LocalClock) -> Option<u64> {
        let local = local_seconds(clock)?;
        let mut result = None;
        for offset in [Some(self.offset), self.change.map(|(_, offset)| offset)]
            .into_iter()
            .flatten()
        {
            let instant = u64::try_from(local - i64::from(offset))
                .ok()?
                .checked_mul(1000)?;
            if self.offset_at(instant) == Some(offset) && result.replace(instant).is_some() {
                return None;
            }
        }
        result
    }

    fn offset_at(&self, unix_milliseconds: u64) -> Option<i32> {
        let known = self.now.saturating_sub(BEFORE_MINUTES * MINUTE_MS)
            ..=self.now.saturating_add(AFTER_MINUTES * MINUTE_MS);
        known
            .contains(&unix_milliseconds)
            .then_some(match self.change {
                Some((from, offset)) if from <= unix_milliseconds => offset,
                _ => self.offset,
            })
    }
}

#[cfg(test)]
mod tests;
