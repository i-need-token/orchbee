//! What the ends of a few records say, for whoever may not take the time to read all of them: what
//! Codex was told last of its account's allowances, and whose a conversation of Claude Code is.

use super::{
    Found, Limits, Reading, Record, UsageAgent, Watch, claude, codex, folders, layout, lines,
};
use crate::{
    files::{listed, modified},
    is_conversation_id,
};
use std::{
    ffi::OsStr,
    io,
    path::{Path, PathBuf},
};

/// How much of a record's end is read, each time the one before says nothing.
const LIMITS_ENDS: [u64; 2] = [64 * 1024, 512 * 1024];
/// A turn begins with the line that says whose it is, and may write much after it.
const OWNER_ENDS: [u64; 3] = [64 * 1024, 512 * 1024, 4 * 1024 * 1024];
/// How many of the last days with a new record count.
const NEWEST_DAYS: usize = 2;

/// The folders `agent` keeps its files in and has records in, one for each account a person keeps
/// apart. It lists folders and opens no file.
#[must_use]
pub fn homes(agent: UsageAgent) -> Vec<PathBuf> {
    let mut homes = Vec::new();
    let places = layout(agent).map_or_else(Vec::new, |layout| layout.places);
    for home in folders(&places).into_iter().flat_map(|(_, homes)| homes) {
        if !homes.contains(&home) {
            homes.push(home);
        }
    }
    homes
}

/// The folder `home`, one of [`homes`], by the path the Agent itself has for it: a canonical one names
/// the target of a link, and on Windows begins with `\\?\`. None once it is gone.
#[must_use]
pub fn named_home(agent: UsageAgent, home: &Path) -> Option<PathBuf> {
    let places = layout(agent).map_or_else(Vec::new, |layout| layout.places);
    let mut named = places.iter().filter_map(|place| place.parent());
    let named = named.find(|named| named.canonicalize().is_ok_and(|named| named == home));
    named.map(Path::to_owned)
}

/// The records of the conversations Codex began on the last two days it began any, in each of its
/// folders. One that several folders lead to is nobody's and left out.
#[must_use]
pub fn newest_codex_records() -> Vec<Record> {
    let mut places = codex::places();
    places.retain(|place| place.file_name() == Some(OsStr::new("sessions")));
    let mut records = Vec::new();
    for (folder, homes) in folders(&places) {
        let [home] = homes.as_slice() else {
            continue;
        };
        let years = newest(&folder);
        let months = years.iter().flat_map(|year| newest(year));
        let days = months.flat_map(|month| newest(&month));
        for (name, path, _) in days.take(NEWEST_DAYS).flat_map(|day| listed(&day)) {
            if codex::holds(&name) {
                records.extend(Record::at(UsageAgent::Codex, home.clone(), path));
            }
        }
    }
    records
}

/// The folders in `folder` that a year, a month or a day names, as far as the newest days may lie in
/// them, the newest first.
fn newest(folder: &Path) -> Vec<PathBuf> {
    let mut below: Vec<PathBuf> = listed(folder)
        .into_iter()
        .filter(|(name, _, metadata)| {
            metadata.is_dir() && name.bytes().all(|byte| byte.is_ascii_digit())
        })
        .map(|(_, path, _)| path)
        .collect();
    below.sort_unstable();
    below.reverse();
    below.truncate(NEWEST_DAYS);
    below
}

/// When an Agent last wrote a file in its folder `home`, in Unix milliseconds.
#[must_use]
pub fn last_used(home: &Path) -> u64 {
    let written = listed(home).into_iter();
    let written = written.filter_map(|(_, _, metadata)| modified(&metadata));
    written.max().unwrap_or(0)
}

/// The record of the conversation `id` that Claude Code keeps in its folder `home`.
pub(super) fn claude_transcript(home: &Path, id: &str) -> Option<PathBuf> {
    if !is_conversation_id(id) {
        return None;
    }
    let file = format!("{id}.jsonl");
    listed(&home.join("projects"))
        .into_iter()
        .filter(|(_, _, metadata)| metadata.is_dir())
        .map(|(_, folder, _)| folder.join(&file))
        .find(|path| path.is_file())
}

/// Whose a conversation of Claude Code is, as far as its record was read.
#[derive(Clone, Copy, Debug, Default)]
pub(super) struct Owner {
    /// Where the next look begins, in bytes.
    from: u64,
    account: Option<u64>,
}

impl Owner {
    /// The account the last turn in `transcript`, the conversation's record, belongs to, by the key
    /// that [`Found::Account`] gives. `None` where nothing near its end says so. After the first look
    /// it reads only what was added.
    pub(super) fn look(&mut self, transcript: &Path) -> io::Result<Option<u64>> {
        let size = std::fs::metadata(transcript)?.len();
        if (1..=size).contains(&self.from) {
            let (owner, from) = claude::last_owner(transcript, self.from)?;
            self.account = owner.or(self.account);
            self.from = from;
            return Ok(self.account);
        }
        for end in OWNER_ENDS {
            let begin = size.saturating_sub(end);
            let (account, from) = claude::last_owner(transcript, begin)?;
            *self = Self { from, account };
            if begin == 0 || account.is_some() {
                break;
            }
        }
        Ok(self.account)
    }
}

impl Record {
    /// The record of `agent` at `path`, a file in its folder `home` alone, as it stands now.
    #[must_use]
    pub fn at(agent: UsageAgent, home: PathBuf, path: PathBuf) -> Option<Self> {
        // Windows updates a directory's entry of a file held open late, so the file is asked.
        let metadata = std::fs::metadata(&path).ok()?;
        metadata.is_file().then(|| Self {
            agent,
            home,
            shared: false,
            size: metadata.len(),
            modified: modified(&metadata).unwrap_or(0),
            path,
        })
    }

    /// What the record's end says of its account's allowances after `reading`, which goes on to the
    /// end. It reads no more than the last half megabyte, so what stands before that is passed over,
    /// and an answer it finds counts for nothing. A packed record is too old to say anything.
    ///
    /// # Errors
    ///
    /// The record cannot be opened or read.
    pub fn last_limits(&self, reading: &mut Reading) -> io::Result<Vec<Limits>> {
        let mut told = Vec::new();
        if lines::packed(&self.path) {
            return Ok(told);
        }
        let from = if lines::goes_on(&self.path, &reading.place)? {
            reading.clone()
        } else {
            Reading::default()
        };
        for end in LIMITS_ENDS {
            let mut attempt = from.clone();
            let midst = self.size.saturating_sub(end);
            let whole = attempt.place.offset >= midst;
            if !whole {
                attempt.place = lines::Place::midst(midst);
            }
            self.read(&mut attempt, &Watch::default(), |found| {
                if let Found::Limits(limits) = found {
                    told.push(limits);
                }
            })?;
            *reading = attempt;
            if whole || !told.is_empty() {
                break;
            }
        }
        Ok(told)
    }
}
