//! Which conversation a Doubao process shows. Every Doubao of the person writes to one log a day,
//! `logs/native/doubao-<date>.log` in its data folder, each line under the process ID it comes from.
//! A process first says whether it is an interface or the service all of them share, and then names
//! the conversation with what it does in it, also in one it only opened again.
//!
//! Of a line only the process and the conversation are used. They are kept here, so that of a log only
//! what was added since is read.

use super::super::named;
use crate::{
    RunAnchor,
    files::{listed, modified},
    times::{since, unix_milliseconds},
};
use std::{
    collections::BTreeMap,
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

const INTERFACE: &str = "entering command dispatch, role=frontend";
const SERVICE: &str = "entering command dispatch, role=backend";
/// What comes before the conversation, in a line of the part that holds it.
const CONVERSATION: (&str, &str) = ("[cli-chat]", "\"root_conversation_id\":\"");
/// The most read of the logs at once, of each its end.
const MAXIMUM_BYTES: u64 = 64 * 1024 * 1024;
/// The logs read, the last ones.
const MAXIMUM_LOGS: usize = 31;

/// What was read of the logs so far.
struct Logs {
    /// Up to where each was read, always to the end of a line.
    read: BTreeMap<PathBuf, u64>,
    /// The conversation each process was in last; none for the service.
    shown: BTreeMap<u32, Option<String>>,
}

static LOGS: Mutex<Logs> = Mutex::new(Logs {
    read: BTreeMap::new(),
    shown: BTreeMap::new(),
});

impl Logs {
    /// Goes on reading `logs`, which stand in the order of their days.
    fn read(&mut self, logs: Vec<PathBuf>) {
        self.read.retain(|log, _| logs.contains(log));
        let mut left = MAXIMUM_BYTES;
        let mut added = Vec::new();
        for log in logs.into_iter().rev() {
            let from = self.read.get(&log).copied().unwrap_or(0);
            if let Ok((text, end)) = lines_since(&log, from, left) {
                left = left.saturating_sub(text.len() as u64);
                self.read.insert(log, end);
                added.push(text);
            }
        }
        for text in added.iter().rev() {
            for line in text.lines() {
                self.note(line);
            }
        }
    }

    fn note(&mut self, line: &str) {
        let Some(process) = process(line) else {
            return;
        };
        if line.ends_with(INTERFACE) {
            self.shown.remove(&process);
        } else if line.ends_with(SERVICE) {
            self.shown.insert(process, None);
        } else if self.shown.get(&process) != Some(&None)
            && let Some(conversation) = conversation(line)
        {
            self.shown.insert(process, Some(conversation));
        }
    }
}

/// The process of a line, `[<process ID>:<thread ID>:<month and day>/<time>:…`.
fn process(line: &str) -> Option<u32> {
    line.strip_prefix('[')?.split_once(':')?.0.parse().ok()
}

fn conversation(line: &str) -> Option<String> {
    let (part, before) = CONVERSATION;
    let (_, event) = line.split_once(part)?;
    let (_, rest) = event.split_once(before)?;
    named(rest.split_once('"')?.0)
}

/// The whole lines of `log` behind `from`, the last `most` bytes of them, and where they end. A log
/// that is shorter now was begun anew.
fn lines_since(log: &Path, from: u64, most: u64) -> io::Result<(String, u64)> {
    let mut file = File::open(log)?;
    let length = file.metadata()?.len();
    let from = if from > length { 0 } else { from };
    let start = from.max(length.saturating_sub(most));
    file.seek(SeekFrom::Start(start))?;
    let mut bytes = Vec::new();
    file.take(length - start).read_to_end(&mut bytes)?;
    let whole = (bytes.iter().rposition(|byte| *byte == b'\n')).map_or(0, |end| end + 1);
    bytes.truncate(whole);
    let text = String::from_utf8_lossy(&bytes).into_owned();
    Ok((text, start + whole as u64))
}

pub(super) fn read(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let data = if cfg!(windows) {
        "AppData/Local"
    } else if cfg!(target_os = "macos") {
        "Library/Application Support"
    } else {
        ".local/share"
    };
    let folder = home
        .join(data)
        .join("doubao_cli")
        .join("logs")
        .join("native");
    let mut logs: Vec<(String, PathBuf, u64)> = (listed(&folder).into_iter())
        .filter(|(name, _, _)| name.starts_with("doubao-") && name.ends_with(".log"))
        .filter_map(|(name, log, metadata)| Some((name, log, modified(&metadata)?)))
        .collect();
    logs.sort_unstable();
    logs.drain(..logs.len().saturating_sub(MAXIMUM_LOGS));
    let started = (processes.iter())
        .filter_map(|process| unix_milliseconds(process.created))
        .min()?;
    if !logs.iter().any(|(_, _, written)| since(*written, started)) {
        return None;
    }
    let mut read = LOGS.lock().unwrap_or_else(PoisonError::into_inner);
    read.read(logs.into_iter().map(|(_, log, _)| log).collect());
    (processes.iter()).find_map(|process| read.shown.get(&process.pid)?.clone())
}
