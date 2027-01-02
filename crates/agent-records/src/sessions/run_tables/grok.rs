//! Which conversation a Grok process shows. `~/.grok/active_sessions.json` holds an entry for each
//! that is open, with its process and when it was opened. Of a person who goes back to one that was
//! still open Grok notes nothing until a message is sent there. That stands in the log all Groks of
//! the person share, `~/.grok/logs/unified.jsonl`.
//!
//! Of a line only its process, its time and the conversation are used. They are kept here, so that
//! of the log only what was added since is read.

use super::super::named;
use crate::{
    RunAnchor,
    files::{json_file, lines_since},
    sessions::process_started,
    times::{rfc3339_milliseconds, since},
};
use serde::Deserialize;
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

const SENT: &str = "prompt.acp_send.start";
/// The most read of the log at once, its end. Grok cuts the older half off at 5 MiB.
const MAXIMUM_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Deserialize)]
struct Entry {
    session_id: String,
    pid: u64,
    opened_at: String,
}

#[derive(Deserialize)]
struct Line {
    msg: String,
    ts: String,
    pid: u64,
    sid: String,
}

/// What was read of a log so far.
#[derive(Default)]
struct Log {
    /// Up to where it was read, always to the end of a line.
    read: u64,
    /// When each process sent its last message, and in which conversation.
    sent: BTreeMap<u64, (u64, String)>,
}

static LOGS: Mutex<BTreeMap<PathBuf, Log>> = Mutex::new(BTreeMap::new());

pub(super) fn read(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let root = home.join(".grok");
    let entries: Vec<Entry> = json_file(&root.join("active_sessions.json"))?;
    let mut open: Vec<(u64, Entry)> = (entries.into_iter())
        .filter_map(|entry| {
            let opened = rfc3339_milliseconds(&entry.opened_at)?;
            since(opened, process_started(processes, entry.pid)?).then_some((opened, entry))
        })
        .collect();
    if open.len() > 1 {
        let sent = sent(&root.join("logs").join("unified.jsonl"), &open);
        for ((opened, _), sent) in open.iter_mut().zip(sent) {
            *opened = sent.map_or(*opened, |sent| sent.max(*opened));
        }
    }
    let (_, last) = open.into_iter().max_by_key(|(shown, _)| *shown)?;
    named(&last.session_id)
}

/// When the last message of its process was sent in each of `open`, where it was sent there.
fn sent(path: &Path, open: &[(u64, Entry)]) -> Vec<Option<u64>> {
    let mut logs = LOGS.lock().unwrap_or_else(PoisonError::into_inner);
    let log = logs.entry(path.to_owned()).or_default();
    if let Ok((text, place)) = lines_since(path, log.read, MAXIMUM_BYTES) {
        log.read = place.end;
        for line in text.lines().filter(|line| line.contains(SENT)) {
            let Ok(line) = serde_json::from_str::<Line>(line) else {
                continue;
            };
            if line.msg == SENT
                && let Some(at) = rfc3339_milliseconds(&line.ts)
            {
                let last = log.sent.entry(line.pid).or_default();
                *last = std::mem::take(last).max((at, line.sid));
            }
        }
    }
    (open.iter())
        .map(|(_, entry)| {
            let (at, session) = log.sent.get(&entry.pid)?;
            (*session == entry.session_id).then_some(*at)
        })
        .collect()
}
