//! GitHub Copilot CLI's answers, from the events of its sessions in
//! `session-state/<session>/events.jsonl`. What it calls their cost is a share of the plan's
//! requests, not money.

use super::{Answer, Found, Reading, Record, Tokens, Watch, key, lines};
use crate::times::rfc3339_milliseconds;
use serde::Deserialize;
use std::{io, path::PathBuf};

#[derive(Deserialize)]
struct Event {
    #[serde(rename = "type")]
    kind: String,
    id: String,
    timestamp: String,
    data: Data,
}

#[derive(Deserialize)]
struct Data {
    context: Option<Context>,
    usage: Option<Usage>,
}

#[derive(Deserialize)]
struct Context {
    cwd: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Usage {
    model: Option<String>,
    /// What was read, from the cache or into it or neither.
    input_tokens: u64,
    cache_read_tokens: u64,
    cache_write_tokens: u64,
    output_tokens: u64,
    reasoning_tokens: u64,
    api_call_id: Option<String>,
}

pub(super) fn places() -> Vec<PathBuf> {
    let configured = std::env::var_os("COPILOT_HOME").filter(|value| !value.is_empty());
    let home = std::env::home_dir().map(|home| home.join(".copilot"));
    let homes = configured.map(PathBuf::from).into_iter().chain(home);
    homes.map(|home| home.join("session-state")).collect()
}

pub(super) fn holds(name: &str) -> bool {
    name == "events.jsonl"
}

pub(super) fn read(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    if reading.conversation.is_none() {
        let below = lines::below(&record.path, "session-state");
        reading.conversation = below.first().map(|&session| session.to_owned());
    }
    let Reading {
        place, directory, ..
    } = reading;
    lines::read(&record.path, place, watch, |line| {
        if directory.is_none()
            && let Some(event) = lines::parsed::<Event>(line, &[r#""session.start""#, r#""cwd""#])
        {
            *directory = event.data.context.and_then(|context| context.cwd);
            return;
        }
        let Some(event) = lines::parsed::<Event>(line, &[r#""session.usage_record""#]) else {
            return;
        };
        let (Some(at), Some(usage)) = (rfc3339_milliseconds(&event.timestamp), event.data.usage)
        else {
            return;
        };
        let cache_read = usage.cache_read_tokens.min(usage.input_tokens);
        let cache_write = usage
            .cache_write_tokens
            .min(usage.input_tokens - cache_read);
        let tokens = Tokens {
            input: usage.input_tokens - cache_read - cache_write,
            cache_write,
            cache_write_hour: 0,
            cache_read,
            output: usage.output_tokens,
            reasoning: usage.reasoning_tokens.min(usage.output_tokens),
        };
        if event.kind == "session.usage_record" && tokens.total() > 0 {
            found(Found::Answer(Answer {
                key: key(&[usage.api_call_id.as_ref().unwrap_or(&event.id)]),
                tokens,
                ..Answer::of(at, usage.model.as_deref())
            }));
        }
    })
}
