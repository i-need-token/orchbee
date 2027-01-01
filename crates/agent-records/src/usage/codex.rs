//! Codex's answers, from the rollouts below `sessions/` and `archived_sessions/` of its home. One
//! `token_usage_record` line stands for each answer, under the id its provider gave it, and a
//! `token_count` event after it tells of it once more. A thread that branched off another begins
//! with that one's lines. Codex packs a rollout once it is some days old.
//!
//! Older releases wrote no record. There an answer is an event whose running total moved, and the
//! numbers of the event are the only thing that is the same in a repeat of it. Either way the
//! event says how much of the account's allowances was used.
//!
//! What a thread may do without asking the person another model reviews, whose answers stand in the
//! rollout of that thread as events of their own.

use super::{Answer, Found, Limits, Reading, Speed, Tokens, Watch, Window, key, lines};
use crate::times::rfc3339_milliseconds;
use serde::{Deserialize, Serialize};
use std::{
    borrow::Cow,
    io,
    path::{Path, PathBuf},
};

/// How far into a line its type stands, after its time and number.
const HEAD_BYTES: usize = 160;
/// The oldest minor release known to record each answer.
const RECORDS_SINCE: u32 = 153;
/// The records that wait for the event that repeats them.
const MAXIMUM_WAITING: usize = 8;

/// What the lines read so far say of the next answer.
#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(default)]
pub(super) struct Turn {
    /// The model the current turn asks.
    #[serde(skip_serializing_if = "Option::is_none")]
    model: Option<String>,
    /// The service it asks for.
    #[serde(skip_serializing_if = "Speed::is_standard")]
    speed: Speed,
    /// Whether the release that began the rollout records each answer.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    records: bool,
    /// The thread's own id when it branched off another.
    #[serde(skip_serializing_if = "Option::is_none")]
    branch: Option<String>,
    /// The running total of the last event.
    #[serde(skip_serializing_if = "is_zero")]
    total: u64,
    /// The numbers of the records no event has repeated yet.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    waiting: Vec<u64>,
    /// What the thread was told last of each allowance.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    told: Vec<Told>,
}

/// The last word on one allowance. A thread repeats it with every event, also long after another has
/// used more, so what it says is as old as the first time.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(default)]
struct Told {
    /// Keys for the allowance and for what was said of it.
    allowance: u64,
    word: u64,
    /// When it was first said, in Unix milliseconds.
    at: u64,
}

#[expect(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde passes the field by reference"
)]
const fn is_zero(value: &u64) -> bool {
    *value == 0
}

#[derive(Deserialize)]
struct Line<'a, T> {
    #[serde(borrow)]
    timestamp: Cow<'a, str>,
    payload: T,
}

#[derive(Deserialize)]
struct Thread<'a> {
    #[serde(borrow)]
    id: Cow<'a, str>,
    /// The thread a person started, at the top of those that started this one.
    #[serde(borrow, default)]
    session_id: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    forked_from_id: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    thread_source: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    cwd: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    cli_version: Option<Cow<'a, str>>,
}

#[derive(Deserialize)]
struct Context<'a> {
    #[serde(borrow, default)]
    model: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    service_tier: Option<Cow<'a, str>>,
}

#[derive(Deserialize)]
struct Settings<'a> {
    #[serde(borrow)]
    thread_settings: Context<'a>,
}

#[derive(Deserialize)]
struct Recorded<'a> {
    #[serde(borrow)]
    response_id: Cow<'a, str>,
    #[serde(borrow, default)]
    thread_id: Option<Cow<'a, str>>,
    #[serde(borrow, default)]
    model: Option<Cow<'a, str>>,
    usage: Usage,
}

/// An answer of the model that reviews what a thread is about to do. A reviewer that keeps a
/// rollout of its own records it there under the same id.
#[derive(Deserialize)]
struct Reviewed<'a> {
    #[serde(borrow)]
    response_id: Cow<'a, str>,
    #[serde(borrow)]
    guardian: Context<'a>,
    token_usage: Usage,
}

#[derive(Deserialize)]
struct Counted<'a> {
    info: Option<Totals>,
    #[serde(borrow, default)]
    rate_limits: Option<RateLimits<'a>>,
}

