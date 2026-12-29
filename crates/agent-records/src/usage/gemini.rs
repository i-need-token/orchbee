//! The answers of Gemini CLI, and of Qwen Code, which began as a branch of it: one JSON Lines file
//! for each session below the folder of its project. Gemini CLI writes a message anew as it grows,
//! under the same id.

use super::{Answer, Found, Reading, Record, Tokens, Watch, key, lines};
use crate::times::rfc3339_milliseconds;
use serde::Deserialize;
use std::{io, path::PathBuf};

/// Names the folder a project's sessions were started in, beside them.
const PROJECT_FILE: &str = ".project_root";
const MAXIMUM_PROJECT_BYTES: u64 = 8 * 1024;

#[derive(Deserialize)]
struct Header {
    #[serde(rename = "sessionId")]
    session: String,
}

#[derive(Deserialize)]
struct Message {
    #[serde(rename = "type")]
    kind: String,
    id: String,
    timestamp: String,
    model: Option<String>,
    tokens: Counts,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Counts {
    /// What was read, from the cache or not.
    input: u64,
    cached: u64,
    /// What the results of the provider's own tools added.
    tool: u64,
    output: u64,
    thoughts: u64,
}

#[derive(Deserialize)]
struct QwenMessage {
    #[serde(rename = "type")]
    kind: String,
    uuid: String,
    timestamp: String,
    cwd: Option<String>,
    model: Option<String>,
    #[serde(rename = "usageMetadata")]
    counts: QwenCounts,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct QwenCounts {
    prompt_token_count: u64,
    cached_content_token_count: u64,
    thoughts_token_count: u64,
    total_token_count: u64,
}

pub(super) fn places() -> Vec<PathBuf> {
    let configured = std::env::var_os("GEMINI_CLI_HOME").filter(|value| !value.is_empty());
    let homes = configured.map(PathBuf::from).into_iter();
    homes
        .chain(std::env::home_dir())
        .map(|home| home.join(".gemini").join("tmp"))
        .collect()
}

pub(super) fn holds(name: &str) -> bool {
    name.starts_with("session-") && name.ends_with(".jsonl")
}

pub(super) fn read(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    if reading.directory.is_none()
        && let [_project, _chats, below @ ..] = lines::below(&record.path, "tmp").as_slice()
        && let Some(project) = record.path.ancestors().nth(below.len() + 1)
    {
        // A sub-agent's session lies in a folder named by the session that started it.
        if let [parent, _own, ..] = below {
            reading.conversation = Some((*parent).to_owned());
            reading.subagent = true;
        }
        let folder = lines::bounded(&project.join(PROJECT_FILE), MAXIMUM_PROJECT_BYTES).ok();
        reading.directory = folder.and_then(|folder| {
            let folder = String::from_utf8(folder).ok()?;
            Some(folder.trim().to_owned()).filter(|folder| !folder.is_empty())
        });
    }
    let Reading {
        place,
        conversation,
        ..
    } = reading;
    lines::read(&record.path, place, watch, |line| {
        if conversation.is_none() {
            let header = lines::parsed::<Header>(line, &[r#""sessionId""#]);
            *conversation = header.map(|header| header.session);
        }
        let Some(message) = lines::parsed::<Message>(line, &[r#""tokens""#]) else {
            return;
        };
        let Some(at) = rfc3339_milliseconds(&message.timestamp) else {
            return;
        };
        let counts = message.tokens;
        let tokens = Tokens {
            input: counts.input.saturating_sub(counts.cached) + counts.tool,
            cache_read: counts.cached,
            output: counts.output.saturating_add(counts.thoughts),
            reasoning: counts.thoughts,
            ..Tokens::default()
        };
        if message.kind == "gemini" && tokens.total() > 0 {
            found(Found::Answer(Answer {
                key: key(&[&message.id]),
                tokens,
                ..Answer::of(at, message.model.as_deref())
            }));
        }
    })
}

pub(super) fn qwen_places() -> Vec<PathBuf> {
    let home = std::env::home_dir();
    let projects = home.map(|home| home.join(".qwen").join("projects"));
    projects.into_iter().collect()
}

pub(super) fn read_qwen(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    if reading.conversation.is_none()
        && let [_project, _chats, session, below @ ..] =
            lines::below(&record.path, "projects").as_slice()
    {
        let session = session.strip_suffix(".jsonl").unwrap_or(session);
        reading.conversation = Some(session.to_owned());
        reading.subagent = !below.is_empty();
    }
    let Reading {
        place, directory, ..
    } = reading;
    lines::read(&record.path, place, watch, |line| {
        let Some(message) = lines::parsed::<QwenMessage>(line, &[r#""usageMetadata""#]) else {
            return;
        };
        let Some(at) = rfc3339_milliseconds(&message.timestamp) else {
            return;
        };
        if directory.is_none() {
            *directory = message.cwd;
        }
        let counts = message.counts;
        let cached = counts
            .cached_content_token_count
            .min(counts.prompt_token_count);
        // Whether the answer's count holds the thoughts depends on the provider; the total does.
        let output = counts
            .total_token_count
            .saturating_sub(counts.prompt_token_count);
        let tokens = Tokens {
            input: counts.prompt_token_count - cached,
            cache_read: cached,
            output,
            reasoning: counts.thoughts_token_count.min(output),
            ..Tokens::default()
        };
        if message.kind == "assistant" && tokens.total() > 0 {
            found(Found::Answer(Answer {
                key: key(&[&message.uuid]),
                tokens,
                ..Answer::of(at, message.model.as_deref())
            }));
        }
    })
}
