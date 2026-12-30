//! What the answers of the models Agents work with used, from the records the Agents keep of their
//! conversations: when each answer came, from which model, and its tokens by kind. A record is
//! read from where its last reading stopped, so a record that only grew costs what it grew by.
//!
//! The readers give every answer a record holds, also one that stands in it twice or in several
//! records: an answer's [`Answer::key`] is the same wherever it stands, and whoever adds answers up
//! counts each key once. An answer that stands in a record while its model still writes has fewer
//! tokens there than in a later line under the same key. Nothing a reader gives holds a prompt, a
//! reply or a title.

mod antigravity;
pub mod apart;
mod asked;
mod claude;
mod codex;
mod copilot;
mod gemini;
mod handed_over;
mod kimi;
mod latest;
mod lines;
mod opencode;
mod pi;
mod quota;
mod rows;
mod status_line;
mod titles;
mod whole;

use crate::files::modified;
pub use asked::{OwnCommand, Said};
pub use handed_over::{HandedOver, Word};
pub use latest::{homes, last_used, named_home, newest_codex_records};
pub use lines::Place;
use serde::{Deserialize, Serialize};
pub use status_line::{antigravity_status_line, antigravity_told};
use std::{
    collections::HashMap,
    io,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, AtomicU64, Ordering},
};

/// How deep below its folder a record may lie.
const MAXIMUM_DEPTH: usize = 6;
/// The most entries one listing of an Agent's records looks at.
const MAXIMUM_ENTRIES: usize = 400_000;

/// The model of an answer whose record names none.
const UNKNOWN_MODEL: &str = "unknown";
/// How long an answer may be on its way, in milliseconds. It says how much was used when it began,
/// and stands in a record only once it ended.
const LATE: u64 = 10 * 60_000;
/// How far apart the ends of the same window may be told, in milliseconds.
const SAME_END: u64 = 10 * 60_000;

/// An Agent whose records say what its answers used.
#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UsageAgent {
    ClaudeCode,
    Codex,
    Antigravity,
    OpenCode,
    Omp,
    Pi,
    Gemini,
    Qwen,
    Kimi,
    Copilot,
    Grok,
    Cline,
}

impl UsageAgent {
    pub const ALL: [Self; 12] = [
        Self::ClaudeCode,
        Self::Codex,
        Self::Antigravity,
        Self::OpenCode,
        Self::Omp,
        Self::Pi,
        Self::Gemini,
        Self::Qwen,
        Self::Kimi,
        Self::Copilot,
        Self::Grok,
        Self::Cline,
    ];

    /// The canonical Agent provider id.
    #[must_use]
    pub const fn id(self) -> &'static str {
        match self {
            Self::ClaudeCode => "claude-code",
            Self::Codex => "codex",
            Self::Antigravity => "antigravity",
            Self::OpenCode => "opencode",
            Self::Omp => "omp",
            Self::Pi => "pi",
            Self::Gemini => "gemini",
            Self::Qwen => "qwen-code",
            Self::Kimi => "kimi",
            Self::Copilot => "github-copilot",
            Self::Grok => "grok",
            Self::Cline => "cline",
        }
    }

    /// After how many days without a change the Agent deletes a record, unless the person set it
    /// otherwise; `None` for one that keeps them.
    #[must_use]
    pub const fn deletes_after_days(self) -> Option<u64> {
        if matches!(self, Self::ClaudeCode | Self::Gemini) {
            Some(30)
        } else {
            None
        }
    }
}

/// The service of a provider an answer was asked from.
#[derive(
    Clone, Copy, Debug, Default, Deserialize, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize,
)]
#[serde(rename_all = "kebab-case")]
pub enum Speed {
    #[default]
    Standard,
    /// Faster and dearer.
    Fast,
    /// Faster and dearer still.
    Ultrafast,
    /// Slower and cheaper.
    Flex,
}

impl Speed {
    #[must_use]
    pub const fn is_standard(&self) -> bool {
        matches!(self, Self::Standard)
    }
}

