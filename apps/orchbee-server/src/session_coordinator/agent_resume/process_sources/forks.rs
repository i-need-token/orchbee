//! What an Antigravity conversation holds beside what its own transcript says: what came before one
//! that was forked from another, as `/fork` makes one, and where one ends that its person went back
//! in.
//!
//! agy gives the fork every step so far, and its own list names it by the first message of all of
//! them, but its transcript holds only the steps the fork took itself, from their own numbers on,
//! and does not exist before the first. What came before stands in the transcript of the
//! conversation it was forked from, up to where that one stood then. Going back takes the steps
//! from there on out of the conversation at once, while its transcript keeps them and tells only
//! with the next step, whose number came before; a fork made meanwhile has none of them.
//!
//! The conversation's database, `conversations/<id>.db`, has a row for each of these in its table
//! `parent_references`, in their order, and that of a fork those of the conversation it came from
//! too: a protocol buffer message with the last step that was kept and the conversation this is
//! from, which is the conversation itself where the person went back in it. Going back to the first
//! message kept none, and began a new conversation. While the table `steps` ends with the step the
//! last row names, nothing came in the conversation since. agy creates `presence/<id>.lock` as it
//! makes a fork and never writes it again, so what the transcript of the other holds from later
//! came after the fork.

use super::sqlite_table::{self, Log, Value};
use super::{identity, modified, protobuf, rfc3339_milliseconds};
use orchbee_agent_records::antigravity::transcripts;
use orchbee_workbench_protocol::AgentConversationEnd;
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
/// The fields of a parent reference that hold the last step that was kept, a negative one for none,
/// and the conversation it is from.
const STEP_FIELD: u64 = 2;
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

/// What was read of the conversation asked about last.
#[derive(Debug, Default)]
pub(super) struct Forks {
    conversation: String,
    /// What was found before it, which does not change once found.
    found: Option<Vec<Earlier>>,
    log: Log,
}

impl Forks {
    /// Keeps only what was read of the conversation `id`.
    fn turn_to(&mut self, id: &str) {
        if self.conversation != id {
            *self = Self {
                conversation: id.to_owned(),
                ..Self::default()
            };
        }
    }

    /// What came before the conversation `id` under agy's folder `root`, the oldest first, whose own
    /// transcript is `record` once it has one; nothing for one that was not forked, or where agy's
    /// files do not say.
    pub(super) fn before(&mut self, root: &Path, id: &str, record: Option<&Path>) -> Vec<Earlier> {
        self.turn_to(id);
        let kept = |part: &Earlier| {
            fs::metadata(&part.record).is_ok_and(|metadata| metadata.len() >= part.bytes)
        };
        if let Some(parts) = &self.found
            && parts.iter().all(kept)
        {
            return parts.clone();
        }
        self.found = None;
        let Ok(parts) = parts(root, id, record, &mut self.log) else {
            return Vec::new();
        };
        // One without a record of its own may be a new conversation that agy still writes.
        if record.is_some() || !parts.is_empty() {
            self.found = Some(parts.clone());
        }
        parts
    }

    /// Where the conversation `id` under agy's folder `root` ends, whose own transcript is `record`
    /// once it has one, while nothing came in it since the person went back in it or forked it.
    pub(super) fn end(
        &mut self,
        root: &Path,
        id: &str,
        record: Option<&Path>,
    ) -> Option<AgentConversationEnd> {
        self.turn_to(id);
        // A step stands in the database before the transcript has its line, so where the database
        // has none after the branch yet, neither had the transcript when its length was read.
        let bytes = match record {
            Some(record) => fs::metadata(record).ok()?.len(),
            None => 0,
        };
        let step = branches(root, id, &mut self.log).ok()?.pop()?.step?;
        let last = sqlite_table::last_id(&database(root, id), "steps", &mut self.log).ok()??;
        (last == i64::from(step)).then_some(AgentConversationEnd { step, bytes })
    }
}

/// The transcript the conversation `id` under agy's folder `root` starts in: its own, or that of
/// the first conversation it was forked from, through others.
pub(super) fn start(root: &Path, id: &str) -> Option<PathBuf> {
    let own = transcript(root, id);
    let mut origins = chain(root, id, own.as_deref(), &mut Log::default()).unwrap_or_default();
    origins.pop().map(|origin| origin.record).or(own)
}