#[derive(Deserialize)]
struct Totals {
    total_token_usage: Usage,
    last_token_usage: Usage,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Usage {
    input_tokens: u64,
    cached_input_tokens: u64,
    cache_write_input_tokens: u64,
    output_tokens: u64,
    reasoning_output_tokens: u64,
    total_tokens: u64,
}

impl Usage {
    /// The tokens by kind: what came from the cache and went there is a part of the input.
    fn tokens(&self) -> Tokens {
        let cache_read = self.cached_input_tokens.min(self.input_tokens);
        let rest = self.input_tokens - cache_read;
        let cache_write = self.cache_write_input_tokens.min(rest);
        Tokens {
            input: rest - cache_write,
            cache_write,
            cache_write_hour: 0,
            cache_read,
            output: self.output_tokens,
            reasoning: self.reasoning_output_tokens.min(self.output_tokens),
        }
    }

    /// A key for the numbers.
    fn numbers(&self) -> u64 {
        let numbers = [
            self.input_tokens,
            self.cached_input_tokens,
            self.output_tokens,
            self.total_tokens,
        ];
        lines::hash(numbers.map(u64::to_le_bytes).as_flattened())
    }
}

/// One allowance, by the names of the rollouts and by those of Codex's answer to another program.
#[derive(Deserialize)]
pub(super) struct RateLimits<'a> {
    #[serde(alias = "limitId", borrow, default)]
    limit_id: Option<Cow<'a, str>>,
    /// The models the allowance is for, when it is not the account's main one.
    #[serde(alias = "limitName", borrow, default)]
    limit_name: Option<Cow<'a, str>>,
    #[serde(default)]
    primary: Option<RateWindow>,
    #[serde(default)]
    secondary: Option<RateWindow>,
    #[serde(alias = "planType", borrow, default)]
    plan_type: Option<Cow<'a, str>>,
}

#[derive(Deserialize)]
struct RateWindow {
    #[serde(alias = "usedPercent")]
    used_percent: f64,
    #[serde(alias = "windowDurationMins", default)]
    window_minutes: Option<u32>,
    /// Unix seconds.
    #[serde(alias = "resetsAt", default)]
    resets_at: Option<u64>,
}

impl RateLimits<'_> {
    /// The limits as told at `at`, unless they say nothing.
    pub(super) fn told(self, at: u64) -> Option<Limits> {
        let windows: Vec<Window> = [self.primary, self.secondary]
            .into_iter()
            .flatten()
            .map(|window| Window {
                minutes: window.window_minutes,
                used: Window::hundredths(window.used_percent),
                resets_at: window.resets_at.map(|at| at.saturating_mul(1_000)),
            })
            .collect();
        (!windows.is_empty()).then(|| Limits {
            id: self.limit_id.map_or_else(String::new, Cow::into_owned),
            models: self.limit_name.map(Cow::into_owned),
            plan: self
                .plan_type
                .as_deref()
                .and_then(plan_name)
                .map(str::to_owned),
            at,
            refused: false,
            windows,
        })
    }
}

/// What Codex calls the plan `recorded` to people, as in its `/status`
/// (`codex-rs/tui/src/subscription.rs`): its records have other names for some, such as `team` for
/// Business and `business` for Enterprise. None for a plan that it does not know either.
fn plan_name(recorded: &str) -> Option<&str> {
    match recorded {
        "unknown" => None,
        "prolite" => Some("Pro 100"),
        "pro" => Some("Pro 200"),
        "promax" => Some("Pro 500"),
        "team" | "self_serve_business_usage_based" => Some("Business"),
        "self_serve_business_prolite" => Some("Business Premium"),
        "business"
        | "ent26"
        | "enterprise_cbp_usage_based"
        | "finserv"
        | "hc_consumption"
        | "law" => Some("Enterprise"),
        "enterprise_cbp_automation" => Some("Enterprise (Automation)"),
        "edu_plus" => Some("Edu Plus"),
        "edu_pro" => Some("Edu Pro"),
        "sci" => Some("Academic Researchers"),
        "sci_plus" => Some("Academic Researchers Plus"),
        // Free, Go, Plus, Enterprise and Edu.
        named => Some(named),
    }
}

