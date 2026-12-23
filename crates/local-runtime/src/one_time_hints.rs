//! The hints Orchbee shows by itself once in the life of a data root: that it has a desktop app,
//! and that a star on GitHub helps it. `internal/state/one-time-hints.json` holds the number of
//! days a person used Orchbee on, the last day counted and the day each hint was shown, and
//! nothing else. The count ends with the last day a hint waits for, and nothing here ever leaves
//! the computer. Every Client of the root, a TUI and a desktop window alike, counts and claims
//! through this owner under the record's lock, so a day counts once and only the Client whose
//! claim is written shows the hint.
//!
//! Two installed versions may use the record at once, so it never migrates. A record this build
//! cannot use stays as it is, and nothing shows.

use crate::{
    DataRoot, PrivateCache, StateRecord,
    civil_date::{date_text, parse_date},
    diagnostic_log::local_day,
};
use serde::{Deserialize, Serialize};
use std::{
    io,
    time::{Duration, Instant},
};

const VERSION: u64 = 1;
const LIMIT: usize = 16 * 1024;
/// The day of use from which the hint about the desktop app is due.
const DESKTOP_APP_DAY: u32 = 3;
/// The day of use from which the star is due, the last day counted.
const STAR_DAY: u32 = 7;
/// The days the star keeps from the hint about the desktop app.
const DAYS_BETWEEN: i64 = 7;
/// How often the record's lock is tried, and for how long; another Client holds it for one write.
const LOCK_RETRY: Duration = Duration::from_millis(50);
const LOCK_BOUND: Duration = Duration::from_secs(2);

/// A hint that shows by itself once in the life of a data root.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum OneTimeHint {
    /// Orchbee also has a desktop app.
    DesktopApp,
    /// A star on GitHub helps others find Orchbee.
    Star,
}

/// Counts today as a day a person used Orchbee on, once whichever Client asks, and answers the
/// hint that is due. `desktop_app_missing` says whether the hint about the desktop app would tell
/// this person anything.
#[must_use]
pub fn count_day_of_use(root: &DataRoot, desktop_app_missing: bool) -> Option<OneTimeHint> {
    count_on(local_day(), root, desktop_app_missing)
}

/// Whether this Client shows `hint`, which counts as shown from now on: true for one claim in the
/// life of `root`. A claim that cannot be recorded is lost, so no hint shows twice.
#[must_use]
pub fn claim_one_time_hint(root: &DataRoot, hint: OneTimeHint) -> bool {
    claim_on(local_day(), root, hint)
}

fn count_on(today: i64, root: &DataRoot, desktop_app_missing: bool) -> Option<OneTimeHint> {
    let (mut writer, mut record) = open(root).ok()?;
    if record.count(today) {
        write(&mut writer, &record).ok()?;
    }
    record.due(today, desktop_app_missing)
}

fn claim_on(today: i64, root: &DataRoot, hint: OneTimeHint) -> bool {
    open(root).is_ok_and(|(mut writer, mut record)| {
        record.claim(hint, today) && write(&mut writer, &record).is_ok()
    })
}

/// A local date, `YYYY-MM-DD` in the record, as days since 1970-01-01.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "String", into = "String")]
struct Day(i64);

impl TryFrom<String> for Day {
    type Error = &'static str;

    fn try_from(text: String) -> Result<Self, Self::Error> {
        parse_date(&text).map(Self).ok_or("expected YYYY-MM-DD")
    }
}

impl From<Day> for String {
    fn from(day: Day) -> Self {
        date_text(day.0)
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Record {
    version: u64,
    /// Fields a later release added, kept unread and written back unchanged.
    #[serde(default, skip_serializing_if = "serde_json::Map::is_empty")]
    extensions: serde_json::Map<String, serde_json::Value>,
    days_of_use: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    last_day: Option<Day>,
    #[serde(default)]
    shown: Shown,
}

/// The day each hint was shown.
#[derive(Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Shown {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    desktop_app: Option<Day>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    star: Option<Day>,
}

impl Record {
    fn new() -> Self {
        Self {
            version: VERSION,
            extensions: serde_json::Map::new(),
            days_of_use: 0,
            last_day: None,
            shown: Shown::default(),
        }
    }

    /// Counts `today` unless it is the last day counted or no hint waits for a further day; answers
    /// whether the record changed. A clock set back counts as another day, so a wrong date never
    /// stops the count.
    fn count(&mut self, today: i64) -> bool {
        if self.days_of_use >= STAR_DAY || self.last_day == Some(Day(today)) {
            return false;
        }
        self.days_of_use += 1;
        self.last_day = Some(Day(today));
        true
    }

    fn due(&self, today: i64, desktop_app_missing: bool) -> Option<OneTimeHint> {
        if desktop_app_missing
            && self.days_of_use >= DESKTOP_APP_DAY
            && self.shown.desktop_app.is_none()
        {
            return Some(OneTimeHint::DesktopApp);
        }
        let too_soon = self
            .shown
            .desktop_app
            .is_some_and(|shown| (shown.0..shown.0 + DAYS_BETWEEN).contains(&today));
        (self.days_of_use >= STAR_DAY && self.shown.star.is_none() && !too_soon)
            .then_some(OneTimeHint::Star)
    }

    /// Records `hint` as shown on `today`; false when it was shown before.
    fn claim(&mut self, hint: OneTimeHint, today: i64) -> bool {
        let shown = match hint {
            OneTimeHint::DesktopApp => &mut self.shown.desktop_app,
            OneTimeHint::Star => &mut self.shown.star,
        };
        if shown.is_some() {
            return false;
        }
        *shown = Some(Day(today));
        true
    }
}

/// The record under its lock, a new one where none exists yet.
fn open(root: &DataRoot) -> io::Result<(PrivateCache, Record)> {
    let record = StateRecord::OneTimeHints;
    let give_up = Instant::now() + LOCK_BOUND;
    let writer = loop {
        match PrivateCache::acquire(&root.state(), record.name()) {
            Ok(writer) => break writer,
            Err(error) if error.kind() == io::ErrorKind::WouldBlock && Instant::now() < give_up => {
                std::thread::sleep(LOCK_RETRY);
            }
            Err(error) => return Err(error),
        }
    };
    let record = match writer.read(record.file_name(), LIMIT)? {
        None => Record::new(),
        Some(bytes) => serde_json::from_slice(&bytes)
            .ok()
            .filter(|record: &Record| record.version == VERSION)
            .ok_or(io::ErrorKind::InvalidData)?,
    };
    Ok((writer, record))
}

fn write(writer: &mut PrivateCache, record: &Record) -> io::Result<()> {
    let bytes = serde_json::to_vec_pretty(record).map_err(io::Error::other)?;
    writer.replace(StateRecord::OneTimeHints.file_name(), &bytes)
}

#[cfg(test)]
mod tests;
