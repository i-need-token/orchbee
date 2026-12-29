//! Claude Code's answers, from the transcripts below `projects/` of its configuration folders. An
//! answer stands on one line for each block it wrote, every line with the usage of the whole
//! answer. `<project>/<conversation>.jsonl` is a conversation; what lies deeper, below
//! `<project>/<conversation>/`, a sub-agent of it wrote.
//!
//! Claude Code copies answers: a side question starts with those of its conversation under other
//! request ids, a fork with those of the conversation it left, and a compacted conversation with
//! its last one, whose counts are then zero.
//!
//! A conversation says before each turn which account it is signed in to. The transcripts of its
//! sub-agents do not.

use super::{
    Answer, Found, Layout, Limits, MAXIMUM_ENTRIES, Reading, Speed, Tokens, Watch, Window,
    json_lines, key, lines,
};
use crate::{claude::roots, times::rfc3339_milliseconds};
use serde::Deserialize;
use std::{
    borrow::Cow,
    collections::HashMap,
    io,
    path::{Path, PathBuf},
};

/// What Claude Code names as the model of a message it wrote itself, such as an error.
const NO_MODEL: &str = "<synthetic>";
/// What the usage of a line leaves out, by its type: the answer of an advisor and a summary of
/// what came before.
const APART: [&str; 2] = ["advisor_message", "compaction"];
/// The type of the answer of a model that took over after a safety check had stopped another. The
/// attempts of the one that was stopped then stand beside it as [`ATTEMPT`]s.
const TOOK_OVER: &str = "fallback_message";
const ATTEMPT: &str = "message";
/// A line that says whose the turn is has fewer bytes than this, and most others have more.
const MAXIMUM_OWNER_BYTES: usize = 1_024;

#[derive(Deserialize)]
struct Line<'a> {
    #[serde(borrow, rename = "type")]
    kind: Cow<'a, str>,
    #[serde(borrow)]
    timestamp: Cow<'a, str>,
    #[serde(borrow)]
    uuid: Option<Cow<'a, str>>,
    #[serde(borrow, rename = "forkedFrom")]
    forked_from: Option<Fork<'a>>,
    #[serde(borrow)]
    cwd: Option<Cow<'a, str>>,
    #[serde(borrow)]
    message: Message<'a>,
}

#[derive(Deserialize)]
struct Fork<'a> {
    #[serde(borrow, rename = "sessionId")]
    conversation: Option<Cow<'a, str>>,
}

#[derive(Deserialize)]
struct Message<'a> {
    #[serde(borrow)]
    id: Option<Cow<'a, str>>,
    #[serde(borrow)]
    model: Cow<'a, str>,
    #[serde(borrow)]
    usage: Usage<'a>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Usage<'a> {
    input_tokens: u64,
    output_tokens: u64,
    cache_read_input_tokens: u64,
    cache_creation_input_tokens: Option<u64>,
    cache_creation: Option<CacheCreation>,
    output_tokens_details: Option<OutputDetails>,
    server_tool_use: Option<ServerTools>,
    #[serde(borrow)]
    speed: Option<Cow<'a, str>>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct CacheCreation {
    ephemeral_5m_input_tokens: u64,
    ephemeral_1h_input_tokens: u64,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct OutputDetails {
    thinking_tokens: u64,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct ServerTools {
    web_search_requests: u64,
}

impl Usage<'_> {
    /// The tokens by kind. The count of what went to the cache decides; how long it stays there
    /// only says how that count splits.
    fn tokens(&self) -> Tokens {
        let split = self.cache_creation.as_ref();
        let hour = split.map_or(0, |split| split.ephemeral_1h_input_tokens);
        let written = self.cache_creation_input_tokens.unwrap_or_else(|| {
            split.map_or(0, |split| {
                split.ephemeral_5m_input_tokens.saturating_add(hour)
            })
        });
        let hour = hour.min(written);
        let details = self.output_tokens_details.as_ref();
        Tokens {
            input: self.input_tokens,
            cache_write: written - hour,
            cache_write_hour: hour,
            cache_read: self.cache_read_input_tokens,
            output: self.output_tokens,
            reasoning: details.map_or(0, |details| details.thinking_tokens.min(self.output_tokens)),
        }
    }
}

/// A line read once more for the answers its own usage leaves out.
#[derive(Deserialize)]
struct Detailed<'a> {
    #[serde(borrow)]
    message: DetailedMessage<'a>,
}

