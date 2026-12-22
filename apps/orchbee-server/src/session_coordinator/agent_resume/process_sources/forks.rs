//! What came before an Antigravity conversation that was forked from another, as `/fork` makes one.
//! agy gives the fork every step so far, and its own list names it by the first message of all of
//! them, but its transcript holds only the steps the fork took itself, from their own numbers on,
//! and does not exist before the first. What came before stands in the transcript of the
//! conversation it was forked from, up to where that one stood then.
//!
//! The fork's database, `conversations/<id>.db`, names that conversation: each row of its table
//! `parent_references` is a protocol buffer message whose field 6 is the conversation a branch left
//! from, which is the conversation itself where the person went back in it, and the row of the fork
//! is the last that names another. agy creates `presence/<id>.lock` as it makes the fork and never
//! writes it again, so what the transcript of the other holds from later came after the fork.

use super::sqlite_table::{self, Value};
use super::{identity, modified, rfc3339_milliseconds};
use orchbee_agent_records::antigravity::transcripts;
use serde::Deserialize;
use std::{
    fs::{self, File},
    io::{self, BufRead, BufReader},
    path::{Path, PathBuf},
};

#[cfg(test)]
mod tests;

/// The most conversations a chain of forks is followed through.
pub(super) const MAXIMUM_FORKS: usize = 16;
/// The field of a parent reference that names the conversation it left from.
const CONVERSATION_FIELD: u64 = 6;

/// The part of an earlier conversation's transcript that a forked one goes on from.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Earlier {
    pub(super) conversation: String,
    pub(super) record: PathBuf,
    /// The conversation's own folder.
    pub(super) folder: PathBuf,
    /// How many bytes of the record, whole lines, came before the fork.
    pub(super) bytes: u64,
}

/// What was found before the conversation asked about last, which does not change once found.
#[derive(Debug, Default)]
pub(super) struct Forks {
    found: Option<(String, Vec<Earlier>)>,
}

impl Forks {
    /// What came before the conversation `id` under agy's folder `root`, the oldest first, whose own
    /// transcript is `record` once it has one; nothing for one that was not forked, or where agy's
    /// files do not say.
    pub(super) fn before(&mut self, root: &Path, id: &str, record: Option<&Path>) -> Vec<Earlier> {
        let kept = |part: &Earlier| {
            fs::metadata(&part.record).is_ok_and(|metadata| metadata.len() >= part.bytes)
        };
        if let Some((known, parts)) = &self.found
            && known == id
            && parts.iter().all(kept)
        {
            return parts.clone();
        }
        self.found = None;
        let Ok(parts) = parts(root, id, record) else {
            return Vec::new();
        };
        // One without a record of its own may be a new conversation that agy still writes.
        if record.is_some() || !parts.is_empty() {
            self.found = Some((id.to_owned(), parts.clone()));
        }
        parts
    }
}

/// The transcript the conversation `id` under agy's folder `root` starts in: its own, or that of
/// the first conversation it was forked from, through others.
pub(super) fn start(root: &Path, id: &str) -> Option<PathBuf> {
    let own = transcript(root, id);
    let first = chain(root, id, own.as_deref()).unwrap_or_default().pop();
    first.map(|origin| origin.record).or(own)
}

/// A conversation another was forked from, and when that was.
struct Origin {
    conversation: String,
    record: PathBuf,
    /// Unix milliseconds by this machine's clock.
    forked: u64,
}

fn parts(root: &Path, id: &str, record: Option<&Path>) -> io::Result<Vec<Earlier>> {
    let mut parts = Vec::new();
    for origin in chain(root, id, record)?.into_iter().rev() {
        let bytes = written_by(&origin.record, origin.forked)?;
        if bytes > 0 {
            parts.push(Earlier {
                folder: root.join("brain").join(&origin.conversation),
                conversation: origin.conversation,
                record: origin.record,
                bytes,
            });
        }
    }
    Ok(parts)
}

