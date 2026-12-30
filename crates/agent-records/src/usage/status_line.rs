//! What Antigravity hands over while it works in a terminal of Orchbee. It tells the command of its
//! status line what it knows of its account's limits whenever its state changes, and asks nobody for
//! that. The command (`orchbee-files --status-line`) keeps the numbers in one file for each folder of
//! Antigravity.
//!
//! A run that stands still says its last numbers again whenever it draws anew, and a new one begins
//! with those Antigravity kept. So the file remembers what each of the last runs said, and only
//! numbers that none of them said before are news.

use super::{Limits, quota::Bucket, rows::gathered};
use crate::{
    Version,
    antigravity::{run_files::last_release, settings},
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

/// The first release whose command Orchbee may name: on Windows an earlier one opens a console window
/// for each run of it and fails over its quotes.
const SINCE: &str = "1.6.2";
/// Of so many conversations the last numbers are remembered.
const REMEMBERED: usize = 16;

/// What is left of each window, by its name.
type Quota = BTreeMap<String, Bucket>;

/// What the command is told, as far as it matters here. The rest, such as the account's address, is
/// not kept.
#[derive(Deserialize)]
struct Input {
    session_id: String,
    quota: Quota,
}

/// The file, as the command writes it.
#[derive(Deserialize, Serialize)]
pub(super) struct Told {
    /// When the numbers were news, in Unix milliseconds.
    at: u64,
    /// Antigravity's folder.
    pub(super) home: PathBuf,
    quota: Quota,
    /// What each conversation said last, the latest at the end.
    sessions: Vec<Session>,
}

#[derive(Deserialize, Serialize)]
struct Session {
    id: String,
    quota: Quota,
}

/// The status line that the settings of the home folder `home` name for a run of Antigravity: empty
/// where they name none or turned it off. None where Orchbee must not name one itself, since the
/// settings cannot be read or the release that ran there last is too old, and where there is nothing
/// to hear, since they have Antigravity use an API key.
#[must_use]
pub fn antigravity_status_line(home: &Path) -> Option<Map<String, Value>> {
    let recent = last_release(home) >= Version::parse(SINCE);
    recent.then(|| settings::status_line(home)).flatten()
}

/// What the file says once the command was told `input` by a run whose folder is `home`, at `at` in
/// Unix milliseconds. `before` is what it said until then. None where nothing in it changes.
#[must_use]
pub fn antigravity_told(
    before: Option<&[u8]>,
    input: &[u8],
    home: &Path,
    at: u64,
) -> Option<Vec<u8>> {
    let Input {
        session_id: id,
        mut quota,
    } = serde_json::from_slice(input).ok()?;
    quota.retain(|name, bucket| bucket.row(name, None).is_some());
    if quota.is_empty() {
        return None;
    }
    let before = before.and_then(|before| serde_json::from_slice::<Told>(before).ok());
    let mut told = before
        .filter(|told| told.home == home)
        .unwrap_or_else(|| Told {
            at,
            home: home.to_owned(),
            quota: Quota::new(),
            sessions: Vec::new(),
        });
    let mut said_before = told
        .sessions
        .iter()
        .filter(|session| session.quota == quota)
        .peekable();
    let news = said_before.peek().is_none();
    if said_before.any(|session| session.id == id) {
        return None;
    }
    if news {
        told.at = at;
        told.quota.clone_from(&quota);
    }
    told.sessions.retain(|session| session.id != id);
    told.sessions.push(Session { id, quota });
    let surplus = told.sessions.len().saturating_sub(REMEMBERED);
    told.sessions.drain(..surplus);
    serde_json::to_vec(&told).ok()
}

impl Told {
    pub(super) fn limits(&self, now: u64) -> Vec<Limits> {
        let rows = self.quota.iter();
        let mut rows: Vec<_> = rows
            .filter_map(|(name, bucket)| bucket.row(name, None))
            .collect();
        // The Agent's own models come first, as in the answer to a question.
        rows.sort_by_key(|row| row.models.is_some());
        gathered(rows.into_iter(), self.at.min(now))
    }
}