#[derive(Deserialize)]
struct DetailedMessage<'a> {
    #[serde(borrow)]
    usage: Iterations<'a>,
}

#[derive(Deserialize)]
struct Iterations<'a> {
    #[serde(borrow)]
    iterations: Vec<Iteration<'a>>,
}

#[derive(Deserialize)]
struct Iteration<'a> {
    #[serde(borrow, rename = "type")]
    kind: Cow<'a, str>,
    #[serde(borrow)]
    model: Option<Cow<'a, str>>,
    #[serde(borrow, flatten)]
    usage: Usage<'a>,
}

/// Whose the turn after this line is.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Owner {
    #[serde(rename = "type")]
    kind: String,
    account_uuid: String,
    #[serde(default)]
    organization_uuid: String,
}

/// What a line says of a request that was refused because a limit was reached.
#[derive(Deserialize)]
struct Refused<'a> {
    #[serde(borrow, rename = "quotaLimits")]
    limit: Reached<'a>,
}

#[derive(Deserialize)]
struct Reached<'a> {
    #[serde(borrow)]
    status: Cow<'a, str>,
    #[serde(borrow, rename = "rateLimitType")]
    kind: Cow<'a, str>,
    /// Unix seconds.
    #[serde(rename = "resetsAt")]
    resets_at: u64,
}

/// The transcripts in each configuration folder Claude Code may use. Beside those of its
/// sub-agents it keeps long results of tools in a conversation's folder.
pub(super) fn layout() -> Layout {
    let home = std::env::home_dir();
    let configuration = home
        .as_ref()
        .map(|home| home.join(".config").join("claude"));
    let roots = home.as_deref().map(roots).unwrap_or_default();
    let roots = roots.into_iter().chain(configuration);
    Layout {
        places: roots.map(|root| root.join("projects")).collect(),
        enters: |depth, name| depth != 2 || name == "subagents",
        holds: json_lines,
    }
}

/// Which of `homes` each conversation ran in, by its id, as far as they show it: the transcripts of
/// several may lie in one folder, but each keeps something of its own of every conversation. One
/// that ran in several has none. Claude Code deletes these folders after some weeks.
pub(super) fn owners(homes: &[PathBuf]) -> HashMap<String, Option<usize>> {
    let mut owners = HashMap::new();
    for (index, home) in homes.iter().enumerate() {
        for kept in ["session-env", "file-history"] {
            let folder = std::fs::read_dir(home.join(kept));
            for entry in folder.into_iter().flatten().take(MAXIMUM_ENTRIES).flatten() {
                let Ok(conversation) = entry.file_name().into_string() else {
                    continue;
                };
                let owner = owners.entry(conversation).or_insert(Some(index));
                *owner = owner.filter(|known| *known == index);
            }
        }
    }
    owners
}

/// The conversation `path` belongs to and whether a sub-agent of it wrote it.
pub(super) fn conversation(path: &Path) -> Option<(&str, bool)> {
    match *lines::below(path, "projects") {
        [_project, name] => Some((name.strip_suffix(".jsonl")?, false)),
        [_project, conversation, ..] => Some((conversation, true)),
        _ => None,
    }
}