/// Tokens by kind, each token in one kind; `reasoning` is a part of `output`.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub struct Tokens {
    /// Read by the model at its full price.
    pub input: u64,
    /// Read and kept in the provider's cache for its usual time.
    pub cache_write: u64,
    /// Read and kept in the cache for an hour, which costs more.
    pub cache_write_hour: u64,
    /// Read from the cache.
    pub cache_read: u64,
    /// Written by the model.
    pub output: u64,
    /// The part of `output` the model wrote for itself.
    pub reasoning: u64,
}

impl Tokens {
    /// What the model read for the answer.
    #[must_use]
    pub const fn prompt(&self) -> u64 {
        self.input
            .saturating_add(self.cache_write)
            .saturating_add(self.cache_write_hour)
            .saturating_add(self.cache_read)
    }

    /// Every token, each once.
    #[must_use]
    pub const fn total(&self) -> u64 {
        self.prompt().saturating_add(self.output)
    }
}

/// One answer of a model, as a record holds it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Answer<'a> {
    /// The same wherever this answer stands.
    pub key: u64,
    /// How many answers it stands for: more than one where a record only has their sum.
    pub answers: u64,
    /// When it came, in Unix milliseconds.
    pub at: u64,
    pub model: &'a str,
    pub speed: Speed,
    pub tokens: Tokens,
    /// The web searches the provider ran for it, which cost beyond the tokens.
    pub searches: u64,
    /// What the Agent itself says the answer cost, in millionths of a US dollar.
    pub cost: Option<u64>,
}

impl<'a> Answer<'a> {
    /// One answer of `model` at the standard service, still without its key and tokens.
    const fn of(at: u64, model: Option<&'a str>) -> Self {
        Self {
            key: 0,
            answers: 1,
            at,
            model: match model {
                Some(model) => model,
                None => UNKNOWN_MODEL,
            },
            speed: Speed::Standard,
            tokens: Tokens {
                input: 0,
                cache_write: 0,
                cache_write_hour: 0,
                cache_read: 0,
                output: 0,
                reasoning: 0,
            },
            searches: 0,
            cost: None,
        }
    }
}

/// The conversation answers belong to.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Conversation {
    /// For a sub-agent's answers, the conversation that started it.
    pub id: String,
    /// The folder it started in.
    pub directory: Option<String>,
    /// Whether a sub-agent of it asked for the answers.
    pub subagent: bool,
}

/// What a provider told an Agent about one allowance of its account.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct Limits {
    /// The provider's name of the allowance: an account may have more than one.
    pub id: String,
    /// The models it is for, when it is not for all.
    pub models: Option<String>,
    /// The provider's name of the account's plan.
    pub plan: Option<String>,
    /// When the Agent was told, in Unix milliseconds.
    pub at: u64,
    /// Whether it is known only because a request was refused, so that an answer given later says
    /// that it no longer holds.
    pub refused: bool,
    pub windows: Vec<Window>,
}

impl Limits {
    /// What is known of the allowance once `other` was said of it too: the later word counts. An
    /// answer that took long, though, comes after others and says less than they did, and what is
    /// used of a window does not fall until it starts again or the plan changes.
    #[must_use]
    pub fn joined(self, other: Self) -> Self {
        let (before, mut last) = if self.at <= other.at {
            (self, other)
        } else {
            (other, self)
        };
        // Some words name no plan.
        last.plan = last.plan.or_else(|| before.plan.clone());
        if last.plan == before.plan && last.at - before.at < LATE {
            for window in &mut last.windows {
                let known = before.windows.iter().find(|known| known.is(window));
                if let Some(known) = known.filter(|known| known.used > window.used) {
                    window.used = known.used;
                    last.at = before.at;
                }
            }
        }
        last
    }
}

/// A time in which an account may use so much, and which then starts again.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct Window {
    /// How long it lasts, in minutes.
    pub minutes: Option<u32>,
    /// How much of it is used, in hundredths of a percent.
    pub used: u32,
    /// When it starts again, in Unix milliseconds.
    pub resets_at: Option<u64>,
}