/// A conversation another was forked from, and when that was.
struct Origin {
    conversation: String,
    record: PathBuf,
    /// Unix milliseconds by this machine's clock.
    forked: u64,
    /// The last step the fork kept.
    step: u64,
}

fn parts(root: &Path, id: &str, record: Option<&Path>, log: &mut Log) -> io::Result<Vec<Earlier>> {
    let mut parts = Vec::new();
    for origin in chain(root, id, record, log)?.into_iter().rev() {
        let bytes = kept_bytes(&origin)?;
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
/// one first: none where that starts at the first step.
fn chain(root: &Path, id: &str, record: Option<&Path>, log: &mut Log) -> io::Result<Vec<Origin>> {
    let mut origins = Vec::new();
    if let Some(record) = record
        && starts_whole(record)?
    {
        return Ok(origins);
    }
    let mut fork = id.to_owned();
    let mut made = None;
    for Branch { conversation, step } in branches(root, id, log)?.into_iter().rev() {
        // Nothing came before one that kept nothing, and one that names `fork` went back in it.
        let Some(step) = step.filter(|_| origins.len() < MAXIMUM_FORKS) else {
            break;
        };
        if conversation == fork {
            continue;
        }
        // One whose lock is gone was made before the one forked from it.
        let lock = root.join("presence").join(format!("{fork}.lock"));
        made = fs::metadata(lock).ok().as_ref().and_then(modified).or(made);
        let Some(forked) = made else {
            break;
        };
        if let Some(record) = transcript(root, &conversation) {
            origins.push(Origin {
                conversation: conversation.clone(),
                record,
                forked,
                step: step.into(),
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

fn database(root: &Path, id: &str) -> PathBuf {
    root.join("conversations").join(format!("{id}.db"))
}

/// Where a conversation went on from another, or from an earlier step of its own.
struct Branch {
    conversation: String,
    /// The last step it kept of that; none where it kept nothing.
    step: Option<u32>,
}

/// The branches that led to the conversation `id`, the first one first, as its database says; none
/// for one that has no database.
fn branches(root: &Path, id: &str, log: &mut Log) -> io::Result<Vec<Branch>> {
    let rows = match sqlite_table::rows(&database(root, id), "parent_references", log) {
        Ok(rows) => rows,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error),
    };
    let branch = |row: &Vec<Value>| {
        let Some(Value::Bytes(reference)) = row.last() else {
            return None;
        };
        let named = protobuf::field(reference, CONVERSATION_FIELD)?;
        Some(Branch {
            conversation: String::from_utf8(named.to_vec())
                .ok()
                .filter(|named| identity(named))?,
            step: u32::try_from(protobuf::integer(reference, STEP_FIELD)).ok(),
        })
    };
    Ok(rows.iter().filter_map(branch).collect())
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

/// How many bytes the whole lines at the start of an origin's transcript take that the fork goes on
/// from: those written before it, up to the last one of a step it kept, as the person went back past
/// what follows. A fork that kept none of its steps still left it there, and has its own end say
/// what it keeps. agy writes the lines' times in whole seconds, so none of them counts as later.
fn kept_bytes(origin: &Origin) -> io::Result<u64> {
    let mut reader = BufReader::with_capacity(256 * 1024, File::open(&origin.record)?);
    let mut line = Vec::new();
    let mut before = 0;
    let mut kept = 0;
    loop {
        line.clear();
        let read = reader.read_until(b'\n', &mut line)?;
        let step: Option<Step> = serde_json::from_slice(&line).ok();
        let later = step
            .as_ref()
            .and_then(|step| rfc3339_milliseconds(step.created_at.as_deref()?))
            .is_some_and(|written| written > origin.forked);
        if later || line.last() != Some(&b'\n') {
            return Ok(if kept == 0 { before } else { kept });
        }
        before += read as u64;
        if step.is_some_and(|step| step.step_index.is_some_and(|step| step <= origin.step)) {
            kept = before;
        }
    }
}
