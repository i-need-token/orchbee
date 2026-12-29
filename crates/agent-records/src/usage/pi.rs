//! The answers of Pi and of OMP, which keeps its sessions the same way: below `sessions/`, a folder
//! for each folder worked in, holds `<time>_<session>.jsonl`, and OMP's sub-agents write into a
//! folder of the session's name beside it. An entry that a model was asked for has its usage, also
//! one outside of the conversation, such as for a title or a summary. A session that branched off
//! another begins with that one's entries, under their ids and times.
//!
//! Both note what each answer cost at the prices and the service of that moment.

use super::{Answer, Found, Reading, Record, Tokens, Watch, key, lines, millionths};
use crate::times::rfc3339_milliseconds;
use serde::Deserialize;
use std::{
    io,
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
struct Entry {
    #[serde(rename = "type")]
    kind: String,
    id: Option<String>,
    timestamp: Option<String>,
    cwd: Option<String>,
    message: Option<Asked>,
    #[serde(flatten)]
    own: Asked,
}

/// What a model was asked for, in an entry or in the message it holds.
#[derive(Deserialize)]
struct Asked {
    model: Option<String>,
    usage: Option<Usage>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Usage {
    input: u64,
    output: u64,
    cache_read: u64,
    cache_write: u64,
    /// The part of `cache_write` kept for an hour, as Pi writes it.
    #[serde(rename = "cacheWrite1h")]
    cache_write_hour: Option<u64>,
    /// The same, as OMP writes it.
    cttl: Option<Kept>,
    reasoning: Option<u64>,
    reasoning_tokens: Option<u64>,
    cost: Option<Cost>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Kept {
    ephemeral1h: u64,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Cost {
    total: f64,
}

impl Usage {
    fn tokens(&self) -> Tokens {
        let kept = self.cttl.as_ref().map(|kept| kept.ephemeral1h);
        let hour = self.cache_write_hour.or(kept).unwrap_or(0);
        let hour = hour.min(self.cache_write);
        let reasoning = self.reasoning.or(self.reasoning_tokens).unwrap_or(0);
        Tokens {
            input: self.input,
            cache_write: self.cache_write - hour,
            cache_write_hour: hour,
            cache_read: self.cache_read,
            output: self.output,
            reasoning: reasoning.min(self.output),
        }
    }
}

/// The folder of sessions in the folder `name` of the person's home.
pub(super) fn places(name: &str) -> Vec<PathBuf> {
    let home = std::env::home_dir();
    home.map(|home| home.join(name).join("agent").join("sessions"))
        .into_iter()
        .collect()
}

pub(super) fn read(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    let Reading {
        place,
        conversation,
        directory,
        subagent,
        ..
    } = reading;
    if conversation.is_none()
        && let [_folder, session, below @ ..] = lines::below(&record.path, "sessions").as_slice()
    {
        let session = session.strip_suffix(".jsonl").unwrap_or(session);
        let id = session.split_once('_').map_or(session, |(_, id)| id);
        *conversation = Some(id.to_owned());
        *subagent = !below.is_empty();
    }
    lines::read(&record.path, place, watch, |line| {
        if directory.is_none()
            && let Some(entry) = lines::parsed::<Entry>(line, &[r#""session""#, r#""cwd""#])
            && entry.kind == "session"
        {
            *directory = entry.cwd;
            return;
        }
        let Some(entry) = lines::parsed::<Entry>(line, &[r#""usage""#]) else {
            return;
        };
        let asked = match entry.message {
            Some(message) if message.usage.is_some() => message,
            _ => entry.own,
        };
        let (Some(id), Some(time), Some(usage)) = (entry.id, entry.timestamp, asked.usage) else {
            return;
        };
        let (Some(at), tokens) = (rfc3339_milliseconds(&time), usage.tokens()) else {
            return;
        };
        if tokens.total() > 0 {
            found(Found::Answer(Answer {
                key: key(&[&id, &time]),
                tokens,
                cost: usage.cost.and_then(|cost| millionths(cost.total)),
                ..Answer::of(at, asked.model.as_deref())
            }));
        }
    })
}

/// The title a session has, from its lines that name one; the last of them counts.
pub(super) fn title(path: &Path) -> Option<String> {
    #[derive(Deserialize)]
    struct Titled {
        #[serde(rename = "type")]
        kind: String,
        title: Option<String>,
        /// What a person named the session in Pi.
        name: Option<String>,
    }
    let mut title = None;
    let kinds = ["session", "title", "title_change", "session_info"];
    lines::read(
        path,
        &mut lines::Place::default(),
        &Watch::default(),
        |line| {
            // The lines that name a session are short; those of a conversation are long.
            if line.len() > 8_192 || !kinds.iter().any(|kind| line.contains(kind)) {
                return;
            }
            if let Ok(entry) = serde_json::from_str::<Titled>(line)
                && kinds.contains(&entry.kind.as_str())
            {
                title = entry.title.or(entry.name).or(title.take());
            }
        },
    )
    .ok()?;
    title.filter(|title| !title.is_empty())
}
