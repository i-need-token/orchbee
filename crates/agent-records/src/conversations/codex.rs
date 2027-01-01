//! A Codex thread's title: the last name `session_index.jsonl` gives the thread in the
//! configuration directory that holds its record, else the first message the person wrote in the
//! record that is more than a slash command, past the instructions Codex puts first. A folder's
//! earlier threads are those whose records under `~/.codex/sessions` started there and no other
//! thread started: a record Codex compressed, as it does a week on, is not read, so a list leaves
//! those out and says older ones may be missing.

use super::lines::{self, Line, Lines};
use super::{Earlier, LIST_HEAD_BYTES, LIST_TAIL_BYTES, MAXIMUM_LIST_READS, bare_command};
use crate::{
    codex::USUAL,
    files::{listed, modified, same_directory, tail_text},
    run::identity,
    times::rfc3339_milliseconds,
};
use orchbee_workbench_protocol::{
    MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS, PresentationConversationTitle,
};
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs, io,
    path::{Path, PathBuf},
    time::SystemTime,
};

/// The most bytes of the thread index read, from its end: later lines name a thread last.
const MAXIMUM_INDEX_BYTES: u64 = 16 * 1024 * 1024;
/// The most bytes of a record's start a list reads for the person's first message when its usual
/// start holds none.
const LONG_HEAD_BYTES: u64 = 512 * 1024;

/// The thread index in a configuration directory.
const INDEX: &str = "session_index.jsonl";

/// Text Codex puts in a user message for the model, which the person did not write.
const INJECTED: [&str; 4] = [
    "<environment_context>",
    "<user_instructions>",
    "<permissions instructions>",
    "# AGENTS.md",
];

#[derive(Deserialize)]
struct RecordLine {
    #[serde(rename = "type")]
    kind: Option<String>,
    timestamp: Option<String>,
    payload: Option<Value>,
}

#[derive(Deserialize)]
struct IndexLine {
    id: String,
    thread_name: Option<String>,
    updated_at: Option<String>,
}

/// What the thread's record and the index read so far say.
#[derive(Debug, Default)]
pub(super) struct Codex {
    lines: Lines,
    /// The first line of the person's first message that is more than a slash command, once read.
    prompt: Option<String>,
    /// The index as last read: its length and when it changed.
    index: Option<(u64, Option<SystemTime>)>,
    name: Option<String>,
}

impl Codex {
    /// The title of the thread `thread`, whose record is `record`, once the record is read to its
    /// end or to the person's first message.
    pub(super) fn read(
        &mut self,
        thread: &str,
        record: &Path,
    ) -> io::Result<Option<Option<PresentationConversationTitle>>> {
        // The record lies in `sessions/<year>/<month>/<day>` of the configuration directory.
        if let Some(root) = record.ancestors().nth(5) {
            self.read_index(&root.join(INDEX), thread);
        }
        let ended = match self.prompt {
            Some(_) => true,
            None => {
                let prompt = &mut self.prompt;
                self.lines.read(record, |line| match line {
                    Line::Restart => *prompt = None,
                    Line::Whole(line) if prompt.is_none() => *prompt = person_prompt(line),
                    Line::Whole(_) => {}
                })?
            }
        };
        let name = self
            .name
            .as_deref()
            .and_then(|name| PresentationConversationTitle::from_text(name, None));
        Ok((ended || name.is_some())
            .then(|| name.or_else(|| first_message(self.prompt.as_deref()))))
    }

    /// Reads the index again when it changed since the last read, keeping the last name it gives
    /// `thread`. An index that cannot be read leaves what was read before.
    fn read_index(&mut self, index: &Path, thread: &str) {
        let Ok(metadata) = fs::metadata(index) else {
            return;
        };
        let seen = (metadata.len(), metadata.modified().ok());
        if self.index == Some(seen) {
            return;
        }
        let Ok(text) = tail_text(index, MAXIMUM_INDEX_BYTES) else {
            return;
        };
        self.index = Some(seen);
        self.name = text
            .lines()
            .rev()
            .filter(|line| line.contains(thread))
            .filter_map(|line| serde_json::from_str::<IndexLine>(line).ok())
            .filter(|line| line.id == thread)
            .find_map(|line| line.thread_name.filter(|name| !name.is_empty()));
    }
}

/// What the index says of one thread: the last name it gives it and when it was last updated.
#[derive(Default)]
struct Indexed {
    name: Option<String>,
    updated: Option<u64>,
}

/// The threads Codex started in `folder`, from the records it has not compressed, the most
/// recently written read first; and whether some were left unread, compressed ones included.
pub(super) fn earlier(home: &Path, folder: &str) -> (Vec<Earlier>, bool) {
    let codex = home.join(USUAL);
    let (mut records, compressed) = records(&codex.join("sessions"));
    records.sort_unstable_by_key(|(written, _)| std::cmp::Reverse(*written));
    let more = compressed || records.len() > MAXIMUM_LIST_READS;
    let index = index(&codex.join(INDEX));
    let mut seen = HashSet::new();
    let listed = records
        .into_iter()
        .take(MAXIMUM_LIST_READS)
        .filter_map(|(written, path)| summary(&path, folder, written, &index))
        .filter(|earlier| seen.insert(earlier.id.clone()))
        .collect();
    (listed, more)
}

