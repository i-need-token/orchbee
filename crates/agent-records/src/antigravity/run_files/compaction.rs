//! When an Antigravity run compacts a conversation by itself, as its log tells of the model it
//! answers with. Before each request Antigravity sums the tokens its model read and wrote for the last
//! answer, and compacts first where they are more than the model takes, less the room kept for an
//! answer, or more than [`MOST`]. Of a model a person added, the log names both numbers each time
//! Antigravity picks the model: `Resolving model <id>`, and then, by the same thread, what the
//! person's settings say of it.
//!
//! The log is read as it grows, and nothing of it is kept but the models a person added, each with
//! the tokens it is compacted at.

use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs::File,
    io::{Read, Seek, SeekFrom},
    num::NonZeroU32,
    path::PathBuf,
};

use crate::Version;

/// The first release known to compact this way.
const SINCE: &str = "1.6.4";
/// The most tokens a conversation grows to, whatever its model takes, and where nothing says what
/// that is.
const MOST: u32 = 512_000;
/// The room kept for an answer where a model's settings do not name its longest, and the least.
const ANSWER: u32 = 65_536;
const LEAST_ANSWER: u32 = 40_000;
/// How the names of Antigravity's own models start that take more than [`MOST`] and an answer.
const LARGE: &str = "Gemini ";
/// At most this much of a log is read at once.
const PART_BYTES: usize = 1024 * 1024;
/// The most models of a person's kept, and the longest name of one.
const MAXIMUM_ADDED: usize = 256;
const MAXIMUM_NAME_BYTES: usize = 256;

/// When a run compacts a conversation, by the model it answers with, as far as its log told.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Compaction {
    /// The models a person added, by name, with the tokens a conversation is compacted at; none
    /// where a model has no room for more than its answer.
    added: BTreeMap<String, Option<NonZeroU32>>,
}

impl Compaction {
    /// The tokens past which the run compacts a conversation with `model`, named as its screen names
    /// it, with an effort after ` · ` where it has one; none where that is not known.
    #[must_use]
    pub fn at(&self, model: &str) -> Option<NonZeroU32> {
        let name = model.rsplit_once(" · ").map_or(model, |(name, _)| name);
        match self.added.get(name) {
            Some(at) => *at,
            None if name.starts_with(LARGE) => NonZeroU32::new(MOST),
            None => None,
        }
    }
}

/// The log of one run, read as it grows.
#[derive(Debug)]
pub(super) struct RunLog {
    path: PathBuf,
    /// How much of it was read.
    read: u64,
    /// The model a thread picked last, whose settings its next line may tell.
    picked: Option<(String, String)>,
    told: Compaction,
}

impl RunLog {
    /// The log at `path` of a run of `release`; none for one that may compact another way.
    pub(super) fn of(release: &Version, path: PathBuf) -> Option<Self> {
        (*release >= Version::parse(SINCE)?).then(|| Self {
            path,
            read: 0,
            picked: None,
            told: Compaction::default(),
        })
    }

    /// What it tells by now of when the run compacts.
    pub(super) fn read(&mut self) -> Compaction {
        // What cannot be read this time is read the next.
        let _ = self.follow();
        self.told.clone()
    }

    /// Takes the lines the log has gained.
    fn follow(&mut self) -> std::io::Result<()> {
        let mut file = File::open(&self.path)?;
        if file.metadata()?.len() <= self.read {
            return Ok(());
        }
        file.seek(SeekFrom::Start(self.read))?;
        let mut part = Vec::new();
        file.take(PART_BYTES as u64).read_to_end(&mut part)?;
        // A line that is not whole yet waits, unless it alone is longer than what is read at once.
        let whole = match part.iter().rposition(|byte| *byte == b'\n') {
            Some(end) => end + 1,
            None if part.len() == PART_BYTES => PART_BYTES,
            None => 0,
        };
        self.read += whole as u64;
        for line in String::from_utf8_lossy(&part[..whole]).lines() {
            self.take(line);
        }
        Ok(())
    }

    /// Takes one line: `<level and date> <time> <thread> <file>] <text>`.
    fn take(&mut self, line: &str) {
        let Some((head, text)) = line.split_once("] ") else {
            return;
        };
        let Some(thread) = head.split_whitespace().nth(2) else {
            return;
        };
        if let Some(model) = text.strip_prefix("Resolving model ") {
            self.picked = Some((thread.to_owned(), model.trim_end().to_owned()));
        } else if let Some(settings) = text.strip_prefix("Custom model config override: ")
            && let Some((_, model)) = self.picked.take_if(|(picker, _)| picker == thread)
            && model.len() <= MAXIMUM_NAME_BYTES
        {
            let added = &mut self.told.added;
            if added.len() < MAXIMUM_ADDED || added.contains_key(&model) {
                added.insert(model, compacted_at(settings));
            }
        }
    }
}

/// The tokens past which a conversation is compacted with a model of which the log says `settings`:
/// `name:value` parts with spaces between them.
fn compacted_at(settings: &str) -> Option<NonZeroU32> {
    let told = |name: &str| -> Option<u32> {
        settings
            .split_whitespace()
            .find_map(|part| part.strip_prefix(name)?.parse().ok())
    };
    let most = told("max_tokens:").map_or(MOST, |takes| {
        let answer = told("max_output_tokens:").unwrap_or(ANSWER);
        takes.saturating_sub(answer.max(LEAST_ANSWER))
    });
    NonZeroU32::new(most.min(MOST))
}
