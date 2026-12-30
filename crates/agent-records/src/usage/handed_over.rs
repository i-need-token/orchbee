//! What Agents hand over while they work in a terminal of Orchbee, in files for each folder of theirs.
//! The plugin such a terminal names to Claude Code (`apps/orchbee-worker/claude-code-limits/`) writes
//! what the provider told it beside the last answer of a model, one file for each model, and the
//! command of Antigravity's status line ([`super::status_line`]) what Antigravity knows. A file that is
//! only half written when it is read says nothing new, and the next look reads it again.

use super::{
    Limits, UsageAgent, Window,
    claude::window_minutes,
    latest::{Owner, claude_transcript},
    rows::ALL_MODELS,
    status_line,
};
use crate::{
    files::{json_file, listed, modified},
    times::rfc3339_milliseconds,
};
use serde::Deserialize;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

/// How the names of the files begin, by the Agent they are of, and how they end.
const FILES: [(UsageAgent, &str); 2] = [
    (UsageAgent::ClaudeCode, "claude-code-"),
    (UsageAgent::Antigravity, "antigravity-"),
];
const EXTENSION: &str = ".json";

/// The folder in which Agents hand over, as far as it was read.
#[derive(Debug, Default)]
pub struct HandedOver {
    files: HashMap<String, Taken>,
}

/// What was handed over of one account.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Word {
    pub agent: UsageAgent,
    /// The Agent's folder, by its canonical path.
    pub home: PathBuf,
    /// The account's key, as [`super::Found::Account`] gives it, where the conversation's record
    /// names one.
    pub account: Option<u64>,
    /// The model that gave the answer, by the name its Agent has for it, where that says it.
    pub model: Option<String>,
    /// What its provider said at once.
    pub limits: Vec<Limits>,
}

#[derive(Debug)]
struct Taken {
    size: u64,
    modified: u64,
    /// The folder, by its canonical path.
    home: PathBuf,
    /// The same as the Agent has it, unless it is the one it uses by itself.
    named: Option<PathBuf>,
    /// Claude Code's.
    conversation: Option<Conversation>,
}

/// The conversation whose answer came with the numbers. It names their account.
#[derive(Clone, Debug)]
struct Conversation {
    id: String,
    transcript: Option<PathBuf>,
    owner: Owner,
}

/// What a file says.
struct Read {
    home: PathBuf,
    named: Option<PathBuf>,
    conversation: Option<Conversation>,
    account: Option<u64>,
    model: Option<String>,
    limits: Vec<Limits>,
}

/// The file of Claude Code, as the plugin writes it.
#[derive(Deserialize)]
struct Told {
    /// When it was, in Unix milliseconds.
    at: u64,
    /// The configuration folder, unless it is the one Claude Code uses by itself.
    home: Option<PathBuf>,
    /// The model in use, by its id.
    model: Option<String>,
    session: String,
    limits: Vec<ToldWindow>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ToldWindow {
    kind: String,
    percent_used: f64,
    resets_at: Option<String>,
}

impl HandedOver {
    /// What the files in `folder` say that changed since the last look. `now` is in Unix
    /// milliseconds.
    pub fn news(&mut self, folder: &Path, now: u64) -> Vec<Word> {
        let mut news = Vec::new();
        for (name, path, metadata) in listed(folder) {
            let mut files = FILES.into_iter();
            let file = files.find(|(_, begins)| name.starts_with(begins));
            let Some((agent, _)) = file.filter(|_| name.ends_with(EXTENSION)) else {
                continue;
            };
            let (size, modified) = (metadata.len(), modified(&metadata).unwrap_or(0));
            let known = self.files.get(&name);
            if !metadata.is_file()
                || known.is_some_and(|known| (known.size, known.modified) == (size, modified))
            {
                continue;
            }
            let read = match agent {
                UsageAgent::Antigravity => antigravity(&path, now),
                _ => claude(
                    &path,
                    known.and_then(|known| known.conversation.clone()),
                    now,
                ),
            };
            let Some(read) = read else {
                continue;
            };
            if !read.limits.is_empty() {
                news.push(Word {
                    agent,
                    home: read.home.clone(),
                    account: read.account,
                    model: read.model,
                    limits: read.limits,
                });
            }
            let taken = Taken {
                size,
                modified,
                home: read.home,
                named: read.named,
                conversation: read.conversation,
            };
            self.files.insert(name, taken);
        }
        news
    }

    /// The folder `home` of a [`Word`], by the path that its person gives the Agent. It may lie
    /// anywhere, and Claude Code looks for the sign-in by that very path. None for the folder that
    /// needs no naming.
    #[must_use]
    pub fn named(&self, home: &Path) -> Option<&Path> {
        let mut taken = self.files.values();
        taken.find(|taken| taken.home == home)?.named.as_deref()
    }
}

/// What the file of Antigravity at `path` says.
fn antigravity(path: &Path, now: u64) -> Option<Read> {
    let told = json_file::<status_line::Told>(path)?;
    Some(Read {
        home: told.home.canonicalize().ok()?,
        limits: told.limits(now),
        named: Some(told.home),
        conversation: None,
        account: None,
        model: None,
    })
}

/// What the file of Claude Code at `path` says, where `known` is the conversation it told of before.
fn claude(path: &Path, known: Option<Conversation>, now: u64) -> Option<Read> {
    let told = json_file::<Told>(path)?;
    let home = home(told.home.as_deref())?;
    let mut conversation = known
        .filter(|known| known.id == told.session && known.transcript.is_some())
        .unwrap_or_else(|| Conversation {
            transcript: claude_transcript(&home, &told.session),
            id: told.session.clone(),
            owner: Owner::default(),
        });
    let windows = told.windows();
    let limits = (!windows.is_empty()).then(|| Limits {
        id: ALL_MODELS.to_owned(),
        models: None,
        plan: None,
        at: told.at.min(now),
        refused: false,
        windows,
    });
    Some(Read {
        home,
        account: limits.is_some().then(|| conversation.account()).flatten(),
        limits: limits.into_iter().collect(),
        named: told.home,
        conversation: Some(conversation),
        model: told.model,
    })
}

impl Conversation {
    /// The key of the account its last turn belongs to, where its record says so.
    fn account(&mut self) -> Option<u64> {
        let transcript = self.transcript.as_deref()?;
        self.owner.look(transcript).unwrap_or_default()
    }
}

impl Told {
    /// The windows for all models. A gateway's limit of what may be spent is no subscription's.
    fn windows(&self) -> Vec<Window> {
        let windows = self.limits.iter().filter_map(|window| {
            Some(Window {
                minutes: Some(window_minutes(&window.kind)?),
                used: Window::hundredths(window.percent_used),
                resets_at: window.resets_at.as_deref().and_then(rfc3339_milliseconds),
            })
        });
        windows.collect()
    }
}

/// The configuration folder that `named` stands for, as [`super::homes`] names it.
fn home(named: Option<&Path>) -> Option<PathBuf> {
    let home = match named {
        Some(home) if home.is_absolute() => home.to_owned(),
        Some(_) => return None,
        None => std::env::home_dir()?.join(".claude"),
    };
    home.canonicalize().ok()
}