/// Every record below `sessions`, in its year, month and day folders, with when it was last
/// written; and whether any of them is compressed.
fn records(sessions: &Path) -> (Vec<(u64, PathBuf)>, bool) {
    let mut found = Vec::new();
    let mut compressed = false;
    let folders = |path: &Path| {
        listed(path)
            .into_iter()
            .filter(|(name, _, metadata)| {
                metadata.is_dir() && name.bytes().all(|byte| byte.is_ascii_digit())
            })
            .map(|(_, path, _)| path)
            .collect::<Vec<_>>()
    };
    for year in folders(sessions) {
        for month in folders(&year) {
            for day in folders(&month) {
                for (name, path, metadata) in listed(&day) {
                    if !metadata.is_file() || !name.starts_with("rollout-") {
                        continue;
                    }
                    if name.ends_with(".jsonl") {
                        found.push((modified(&metadata).unwrap_or(0), path));
                    } else if name.ends_with(".jsonl.zst") {
                        compressed = true;
                    }
                }
            }
        }
    }
    (found, compressed)
}

/// The index read from its end, by thread.
fn index(path: &Path) -> HashMap<String, Indexed> {
    let mut threads: HashMap<String, Indexed> = HashMap::new();
    let Ok(text) = tail_text(path, MAXIMUM_INDEX_BYTES) else {
        return threads;
    };
    for line in text.lines() {
        let Ok(line) = serde_json::from_str::<IndexLine>(line) else {
            continue;
        };
        let thread = threads.entry(line.id).or_default();
        if let Some(name) = line.thread_name.filter(|name| !name.is_empty()) {
            thread.name = Some(name);
        }
        if let Some(updated) = line.updated_at.as_deref().and_then(rfc3339_milliseconds) {
            thread.updated = Some(thread.updated.map_or(updated, |last| last.max(updated)));
        }
    }
    threads
}

/// How a list shows the record at `path`, written last at `written`: none for a subagent's, one
/// started in another folder, or one that cannot be read.
fn summary(
    path: &Path,
    folder: &str,
    written: u64,
    index: &HashMap<String, Indexed>,
) -> Option<Earlier> {
    let (head, tail) = lines::ends(path, LIST_HEAD_BYTES, LIST_TAIL_BYTES).ok()?;
    let mut last_active = None;
    let mut started: Option<(String, String)> = None;
    let mut prompt = None;
    for (index, line) in head.iter().chain(&tail).enumerate() {
        let Ok(record) = serde_json::from_slice::<RecordLine>(line) else {
            continue;
        };
        if let Some(time) = record.timestamp.as_deref().and_then(rfc3339_milliseconds) {
            last_active = Some(last_active.map_or(time, |last: u64| last.max(time)));
        }
        if index >= head.len() {
            continue;
        }
        if record.kind.as_deref() == Some("session_meta") {
            if started.is_none() {
                started = Some(meta(record.payload.as_ref()?)?);
            }
        } else if prompt.is_none() {
            prompt = person_prompt(line);
        }
    }
    let (id, directory) = started?;
    if !identity(&id) || !same_directory(&directory, folder) {
        return None;
    }
    let indexed = index.get(&id);
    let name = indexed
        .and_then(|thread| thread.name.as_deref())
        .and_then(|name| PresentationConversationTitle::from_text(name, None));
    let longer = fs::metadata(path).is_ok_and(|metadata| metadata.len() > LIST_HEAD_BYTES);
    if name.is_none() && prompt.is_none() && longer {
        // A long first instruction can push the person's message past the usual start.
        let (long, _) = lines::ends(path, LONG_HEAD_BYTES, 0).ok()?;
        prompt = long.iter().find_map(|line| person_prompt(line));
    }
    let updated = indexed.and_then(|thread| thread.updated);
    Some(Earlier {
        title: name.or_else(|| first_message(prompt.as_deref())),
        last_active: match (last_active, updated) {
            (Some(read), Some(updated)) => read.max(updated),
            (read, updated) => read.or(updated).unwrap_or(written),
        },
        id,
    })
}

/// A `session_meta` payload's thread and the folder it started in; none for a subagent's thread.
fn meta(payload: &Value) -> Option<(String, String)> {
    let parent = payload
        .get("parent_thread_id")
        .is_some_and(|parent| !parent.is_null());
    let subagent = payload
        .get("source")
        .is_some_and(|source| source.get("subagent").is_some());
    if parent || subagent {
        return None;
    }
    Some((
        payload.get("id")?.as_str()?.to_owned(),
        payload.get("cwd")?.as_str()?.to_owned(),
    ))
}

/// The title the first line of a person's first message gives.
fn first_message(prompt: Option<&str>) -> Option<PresentationConversationTitle> {
    PresentationConversationTitle::from_text(prompt?, Some(MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS))
}

/// The first line of the message a person wrote, when the record line `line` is one and it is more
/// than a slash command: a user message item, or a user message that holds no text Codex put there
/// for the model.
fn person_prompt(line: &[u8]) -> Option<String> {
    let payload = serde_json::from_slice::<RecordLine>(line).ok()?.payload?;
    let texts = |content: Option<&Value>| -> Option<String> {
        Some(
            content?
                .as_array()?
                .iter()
                .map(|part| part.get("text").and_then(Value::as_str).unwrap_or_default())
                .collect::<Vec<_>>()
                .join("\n"),
        )
    };
    let text = match payload.get("item") {
        Some(item) if item.get("type").and_then(Value::as_str) == Some("UserMessage") => {
            texts(item.get("content")).unwrap_or_default()
        }
        _ => {
            let message = payload.get("type").and_then(Value::as_str) == Some("message")
                && payload.get("role").and_then(Value::as_str) == Some("user");
            let text = texts(payload.get("content")).filter(|_| message)?;
            if INJECTED.iter().any(|injected| text.starts_with(injected)) {
                return None;
            }
            text
        }
    };
    let line = text.split('\n').next().unwrap_or_default().trim();
    (!line.is_empty() && !bare_command(&text)).then(|| line.to_owned())
}
