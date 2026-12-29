//! The answers of Agents that write one JSON file of a session anew each time: Grok, which adds up
//! those of each turn, and Cline.

use super::{Answer, Found, Reading, Record, Tokens, Watch, key, lines, millionths};
use crate::times::rfc3339_milliseconds;
use serde::Deserialize;
use std::{
    collections::BTreeMap,
    io,
    path::{Path, PathBuf},
};

/// Grok's unit of cost: so many of it make a millionth of a US dollar.
const TICKS: u64 = 10_000;
const MAXIMUM_NOTE_BYTES: u64 = 4 * 1024 * 1024;

#[derive(Deserialize)]
struct Turns {
    turns: Vec<Turn>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Turn {
    turn_number: u64,
    ended_at: String,
    #[serde(default)]
    model_usage: BTreeMap<String, ModelUsage>,
}

/// What both count alike: the input holds what came from the cache and went there.
#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct ModelUsage {
    input_tokens: u64,
    cached_read_tokens: u64,
    cache_creation_tokens: u64,
    output_tokens: u64,
    reasoning_tokens: u64,
    model_calls: u64,
    cost_usd_ticks: u64,
}

/// What Grok notes of a session beside its counts.
#[derive(Deserialize)]
struct Summary {
    info: Option<Info>,
    generated_title: Option<String>,
}

#[derive(Deserialize)]
struct Info {
    cwd: Option<String>,
}

#[derive(Deserialize)]
struct Messages {
    messages: Vec<Message>,
}

#[derive(Deserialize)]
struct Message {
    id: Option<String>,
    /// Unix milliseconds.
    ts: Option<u64>,
    #[serde(rename = "modelInfo")]
    model: Option<Model>,
    metrics: Option<Metrics>,
}

#[derive(Deserialize)]
struct Model {
    id: String,
}

/// Cline's counts; it leaves what the model wrote for itself out of the output.
#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Metrics {
    input_tokens: u64,
    cache_read_tokens: u64,
    cache_write_tokens: u64,
    output_tokens: u64,
    reasoning_token_count: u64,
    cost: f64,
}

/// What Cline notes of a session beside its messages.
#[derive(Deserialize)]
struct Session {
    cwd: Option<String>,
    metadata: Option<Metadata>,
}

#[derive(Deserialize)]
struct Metadata {
    title: Option<String>,
}

/// The tokens of an answer whose `input` holds what came from the cache and went there.
fn tokens(input: u64, read: u64, written: u64, output: u64, reasoning: u64) -> Tokens {
    let cache_read = read.min(input);
    let cache_write = written.min(input - cache_read);
    Tokens {
        input: input - cache_read - cache_write,
        cache_write,
        cache_write_hour: 0,
        cache_read,
        output,
        reasoning: reasoning.min(output),
    }
}

pub(super) fn grok_places() -> Vec<PathBuf> {
    let configured = std::env::var_os("GROK_HOME").filter(|value| !value.is_empty());
    let home = std::env::home_dir().map(|home| home.join(".grok"));
    let homes = configured.map(PathBuf::from).into_iter().chain(home);
    homes.map(|home| home.join("sessions")).collect()
}

pub(super) fn grok_holds(name: &str) -> bool {
    name == "usage.json"
}

pub(super) fn read_grok(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    if reading.directory.is_none() {
        let session = record.path.parent().and_then(Path::file_name);
        reading.conversation = session.and_then(|name| Some(name.to_str()?.to_owned()));
        let info = summary(&record.path).and_then(|summary| summary.info);
        reading.directory = info.and_then(|info| info.cwd);
    }
    let whole = lines::whole(&record.path, &mut reading.place, watch)?;
    let Turns { turns } = serde_json::from_slice(&whole)?;
    for turn in turns {
        let Some(at) = rfc3339_milliseconds(&turn.ended_at) else {
            continue;
        };
        for (model, usage) in &turn.model_usage {
            let tokens = tokens(
                usage.input_tokens,
                usage.cached_read_tokens,
                usage.cache_creation_tokens,
                usage.output_tokens,
                usage.reasoning_tokens,
            );
            if tokens.total() == 0 {
                continue;
            }
            // A session that branched off another begins with that one's turns.
            let number = turn.turn_number.to_string();
            found(Found::Answer(Answer {
                key: key(&["grok", &turn.ended_at, &number, model]),
                answers: usage.model_calls.max(1),
                tokens,
                cost: Some(usage.cost_usd_ticks / TICKS).filter(|cost| *cost > 0),
                ..Answer::of(at, Some(model))
            }));
        }
    }
    Ok(())
}

pub(super) fn grok_title(path: &Path) -> Option<String> {
    summary(path)?
        .generated_title
        .filter(|title| !title.is_empty())
}

fn summary(path: &Path) -> Option<Summary> {
    let note = lines::bounded(&path.with_file_name("summary.json"), MAXIMUM_NOTE_BYTES).ok()?;
    serde_json::from_slice(&note).ok()
}

pub(super) fn cline_places() -> Vec<PathBuf> {
    let configured = |name| std::env::var_os(name).filter(|value| !value.is_empty());
    let home = std::env::home_dir().map(|home| home.join(".cline"));
    let folder = configured("CLINE_DIR").map(PathBuf::from).or(home);
    let data = configured("CLINE_DATA_DIR").map(PathBuf::from);
    let data = data.or(folder.map(|folder| folder.join("data")));
    data.map(|data| data.join("sessions")).into_iter().collect()
}

pub(super) fn cline_holds(name: &str) -> bool {
    name.ends_with(".messages.json")
}

pub(super) fn read_cline(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    if reading.directory.is_none() {
        let name = record.path.file_name().and_then(|name| name.to_str());
        let id = name.and_then(|name| name.strip_suffix(".messages.json"));
        reading.conversation = id.map(str::to_owned);
        reading.directory = session(&record.path).and_then(|session| session.cwd);
    }
    let whole = lines::whole(&record.path, &mut reading.place, watch)?;
    let Messages { messages } = serde_json::from_slice(&whole)?;
    for message in messages {
        let (Some(id), Some(at), Some(metrics)) = (message.id, message.ts, message.metrics) else {
            continue;
        };
        let tokens = tokens(
            metrics.input_tokens,
            metrics.cache_read_tokens,
            metrics.cache_write_tokens,
            metrics
                .output_tokens
                .saturating_add(metrics.reasoning_token_count),
            metrics.reasoning_token_count,
        );
        if tokens.total() > 0 {
            found(Found::Answer(Answer {
                key: key(&["cline", &id, &at.to_string()]),
                tokens,
                cost: millionths(metrics.cost),
                ..Answer::of(at, message.model.as_ref().map(|model| model.id.as_str()))
            }));
        }
    }
    Ok(())
}

pub(super) fn cline_title(path: &Path) -> Option<String> {
    session(path)?
        .metadata?
        .title
        .filter(|title| !title.is_empty())
}

fn session(path: &Path) -> Option<Session> {
    let name = path.file_name()?.to_str()?.strip_suffix(".messages.json")?;
    let note = path.with_file_name(format!("{name}.json"));
    serde_json::from_slice(&lines::bounded(&note, MAXIMUM_NOTE_BYTES).ok()?).ok()
}
