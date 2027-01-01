//! What Antigravity hands over while it works in a terminal of Orchbee. It tells the command of its
//! status line what it knows of its account's limits whenever its state changes, and asks nobody for
//! that. The command (`orchbee-files --status-line`) keeps the numbers in one file for each folder of
//! Antigravity.
//!
//! A run that stands still says its last numbers again whenever it draws anew, and a new one begins
//! with those Antigravity kept. So the file remembers what each of the last runs said. Numbers that
//! none of them said before are news. So are the same ones at the end of an answer, after which
//! Antigravity asks for them: the run is idle then, and its conversation has other tokens than before.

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
/// The tokens a conversation has sent and been given so far.
type Tokens = [u64; 2];

/// What the command is told, as far as it matters here. The rest, such as the account's address, is
/// not kept.
#[derive(Deserialize)]
struct Input {
    session_id: String,
    quota: Quota,
    plan_tier: Option<String>,
    #[serde(default)]
    agent_state: Value,
    #[serde(default)]
    context_window: Value,
}

/// The file, as the command writes it.
#[derive(Deserialize, Serialize)]
pub(super) struct Told {
    /// When the numbers were news, in Unix milliseconds.
    at: u64,
    /// Antigravity's folder.
    pub(super) home: PathBuf,
    /// The provider's name of the account's plan.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    plan: Option<String>,
    quota: Quota,
    /// What each conversation said last, the latest at the end.
    sessions: Vec<Session>,
}

#[derive(Deserialize, Serialize)]
struct Session {
    id: String,
    quota: Quota,
    /// Those at the end of its last answer that was news.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tokens: Option<Tokens>,
}

/// What a run of Antigravity in the home folder `home` is told by `settings`, the value of its
/// `--settings`, beside the status line, and the status line in force for it: empty where none runs.
/// None where Orchbee must not name one itself, since settings cannot be read or the release that ran
/// there last is too old, and where there is nothing to hear, since the run uses an API key. `release`
/// asks the program for its own where none ran there yet.
#[must_use]
pub fn antigravity_status_line(
    home: &Path,
    settings: Option<&str>,
    release: impl FnOnce() -> Option<Version>,
) -> Option<(Map<String, Value>, Map<String, Value>)> {
    let status_line = settings::status_line(home, settings)?;
    let release = last_release(home).or_else(release);
    (release >= Version::parse(SINCE)).then_some(status_line)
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
        plan_tier: plan,
        agent_state,
        context_window,
    } = serde_json::from_slice(input).ok()?;
    let idle = agent_state == "idle";
    let tokens = |name| context_window.get(name).and_then(Value::as_u64);
    let tokens = tokens("total_input_tokens").zip(tokens("total_output_tokens"));
    let tokens = tokens.map(Tokens::from);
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
            plan: None,
            quota: Quota::new(),
            sessions: Vec::new(),
        });
    let own = told.sessions.iter().find(|session| session.id == id);
    let counted = own.and_then(|own| own.tokens);
    let answered = idle && counted.is_some() && tokens.is_some() && tokens != counted;
    // The numbers from before the answer may be older than what another run said since. Then the
    // answer counts once Antigravity has the new ones.
    let news = !told.sessions.iter().any(|session| session.quota == quota)
        || answered && told.quota == quota;
    let counts = counted.is_none() || idle && news;
    let tokens = tokens.filter(|_| counts).or(counted);
    // A run that stands still may still name the plan from before.
    let named = plan.is_some() && (news || told.plan.is_none());
    if !news && !named && own.is_some_and(|own| own.quota == quota && own.tokens == tokens) {
        return None;
    }
    if named {
        told.plan = plan;
    }
    if news {
        told.at = at;
        told.quota.clone_from(&quota);
    }
    told.sessions.retain(|session| session.id != id);
    told.sessions.push(Session { id, quota, tokens });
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
        gathered(rows.into_iter(), self.plan.as_deref(), self.at.min(now))
    }
}