/// The folders of rollouts in the home `CODEX_HOME` names, the default `~/.codex`, and each
/// `~/.codex*` folder, as a person keeps for another account.
pub(super) fn places() -> Vec<PathBuf> {
    let configured = std::env::var_os("CODEX_HOME").filter(|value| !value.is_empty());
    let listing = std::env::home_dir().and_then(|home| std::fs::read_dir(home).ok());
    let mut homes: Vec<PathBuf> = listing
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| {
            let name = entry.file_name();
            name.to_str().is_some_and(|name| name.starts_with(".codex"))
        })
        .map(|entry| entry.path())
        .collect();
    homes.sort();
    configured
        .map(PathBuf::from)
        .into_iter()
        .chain(homes)
        .flat_map(|home| [home.join("sessions"), home.join("archived_sessions")])
        .collect()
}

pub(super) fn holds(name: &str) -> bool {
    name.starts_with("rollout-") && (name.ends_with(".jsonl") || name.ends_with(".jsonl.zst"))
}

/// The type of `line` and, for an event, the event's.
fn kind(line: &str) -> Option<(&str, &str)> {
    let mut end = HEAD_BYTES.min(line.len());
    while !line.is_char_boundary(end) {
        end -= 1;
    }
    let mut types = line[..end].split(r#""type""#).skip(1).map(|rest| {
        let value = rest.trim_start_matches([':', ' ']);
        value.trim_start_matches('"').split('"').next()
    });
    Some((types.next()??, types.next().flatten().unwrap_or_default()))
}

fn payload<'a, T: Deserialize<'a>>(line: &'a str) -> Option<Line<'a, T>> {
    serde_json::from_str(line).ok()
}

/// A key for what `limits` say, whenever they do.
fn word(limits: &Limits) -> u64 {
    let windows = limits.windows.iter().flat_map(|window| {
        let resets_at = window.resets_at.unwrap_or_default();
        let minutes = window.minutes.unwrap_or_default();
        [minutes.into(), window.used.into(), resets_at]
    });
    let numbers: Vec<[u8; 8]> = windows.map(u64::to_le_bytes).collect();
    let plan = limits.plan.as_deref().unwrap_or_default().as_bytes();
    lines::hash(numbers.as_flattened().iter().chain(plan))
}

/// Whether the release `version` records each answer.
fn records(version: &str) -> bool {
    let mut parts = version.split('.').map(str::parse::<u32>);
    match (parts.next(), parts.next()) {
        (Some(Ok(0)), Some(Ok(minor))) => minor >= RECORDS_SINCE,
        (Some(Ok(_)), _) => true,
        _ => false,
    }
}

impl Turn {
    /// Takes in the service `tier` names.
    fn ask(&mut self, tier: &str) {
        self.speed = match tier {
            "fast" | "priority" => Speed::Fast,
            "ultrafast" => Speed::Ultrafast,
            "flex" => Speed::Flex,
            _ => Speed::Standard,
        };
    }

    /// The answer a record holds, unless it is one of the thread this one branched off.
    fn recorded<'a>(&'a mut self, at: u64, record: &'a Recorded<'_>) -> Option<Answer<'a>> {
        if self.waiting.len() == MAXIMUM_WAITING {
            self.waiting.remove(0);
        }
        self.waiting.push(record.usage.numbers());
        let foreign = self.branch.is_some()
            && record.thread_id.is_some()
            && record.thread_id.as_deref() != self.branch.as_deref();
        let model = record.model.as_deref().or(self.model.as_deref());
        (!foreign).then(|| Answer {
            key: key(&[&record.response_id]),
            speed: self.speed,
            tokens: record.usage.tokens(),
            ..Answer::of(at, model)
        })
    }

    /// The answer an event tells of, unless a record holds it or an earlier event told of it.
    fn counted(&mut self, at: u64, totals: &Totals) -> Option<Answer<'_>> {
        let last = totals.last_token_usage.numbers();
        let total = totals.total_token_usage.total_tokens;
        let moved = total != std::mem::replace(&mut self.total, total);
        let waited = self.waiting.iter().position(|numbers| *numbers == last);
        if let Some(index) = waited {
            self.waiting.remove(index);
        }
        (moved && waited.is_none() && !self.records).then(|| Answer {
            key: key(&[
                "token_count",
                &totals.total_token_usage.numbers().to_string(),
                &last.to_string(),
            ]),
            speed: self.speed,
            tokens: totals.last_token_usage.tokens(),
            ..Answer::of(at, self.model.as_deref())
        })
    }

    /// When the thread was first told what `limits` say, which it is told now.
    fn first_told(&mut self, limits: &Limits) -> u64 {
        let now = Told {
            allowance: key(&[&limits.id]),
            word: word(limits),
            at: limits.at,
        };
        let mut told = self.told.iter_mut();
        let known = told.find(|told| told.allowance == now.allowance);
        match known {
            Some(told) if told.word == now.word => return told.at,
            Some(told) => *told = now,
            None => self.told.push(now),
        }
        now.at
    }
}

