//! What Claude Code hands over while it works in a terminal of Orchbee: the plugin that terminal names
//! to it (`apps/orchbee-worker/claude-code-limits/`) writes a file for each configuration folder
//! with what the provider told it beside its last answer. A file that is only half written when it is
//! read says nothing new, and the next look reads it again.

use super::{
    Limits, Window,
    claude::window_minutes,
    latest::{Owner, claude_transcript},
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

/// How the files of Claude Code begin, one for each configuration folder.
const PREFIX: &str = "claude-code-";
/// Names the windows for all models together: an account that has one of them no longer is not told
/// of it.
pub(super) const ALL_MODELS: &str = "all-models";

/// The folder in which Claude Code hands over, as far as it was read.
#[derive(Debug, Default)]
pub struct HandedOver {
    files: HashMap<String, Taken>,
}

/// What was handed over of one account.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Word {
    /// The Agent's folder, by its canonical path.
    pub home: PathBuf,
    /// The account's key, as [`super::Found::Account`] gives it, where the conversation's record
    /// names one.
    pub account: Option<u64>,
    pub limits: Limits,
}

#[derive(Debug)]
struct Taken {
    size: u64,
    modified: u64,
    /// The folder, by its canonical path.
    home: PathBuf,
    /// The same as Claude Code was told it, unless it is the one it uses by itself.
    named: Option<PathBuf>,
    conversation: Conversation,
}

/// The conversation whose answer came with the numbers. It names their account.
#[derive(Debug)]
struct Conversation {
    id: String,
    transcript: Option<PathBuf>,
    owner: Owner,
}

/// The file, as the plugin writes it.
#[derive(Deserialize)]
struct Told {
    /// When it was, in Unix milliseconds.
    at: u64,
    /// The configuration folder, unless it is the one Claude Code uses by itself.
    home: Option<PathBuf>,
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
            if !name.starts_with(PREFIX) || !metadata.is_file() {
                continue;
            }
            let (size, modified) = (metadata.len(), modified(&metadata).unwrap_or(0));
            let known = self.files.get(&name);
            if known.is_some_and(|known| (known.size, known.modified) == (size, modified)) {
                continue;
            }
            let Some(told) = json_file::<Told>(&path) else {
                continue;
            };
            let Some(home) = home(told.home.as_deref()) else {
                continue;
            };
            let known = self.files.remove(&name).map(|known| known.conversation);
            let mut conversation = known
                .filter(|known| known.id == told.session && known.transcript.is_some())
                .unwrap_or_else(|| Conversation {
                    transcript: claude_transcript(&home, &told.session),
                    id: told.session.clone(),
                    owner: Owner::default(),
                });
            let windows = told.windows();
            if !windows.is_empty() {
                news.push(Word {
                    home: home.clone(),
                    account: conversation.account(),
                    limits: Limits {
                        id: ALL_MODELS.to_owned(),
                        models: None,
                        plan: None,
                        at: told.at.min(now),
                        refused: false,
                        windows,
                    },
                });
            }
            let taken = Taken {
                size,
                modified,
                home,
                named: told.home,
                conversation,
            };
            self.files.insert(name, taken);
        }
        news
    }

    /// The folder `home` of a [`Word`], by the path that its person gives Claude Code. It may lie
    /// anywhere, and Claude Code looks for the sign-in by that very path. None for the folder that
    /// needs no naming.
    #[must_use]
    pub fn named(&self, home: &Path) -> Option<&Path> {
        let mut taken = self.files.values();
        taken.find(|taken| taken.home == home)?.named.as_deref()
    }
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