pub(super) fn read(
    path: &Path,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    if reading.conversation.is_none()
        && let Some((conversation, subagent)) = conversation(path)
    {
        reading.conversation = Some(conversation.to_owned());
        reading.subagent = subagent;
    }
    let Reading {
        place,
        conversation,
        directory,
        account,
        ..
    } = reading;
    lines::read(path, place, watch, |text| {
        if let Some(owner) = owner(text) {
            if account.replace(owner) != Some(owner) {
                found(Found::Account(owner));
            }
            return;
        }
        // Lines of other types carry a sub-agent's usage a second time, so the type decides.
        if !text.contains(r#""usage""#) || !text.contains(r#""assistant""#) {
            return;
        }
        let Ok(line) = serde_json::from_str::<Line<'_>>(text) else {
            return;
        };
        let Line { message, .. } = &line;
        let Some(at) = rfc3339_milliseconds(&line.timestamp) else {
            return;
        };
        if line.kind != "assistant" {
            return;
        }
        if message.model == NO_MODEL {
            if let Some(limits) = reached(text, at) {
                found(Found::Limits(limits));
            }
            return;
        }
        let tokens = message.usage.tokens();
        if tokens.total() == 0 {
            return;
        }
        let left = line.forked_from.as_ref();
        let left = left.and_then(|fork| fork.conversation.as_deref());
        if left.is_some() && left != conversation.as_deref() {
            return;
        }
        if directory.is_none() {
            *directory = line.cwd.as_deref().map(str::to_owned);
        }
        // What the model read tells the answers of a gateway apart that names them all alike.
        let id = match message.id.as_deref() {
            Some(id) => [id, &tokens.prompt().to_string()].join(" "),
            None => [line.uuid.as_deref().unwrap_or_default(), &line.timestamp].join(" "),
        };
        let tools = message.usage.server_tool_use.as_ref();
        found(Found::Answer(Answer {
            key: key(&[&id]),
            speed: speed(&message.usage),
            tokens,
            searches: tools.map_or(0, |tools| tools.web_search_requests),
            ..Answer::of(at, Some(&message.model))
        }));
        let more = [APART[0], APART[1], TOOK_OVER];
        if more.iter().any(|kind| text.contains(kind)) {
            beside(text, &id, at, &message.model, &mut found);
        }
    })
}

/// The account that the last turn of the conversation at `path` belongs to, when the record says so
/// after the first `from` bytes, and where the lines read end.
pub(super) fn last_owner(path: &Path, from: u64) -> io::Result<(Option<u64>, u64)> {
    let mut last = None;
    let mut place = lines::Place::midst(from);
    lines::read(path, &mut place, &Watch::default(), |text| {
        last = owner(text).or(last);
    })?;
    Ok((last, place.offset))
}

/// The key of the account that `text` says the turn after it belongs to. One person's account has a
/// limit of its own in each organization.
fn owner(text: &str) -> Option<u64> {
    const KIND: &str = "session-owner";
    if text.len() > MAXIMUM_OWNER_BYTES {
        return None;
    }
    let owner = lines::parsed::<Owner>(text, &[KIND])?;
    let parts = [KIND, &owner.account_uuid, &owner.organization_uuid];
    (owner.kind == KIND).then(|| key(&parts))
}

fn speed(usage: &Usage<'_>) -> Speed {
    match usage.speed.as_deref() {
        Some("fast") => Speed::Fast,
        _ => Speed::Standard,
    }
}

/// How long the window that Claude Code calls `kind` lasts, when it holds for all models.
pub(super) fn window_minutes(kind: &str) -> Option<u32> {
    match kind {
        "five_hour" => Some(5 * 60),
        "seven_day" => Some(7 * 24 * 60),
        _ => None,
    }
}

/// The limit that `text`, written at `at`, says is reached, when it holds for all models.
fn reached(text: &str, at: u64) -> Option<Limits> {
    let Refused { limit } = serde_json::from_str(text).ok()?;
    let minutes = window_minutes(&limit.kind)?;
    (limit.status == "rejected").then(|| Limits {
        id: limit.kind.into_owned(),
        models: None,
        plan: None,
        at,
        refused: true,
        windows: vec![Window {
            minutes: Some(minutes),
            used: 10_000,
            resets_at: Some(limit.resets_at.saturating_mul(1_000)),
        }],
    })
}

/// Gives the answers that `text` holds beside the answer `id` of `model`.
fn beside(text: &str, id: &str, at: u64, model: &str, found: &mut impl FnMut(Found<'_>)) {
    let Ok(line) = serde_json::from_str::<Detailed<'_>>(text) else {
        return;
    };
    let iterations = &line.message.usage.iterations;
    let took_over = iterations
        .iter()
        .any(|iteration| iteration.kind == TOOK_OVER);
    for (index, iteration) in iterations.iter().enumerate() {
        let kind = &*iteration.kind;
        let apart = APART.contains(&kind) || took_over && kind == ATTEMPT;
        let tokens = iteration.usage.tokens();
        if apart && tokens.total() > 0 {
            found(Found::Answer(Answer {
                key: key(&[id, kind, &index.to_string()]),
                speed: speed(&iteration.usage),
                tokens,
                ..Answer::of(at, Some(iteration.model.as_deref().unwrap_or(model)))
            }));
        }
    }
}