pub(super) fn read(
    path: &Path,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    let Reading {
        place,
        conversation,
        directory,
        subagent,
        codex,
        ..
    } = reading;
    let turn = codex.get_or_insert_default();
    let mut limits: Vec<Limits> = Vec::new();
    let read = lines::read(path, place, watch, |line| match kind(line) {
        // A branch repeats the lines of the thread it left, that one's `session_meta` too.
        Some(("session_meta", _)) if conversation.is_none() => {
            if let Some(Line { payload, .. }) = payload::<Thread<'_>>(line) {
                let started = payload.thread_source;
                *subagent = started.is_some_and(|source| source != "user");
                *directory = payload.cwd.map(Cow::into_owned);
                turn.records = payload.cli_version.as_deref().is_some_and(records);
                turn.branch = payload.forked_from_id.map(|_| payload.id.to_string());
                *conversation = Some(payload.session_id.unwrap_or(payload.id).into_owned());
            }
        }
        Some(("turn_context", _)) => {
            if let Some(Line { payload, .. }) = payload::<Context<'_>>(line) {
                if let Some(tier) = payload.service_tier.as_deref() {
                    turn.ask(tier);
                }
                turn.model = payload.model.map(Cow::into_owned).or(turn.model.take());
            }
        }
        Some(("event_msg", "thread_settings_applied")) => {
            if let Some(Line { payload, .. }) = payload::<Settings<'_>>(line) {
                // The line holds all settings, so without a service none is asked for any more.
                let tier = payload.thread_settings.service_tier;
                turn.ask(tier.as_deref().unwrap_or_default());
            }
        }
        Some(("token_usage_record", _)) => {
            if let Some(Line { timestamp, payload }) = payload::<Recorded<'_>>(line)
                && let Some(at) = rfc3339_milliseconds(&timestamp)
                && let Some(answer) = turn.recorded(at, &payload)
            {
                found(Found::Answer(answer));
            }
        }
        Some(("event_msg", "raw_response_completed")) => {
            if let Some(Line { timestamp, payload }) = payload::<Reviewed<'_>>(line)
                && let Some(at) = rfc3339_milliseconds(&timestamp)
            {
                let model = payload.guardian.model.as_deref();
                found(Found::Answer(Answer {
                    key: key(&[&payload.response_id]),
                    tokens: payload.token_usage.tokens(),
                    ..Answer::of(at, model)
                }));
            }
        }
        Some(("event_msg", "token_count")) => {
            let Some(Line { timestamp, payload }) = payload::<Counted<'_>>(line) else {
                return;
            };
            let Some(at) = rfc3339_milliseconds(&timestamp) else {
                return;
            };
            if let Some(answer) = payload.info.and_then(|totals| turn.counted(at, &totals)) {
                found(Found::Answer(answer));
            }
            if let Some(mut told) = payload.rate_limits.and_then(|limits| limits.told(at)) {
                told.at = turn.first_told(&told);
                limits.retain(|limits| limits.id != told.id);
                limits.push(told);
            }
        }
        _ => {}
    });
    limits
        .into_iter()
        .for_each(|limits| found(Found::Limits(limits)));
    read
}
