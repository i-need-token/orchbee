//! Converts between Unix-millisecond instants and the host's local wall clock, applying the
//! system time zone's rules in force at that instant. Windows asks the system; macOS and Linux read
//! the zone file `/etc/localtime` links to and, like Windows, ignore `TZ`; without that file they
//! are on UTC. A host whose zone cannot be read offers no local clock, so a caller shows only what
//! it can derive without one.

mod local_time;
#[cfg(unix)]
mod system_zone;
#[cfg(any(unix, test))]
mod tzif;

pub use local_time::LocalTime;
use orchbee_user_settings::local_clock::LocalClock;

/// The local wall clock at `unix_milliseconds`, or `None` when the host cannot convert it.
#[must_use]
pub fn local_clock(unix_milliseconds: u64) -> Option<LocalClock> {
    platform(unix_milliseconds)
}

/// Seconds from the Unix epoch to a local minute, as if local time were UTC.
fn local_seconds(clock: LocalClock) -> Option<i64> {
    use crate::civil_date::{civil_from_days, days_from_civil};

    let (year, month, day) = (
        i64::from(clock.year),
        i64::from(clock.month),
        i64::from(clock.day),
    );
    if year < 1970 || !(1..=12).contains(&month) || clock.hour >= 24 || clock.minute >= 60 {
        return None;
    }
    let days = days_from_civil(year, month, day);
    (civil_from_days(days) == (year, month, day))
        .then_some(days * 86_400 + i64::from(clock.hour) * 3600 + i64::from(clock.minute) * 60)
}

/// 100-nanosecond intervals from 1601-01-01 to the Unix epoch.
#[cfg(windows)]
const UNIX_EPOCH_AS_FILETIME: u64 = 116_444_736_000_000_000;

#[cfg(windows)]
fn platform(unix_milliseconds: u64) -> Option<LocalClock> {
    let intervals = unix_milliseconds
        .checked_mul(10_000)?
        .checked_add(UNIX_EPOCH_AS_FILETIME)?;
    let universal = winsafe::FileTimeToSystemTime(&winsafe::FILETIME::from(intervals)).ok()?;
    let local = winsafe::SystemTimeToTzSpecificLocalTime(None, &universal).ok()?;
    Some(LocalClock {
        year: local.wYear,
        month: local.wMonth,
        day: local.wDay,
        hour: local.wHour,
        minute: local.wMinute,
    })
}

#[cfg(unix)]
fn platform(unix_milliseconds: u64) -> Option<LocalClock> {
    let seconds = i64::try_from(unix_milliseconds / 1000).ok()?;
    wall_clock(seconds, system_zone::offset_at(seconds)?)
}

#[cfg(not(any(windows, unix)))]
const fn platform(_unix_milliseconds: u64) -> Option<LocalClock> {
    None
}

/// The civil date and minute `offset` seconds east of UTC at `seconds` after the Unix epoch.
fn wall_clock(seconds: i64, offset: i32) -> Option<LocalClock> {
    let local = seconds.checked_add(i64::from(offset))?;
    let (year, month, day) = crate::civil_date::civil_from_days(local.div_euclid(86_400));
    let second_of_day = local.rem_euclid(86_400);
    Some(LocalClock {
        year: u16::try_from(year).ok()?,
        month: u16::try_from(month).ok()?,
        day: u16::try_from(day).ok()?,
        hour: u16::try_from(second_of_day / 3600).ok()?,
        minute: u16::try_from(second_of_day % 3600 / 60).ok()?,
    })
}