impl Window {
    /// Whether `other` is the same window, whenever that was said.
    fn is(&self, other: &Self) -> bool {
        let ends = self.resets_at.zip(other.resets_at);
        self.minutes == other.minutes
            && ends.is_some_and(|(own, other)| own.abs_diff(other) <= SAME_END)
    }

    /// `percent` in hundredths, within what a window holds.
    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "the value is clamped to 0–10000 first"
    )]
    fn hundredths(percent: f64) -> u32 {
        (percent * 100.0).round().clamp(0.0, 10_000.0) as u32
    }
}

/// What a reading finds in a record.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Found<'a> {
    /// The answers that follow belong to this conversation and not to that of the [`Reading`]: the
    /// record holds many.
    Conversation(Conversation),
    /// The answers that follow were asked for by this account, until another is named. Its key is the
    /// same on every machine and tells nothing else of it.
    Account(u64),
    Answer(Answer<'a>),
    /// The last word of the lines read about an allowance.
    Limits(Limits),
}

/// What reading a record goes on with: how far it got, and what the lines before say of those that
/// follow.
#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(default)]
pub struct Reading {
    pub place: Place,
    /// The conversation the record belongs to: for a sub-agent's record, the one that started it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub conversation: Option<String>,
    /// The folder the conversation started in.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub directory: Option<String>,
    /// Whether a sub-agent wrote the record.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub subagent: bool,
    /// The account the record named last.
    #[serde(skip_serializing_if = "Option::is_none")]
    account: Option<u64>,
    /// The model the record named last, where not every request names its own.
    #[serde(skip_serializing_if = "Option::is_none")]
    model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    codex: Option<codex::Turn>,
    #[serde(skip_serializing_if = "Option::is_none")]
    opencode: Option<opencode::Rows>,
}

/// What is known of a conversation whose answers a record holds beside others.
impl From<Conversation> for Reading {
    fn from(conversation: Conversation) -> Self {
        Self {
            conversation: Some(conversation.id),
            directory: conversation.directory,
            subagent: conversation.subagent,
            ..Self::default()
        }
    }
}

/// Follows a reading from another thread and may end it.
#[derive(Debug, Default)]
pub struct Watch {
    stopped: AtomicBool,
    read: AtomicU64,
}

impl Watch {
    /// Ends the readings under way at their next line.
    pub fn stop(&self) {
        self.stopped.store(true, Ordering::Release);
    }

    #[must_use]
    pub fn stopped(&self) -> bool {
        self.stopped.load(Ordering::Acquire)
    }

    /// The bytes read from disk so far.
    #[must_use]
    pub fn read(&self) -> u64 {
        self.read.load(Ordering::Relaxed)
    }
}

/// One record file.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Record {
    pub agent: UsageAgent,
    /// The folder of the Agent's own files it belongs to, one for each account a person keeps
    /// apart.
    pub home: PathBuf,
    /// Whether several such folders lead to it and nothing says whose it is; `home` is then one of
    /// them.
    pub shared: bool,
    pub path: PathBuf,
    /// Its bytes on disk.
    pub size: u64,
    /// When it was last written, in Unix milliseconds.
    pub modified: u64,
}

impl Record {
    /// The conversation it belongs to, where its path alone says so.
    #[must_use]
    pub fn conversation(&self) -> Option<Conversation> {
        let known =
            (self.agent == UsageAgent::ClaudeCode).then(|| claude::conversation(&self.path));
        let (id, subagent) = known.flatten()?;
        Some(Conversation {
            id: id.to_owned(),
            directory: None,
            subagent,
        })
    }