/// The conversations with a transcript that `id`, whose own is `record`, was forked from, the last
/// one first, up to one that starts at its own first step.
fn chain(root: &Path, id: &str, record: Option<&Path>) -> io::Result<Vec<Origin>> {
    let mut origins: Vec<Origin> = Vec::new();
    let mut fork = id.to_owned();
    let mut whole = match record {
        Some(record) => starts_whole(record)?,
        None => false,
    };
    for _ in 0..MAXIMUM_FORKS {
        if whole {
            break;
        }
        let Some(conversation) = forked_from(root, &fork)? else {
            break;
        };
        let lock = root.join("presence").join(format!("{fork}.lock"));
        let Some(forked) = modified(&fs::metadata(lock)?) else {
            break;
        };
        if let Some(record) = transcript(root, &conversation) {
            whole = starts_whole(&record)?;
            origins.push(Origin {
                conversation: conversation.clone(),
                record,
                forked,
            });
        }
        fork = conversation;
    }
    Ok(origins)
}

/// The transcript of the conversation `id` under agy's folder `root`, the full one first.
pub(super) fn transcript(root: &Path, id: &str) -> Option<PathBuf> {
    transcripts(&root.join("brain").join(id)).find(|record| record.is_file())
}

/// The conversation `id` was forked from, as its database says; none for one that was not, or that
/// has no database.
fn forked_from(root: &Path, id: &str) -> io::Result<Option<String>> {
    let database = root.join("conversations").join(format!("{id}.db"));
    let rows = match sqlite_table::rows(&database, "parent_references") {
        Ok(rows) => rows,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    Ok(rows.iter().rev().find_map(|row| match row.last() {
        Some(Value::Bytes(reference)) => {
            named_conversation(reference).filter(|named| *named != id && identity(named))
        }
        _ => None,
    }))
}

/// The conversation the parent reference `message` names.
fn named_conversation(mut message: &[u8]) -> Option<String> {
    while !message.is_empty() {
        let tag = varint(&mut message)?;
        match tag & 7 {
            0 => {
                varint(&mut message)?;
            }
            2 => {
                let length = usize::try_from(varint(&mut message)?).ok()?;
                let (value, rest) = message.split_at_checked(length)?;
                if tag >> 3 == CONVERSATION_FIELD {
                    return String::from_utf8(value.to_vec()).ok();
                }
                message = rest;
            }
            _ => return None,
        }
    }
    None
}

/// Takes a protocol buffer's variable-length number off the front of `message`.
fn varint(message: &mut &[u8]) -> Option<u64> {
    let mut number = 0;
    for shift in (0..64).step_by(7) {
        let (byte, rest) = message.split_first()?;
        *message = rest;
        number |= u64::from(byte & 0x7f) << shift;
        if byte & 0x80 == 0 {
            return Some(number);
        }
    }
    None
}

#[derive(Deserialize)]
struct Step {
    step_index: Option<u64>,
    created_at: Option<String>,
}

/// Whether the transcript `record` starts at its conversation's first step.
fn starts_whole(record: &Path) -> io::Result<bool> {
    let mut line = Vec::new();
    BufReader::new(File::open(record)?).read_until(b'\n', &mut line)?;
    let step: Step = serde_json::from_slice(&line)?;
    Ok(step.step_index == Some(0))
}

/// How many bytes the whole lines at the start of the transcript `record` take that were written no
/// later than `time`. agy writes their times in whole seconds, so none of them counts as later.
fn written_by(record: &Path, time: u64) -> io::Result<u64> {
    let mut reader = BufReader::with_capacity(256 * 1024, File::open(record)?);
    let mut line = Vec::new();
    let mut bytes = 0;
    loop {
        line.clear();
        let read = reader.read_until(b'\n', &mut line)?;
        if line.last() != Some(&b'\n') {
            return Ok(bytes);
        }
        let later = serde_json::from_slice::<Step>(&line)
            .ok()
            .and_then(|step| rfc3339_milliseconds(&step.created_at?))
            .is_some_and(|written| written > time);
        if later {
            return Ok(bytes);
        }
        bytes += read as u64;
    }
}
