//! Which conversation a Copilot process shows. One process keeps several of them open, each with a
//! lock in its folder, `session-state/<session>/inuse.<pid>.lock`, so the locks alone do not tell.
//! It names the one on the screen in a log of its own, `logs/process-<start>-<pid>.log`, each time
//! another one comes there. A log that has grown long is renamed to
//! `process-<start>-<pid>.<number>.log`, and the next one goes on under its name.
//!
//! Of a line only the conversation is used. It is kept here, so that of a log only what was added
//! since is read.

use super::super::named;
use crate::{
    RunAnchor,
    files::{created, directories_since, lines_since, listed, modified},
    sessions::process_started,
    times::{rfc3339_milliseconds, since, unix_milliseconds},
};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

/// What stands between the time of a line and the conversation that came to the screen.
const SHOWN: &str = " [INFO] Registering foreground session: ";
/// The most read of a log at once, its end.
const MAXIMUM_BYTES: u64 = 64 * 1024 * 1024;

/// What was read of a process's log so far.
#[derive(Default)]
struct Log {
    /// Up to where it was read, always to the end of a line.
    read: u64,
    /// The conversation it named last.
    shown: Option<String>,
}

static LOGS: Mutex<BTreeMap<PathBuf, Log>> = Mutex::new(BTreeMap::new());

/// Copilot writes `events.jsonl` with a conversation's first message and opens none without it
/// again.
pub(super) fn read(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let root = home.join(".copilot");
    let state = root.join("session-state");
    let id = shown(&root.join("logs"), processes).or_else(|| opened_last(&state, processes))?;
    (state.join(&id).join("events.jsonl").is_file()).then_some(id)
}

/// The conversation that the log of one of `processes` named last.
fn shown(folder: &Path, processes: &[RunAnchor]) -> Option<String> {
    let files = listed(folder);
    let (_, name) = (files.iter())
        .filter_map(|(file, _, _)| {
            let name = file.strip_suffix(".log")?;
            let (begun, pid) = name.strip_prefix("process-")?.split_once('-')?;
            let (begun, pid) = (begun.parse().ok()?, pid.parse().ok()?);
            since(begun, process_started(processes, pid)?).then_some((begun, name))
        })
        .max()?;
    let path = folder.join(format!("{name}.log"));
    let mut logs = LOGS.lock().unwrap_or_else(PoisonError::into_inner);
    logs.retain(|log, _| log.is_file());
    let log = logs.entry(path.clone()).or_default();
    let (text, place) = lines_since(&path, log.read, MAXIMUM_BYTES).ok()?;
    let in_earlier = || {
        let mut earlier: Vec<(u64, &PathBuf)> = (files.iter())
            .filter(|(file, other, _)| {
                file.strip_prefix(name)
                    .is_some_and(|rest| rest.starts_with('.'))
                    && *other != path
            })
            .filter_map(|(_, earlier, metadata)| Some((modified(metadata)?, earlier)))
            .collect();
        earlier.sort_unstable();
        (earlier.into_iter().rev())
            .find_map(|(_, earlier)| last(&lines_since(earlier, 0, MAXIMUM_BYTES).ok()?.0))
    };
    let named = last(&text).or_else(|| (place.start == 0).then(in_earlier).flatten());
    log.read = place.end;
    if named.is_some() {
        log.shown = named;
    }
    log.shown.clone()
}

/// The conversation that the lines of `text` name last.
fn last(text: &str) -> Option<String> {
    text.lines().rev().find_map(|line| {
        let (time, id) = line.split_once(SHOWN)?;
        rfc3339_milliseconds(time)?;
        named(id)
    })
}

/// Of the conversations that one of `processes` has open the one it opened last, where its log
/// names none. A new lock adds an entry to a folder, so only those written since the run started
/// are looked in.
fn opened_last(state: &Path, processes: &[RunAnchor]) -> Option<String> {
    let started = unix_milliseconds(processes.first()?.created)?;
    let locked = directories_since(state, started)
        .into_iter()
        .filter_map(|(name, folder)| {
            let made = processes.iter().find_map(|process| {
                let lock = folder.join(format!("inuse.{}.lock", process.pid));
                let metadata = std::fs::metadata(&lock).ok()?;
                let made = created(&metadata)?;
                let holder = std::fs::read_to_string(&lock).ok()?;
                (metadata.len() <= 32
                    && holder.trim_end() == process.pid.to_string()
                    && since(made, unix_milliseconds(process.created)?))
                .then_some(made)
            })?;
            Some((made, named(&name)?))
        });
    locked.max().map(|(_, id)| id)
}