    /// Reads what follows `reading` and gives what it finds to `found` in the order of the record.
    /// A line that is not finished yet stays for the next reading. A record that no longer goes on
    /// from `reading` is read from its start.
    ///
    /// # Errors
    ///
    /// The record cannot be opened or read; `reading` stands where the read got to.
    pub fn read(
        &self,
        reading: &mut Reading,
        watch: &Watch,
        found: impl FnMut(Found<'_>),
    ) -> io::Result<()> {
        if !lines::goes_on(&self.path, &reading.place)? {
            *reading = Reading::default();
        }
        match self.agent {
            UsageAgent::ClaudeCode => claude::read(&self.path, reading, watch, found),
            UsageAgent::Codex => codex::read(&self.path, reading, watch, found),
            UsageAgent::Antigravity => antigravity::read(self, reading, watch, found),
            UsageAgent::OpenCode => opencode::read(self, reading, watch, found),
            UsageAgent::Omp | UsageAgent::Pi => pi::read(self, reading, watch, found),
            UsageAgent::Gemini => gemini::read(self, reading, watch, found),
            UsageAgent::Qwen => gemini::read_qwen(self, reading, watch, found),
            UsageAgent::Kimi => kimi::read(self, reading, watch, found),
            UsageAgent::Copilot => copilot::read(self, reading, watch, found),
            UsageAgent::Grok => whole::read_grok(self, reading, watch, found),
            UsageAgent::Cline => whole::read_cline(self, reading, watch, found),
        }
    }

    /// The bytes on disk a reading that goes on from `reading` has to read.
    #[must_use]
    pub fn left(&self, reading: &Reading) -> u64 {
        if reading.opencode.is_some() {
            // Of a database that was read once only the new rows are.
            return 0;
        }
        // The place in a packed record counts unpacked bytes, and all of it is read again.
        let left = self.size.checked_sub(reading.place.offset);
        left.unwrap_or(self.size)
    }

    /// The name that stays with the record when its Agent packs it.
    #[must_use]
    pub fn name(&self) -> PathBuf {
        lines::unpacked(&self.path)
    }
}

/// Where an Agent keeps its records.
struct Layout {
    /// The folders they lie below, one for each account a person keeps apart.
    places: Vec<PathBuf>,
    /// Whether they may lie in a folder of this name that is so many folders below a place.
    enters: fn(usize, &str) -> bool,
    holds: fn(&str) -> bool,
}

impl Layout {
    /// Records that `holds` knows by their names, anywhere below `places`.
    const fn below(places: Vec<PathBuf>, holds: fn(&str) -> bool) -> Self {
        Self {
            places,
            enters: |_, _| true,
            holds,
        }
    }
}

/// The records `agent` keeps on this machine for the person this process runs as. It lists folders
/// and opens no record.
#[must_use]
pub fn records(agent: UsageAgent) -> Vec<Record> {
    match layout(agent) {
        Some(layout) => records_in(agent, layout),
        None => opencode::records(),
    }
}

/// Where `agent` keeps its records, unless they are rows of a database.
fn layout(agent: UsageAgent) -> Option<Layout> {
    Some(match agent {
        UsageAgent::ClaudeCode => claude::layout(),
        UsageAgent::Codex => Layout::below(codex::places(), codex::holds),
        UsageAgent::Antigravity => antigravity::layout(),
        UsageAgent::OpenCode => return None,
        UsageAgent::Omp => Layout::below(pi::places(".omp"), json_lines),
        UsageAgent::Pi => Layout::below(pi::places(".pi"), json_lines),
        UsageAgent::Gemini => Layout::below(gemini::places(), gemini::holds),
        UsageAgent::Qwen => Layout::below(gemini::qwen_places(), json_lines),
        UsageAgent::Kimi => Layout::below(kimi::places(), kimi::holds),
        UsageAgent::Copilot => Layout::below(copilot::places(), copilot::holds),
        UsageAgent::Grok => Layout::below(whole::grok_places(), whole::grok_holds),
        UsageAgent::Cline => Layout::below(whole::cline_places(), whole::cline_holds),
    })
}

fn json_lines(name: &str) -> bool {
    Path::new(name).extension() == Some("jsonl".as_ref())
}

/// The titles of conversations of `agent` in its folder `home`, each given by its id and the path
/// of its record, in their order.
#[must_use]
pub fn titles(agent: UsageAgent, home: &Path, of: &[(&str, &Path)]) -> Vec<Option<String>> {
    let ids: Vec<&str> = of.iter().map(|(id, _)| *id).collect();
    let of_each = |title: fn(&Path) -> Option<String>| {
        let titles = of.iter().map(|(_, record)| title(record));
        titles.collect::<Vec<_>>()
    };
    match agent {
        UsageAgent::ClaudeCode => of_each(titles::claude_code),
        UsageAgent::Codex => titles::codex(home, &ids),
        UsageAgent::Antigravity => antigravity::titles(home, &ids),
        UsageAgent::OpenCode => {
            let path = of.first().map(|(_, record)| *record);
            path.map_or_else(Vec::new, |path| opencode::titles(path, &ids))
        }
        UsageAgent::Omp | UsageAgent::Pi => of_each(pi::title),
        UsageAgent::Kimi => of_each(kimi::title),
        UsageAgent::Grok => of_each(whole::grok_title),
        UsageAgent::Cline => of_each(whole::cline_title),
        // They keep none, or none beside the words of the conversation.
        UsageAgent::Gemini | UsageAgent::Qwen | UsageAgent::Copilot => vec![None; of.len()],
    }
}

fn records_in(agent: UsageAgent, layout: Layout) -> Vec<Record> {
    let mut records = Vec::new();
    for (folder, homes) in folders(&layout.places) {
        // A person who keeps two accounts apart may link the records of both to one folder.
        let several = homes.len() > 1;
        let owners = match agent {
            UsageAgent::ClaudeCode if several => claude::owners(&homes),
            _ => HashMap::new(),
        };
        for path in files(folder, &layout) {
            // Windows updates a directory's entry of a file held open late, so the file is asked.
            let Ok(metadata) = std::fs::metadata(&path) else {
                continue;
            };
            let conversation = claude::conversation(&path).map(|(conversation, _)| conversation);
            let owner = conversation.and_then(|id| owners.get(id).copied().flatten());
            records.push(Record {
                agent,
                home: homes[owner.unwrap_or(0)].clone(),
                shared: several && owner.is_none(),
                path,
                size: metadata.len(),
                modified: modified(&metadata).unwrap_or(0),
            });
        }
    }
    records
}

/// Each folder that `places` lead to, once, with the homes that lead there.
fn folders(places: &[PathBuf]) -> Vec<(PathBuf, Vec<PathBuf>)> {
    let mut folders: Vec<(PathBuf, Vec<PathBuf>)> = Vec::new();
    for place in places {
        let Ok(folder) = place.canonicalize() else {
            continue;
        };
        let home = place.parent().unwrap_or(place);
        let home = home.canonicalize().unwrap_or_else(|_| home.to_owned());
        match folders.iter_mut().find(|(known, _)| *known == folder) {
            Some((_, homes)) if homes.contains(&home) => {}
            Some((_, homes)) => homes.push(home),
            None => folders.push((folder, vec![home])),
        }
    }
    folders
}

/// The files of `layout` below `folder`, one of its places.
fn files(folder: PathBuf, layout: &Layout) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let mut folders = vec![(folder, 0)];
    let mut looked = 0;
    while let Some((folder, depth)) = folders.pop() {
        for entry in std::fs::read_dir(folder).into_iter().flatten().flatten() {
            looked += 1;
            if looked > MAXIMUM_ENTRIES {
                return files;
            }
            let name = entry.file_name();
            let (Ok(kind), Some(name)) = (entry.file_type(), name.to_str()) else {
                continue;
            };
            if kind.is_dir() && depth < MAXIMUM_DEPTH && (layout.enters)(depth, name) {
                folders.push((entry.path(), depth + 1));
            } else if kind.is_file() && (layout.holds)(name) {
                files.push(entry.path());
            }
        }
    }
    files
}

/// `dollars` in millionths, unless that is nothing: an Agent notes 0 where it knows no price.
#[expect(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "a cost is far below the bound, and a cast of any other number stays within it"
)]
fn millionths(dollars: f64) -> Option<u64> {
    let millionths = (dollars * 1_000_000.0).round() as u64;
    (millionths > 0).then_some(millionths)
}

/// A key for what `parts` name together, the same in every build: each part is closed by a byte no
/// text holds.
fn key(parts: &[&str]) -> u64 {
    let parts = parts.iter().map(|part| part.as_bytes());
    lines::hash(parts.flat_map(|part| part.iter().chain(&[0xff])))
}

#[cfg(test)]
mod tests;
