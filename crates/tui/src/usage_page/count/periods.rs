//! The minutes a usage page counts in, on the person's clock since 1970, the calendar they make, and
//! how far that clock was from UTC. The machines put every answer in the minute it showed then.

use orchbee_files_protocol::UsageOffset;
use orchbee_user_settings::local_clock::LocalClock;

pub(crate) const MINUTES_AN_HOUR: i64 = 60;
pub(crate) const MINUTES_A_DAY: i64 = 24 * MINUTES_AN_HOUR;
pub(crate) const DAYS_A_WEEK: i64 = 7;
/// So many minutes one row of the latest days has.
pub(super) const STEP_MINUTES: i64 = 5;
/// 1970-01-01 was a Thursday, the fourth day of a week that starts on Monday.
const FIRST_WEEKDAY: i64 = 3;
const MONTHS_A_YEAR: i64 = 12;

pub(super) const MINUTE_MILLISECONDS: i64 = 60_000;
/// How far back changes of the clock are looked for, in days; no Agent kept records before.
const DAYS_BACK: i64 = 4 * 365 + 1;

/// Whole minutes since 1970 on the person's clock, from one up to but without another.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub(crate) struct Span {
    pub(crate) from: i64,
    pub(crate) to: i64,
}

impl Span {
    pub(crate) const fn holds(self, minute: i64) -> bool {
        self.from <= minute && minute < self.to
    }

    pub(crate) const fn minutes(self) -> i64 {
        self.to - self.from
    }

    /// The same length of time, `minutes` later.
    pub(super) const fn moved(self, minutes: i64) -> Self {
        Self {
            from: self.from + minutes,
            to: self.to + minutes,
        }
    }
}

/// The first minute of the day that `minute` is in.
pub(crate) const fn day_start(minute: i64) -> i64 {
    minute - minute.rem_euclid(MINUTES_A_DAY)
}

/// The first minute of the week that `minute` is in, which starts on Monday.
pub(super) const fn week_start(minute: i64) -> i64 {
    day_start(minute) - Date::of(minute).weekday * MINUTES_A_DAY
}

/// The first minute of the month `months` after the one that `minute` is in.
pub(super) const fn month_start(minute: i64, months: i64) -> i64 {
    let date = Date::of(minute);
    let month = date.year * MONTHS_A_YEAR + date.month - 1 + months;
    let year = month.div_euclid(MONTHS_A_YEAR);
    minute_of(year, month.rem_euclid(MONTHS_A_YEAR) + 1, 1)
}

/// The start of the same day `months` earlier, or of the last one where that month is shorter.
pub(super) const fn months_before(minute: i64, months: i64) -> i64 {
    let first = month_start(minute, -months);
    let days = (month_start(first, 1) - first) / MINUTES_A_DAY;
    let day = Date::of(minute).day;
    first + (if day < days { day } else { days } - 1) * MINUTES_A_DAY
}

/// The end of the step of time that `minute` is in.
pub(crate) const fn step_end(minute: i64) -> i64 {
    minute - minute.rem_euclid(STEP_MINUTES) + STEP_MINUTES
}

/// A day of the calendar.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Date {
    pub(crate) year: i64,
    /// From 1.
    pub(crate) month: i64,
    pub(crate) day: i64,
    /// From 0 for Monday.
    pub(crate) weekday: i64,
}

impl Date {
    /// The day of the minute `minute`.
    pub(crate) const fn of(minute: i64) -> Self {
        let days = minute.div_euclid(MINUTES_A_DAY);
        // The years of this count begin in March, so that a leap day is the last of one; the
        // calendar repeats every 400 of them.
        let shifted = days + 719_468;
        let era = shifted.div_euclid(146_097);
        let day_of_era = shifted.rem_euclid(146_097);
        let year_of_era =
            (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
        let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
        let shifted_month = (5 * day_of_year + 2) / 153;
        let month = if shifted_month < 10 {
            shifted_month + 3
        } else {
            shifted_month - 9
        };
        Self {
            year: year_of_era + era * 400 + if month <= 2 { 1 } else { 0 },
            month,
            day: day_of_year - (153 * shifted_month + 2) / 5 + 1,
            weekday: (days + FIRST_WEEKDAY).rem_euclid(DAYS_A_WEEK),
        }
    }
}

/// The first minute of the day `year`-`month`-`day`.
pub(crate) const fn minute_of(year: i64, month: i64, day: i64) -> i64 {
    let shifted_year = if month <= 2 { year - 1 } else { year };
    let era = shifted_year.div_euclid(400);
    let year_of_era = shifted_year.rem_euclid(400);
    let shifted_month = if month > 2 { month - 3 } else { month + 9 };
    let day_of_year = (153 * shifted_month + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    (era * 146_097 + day_of_era - 719_468) * MINUTES_A_DAY
}

/// The person's clock at an instant in Unix milliseconds; `None` where the computer cannot tell.
pub(crate) type LocalTime = dyn Fn(u64) -> Option<LocalClock>;

/// The same as the computer itself tells it.
pub(crate) type TimeOfDay = fn(u64) -> Option<LocalClock>;

/// Minutes from 1970 on `clock`.
fn minutes_on(clock: LocalClock) -> i64 {
    let day = minute_of(
        i64::from(clock.year),
        i64::from(clock.month),
        i64::from(clock.day),
    );
    day + i64::from(clock.hour) * MINUTES_AN_HOUR + i64::from(clock.minute)
}

/// Minutes that `local` is east of UTC at `instant`, in Unix milliseconds; UTC where it cannot tell.
fn offset_at(local: &LocalTime, instant: i64) -> i64 {
    u64::try_from(instant)
        .ok()
        .and_then(local)
        .map_or(0, |clock| {
            minutes_on(clock) - instant.div_euclid(MINUTE_MILLISECONDS)
        })
}

/// The minute of `instant`, in Unix milliseconds, on the clock `local`.
pub(crate) fn minute_on_clock(local: &LocalTime, instant: u64) -> i64 {
    let instant = i64::try_from(instant).unwrap_or(i64::MAX);
    instant.div_euclid(MINUTE_MILLISECONDS) + offset_at(local, instant)
}

/// How far the clock `local` was from UTC until `now`, in Unix milliseconds, oldest first.
pub(crate) fn clock_offsets(local: &LocalTime, now: u64) -> Vec<UsageOffset> {
    let now = i64::try_from(now).unwrap_or(i64::MAX);
    let offset = |time: i64, minutes: i64| UsageOffset {
        from: time.div_euclid(1_000),
        minutes: i16::try_from(minutes).unwrap_or(0),
    };
    let day = MINUTES_A_DAY * MINUTE_MILLISECONDS;
    let mut time = now - DAYS_BACK * day;
    let mut last = offset_at(local, time);
    let mut offsets = vec![offset(time, last)];
    while time < now {
        let minutes = offset_at(local, time + day);
        if minutes != last {
            // The clock changed within this day, at a whole minute.
            let (mut before, mut after) = (time, time + day);
            while after - before > MINUTE_MILLISECONDS {
                let middle =
                    ((before + after) / 2).div_euclid(MINUTE_MILLISECONDS) * MINUTE_MILLISECONDS;
                if middle <= before {
                    break;
                }
                if offset_at(local, middle) == minutes {
                    after = middle;
                } else {
                    before = middle;
                }
            }
            offsets.push(offset(after, minutes));
            last = minutes;
        }
        time += day;
    }
    offsets
}
