//! Reads Claude Code's own run table: the `sessions/<pid>.json` entry each running Claude Code
//! process keeps in its configuration directory, naming the conversation that process holds. An
//! entry counts only for the exact process it is read for, the run or one of its descendants: its
//! `pid` is that process id, and it was written by that process ([`Start`]), so an entry a dead
//! process left behind never names a later process that reuses its id. On Windows its `procStart`
//! is the creation time the Host sampled, written as the same decimal 100 ns count since 1601;
//! elsewhere its `startedAt` is that creation time or later. An entry also counts only while the
//! conversation it names has a transcript: Claude Code writes none before the first message, and
//! resuming such a session fails. The directory is `.claude` in the Server's home: process samples
//! carry no environment, so a `CLAUDE_CONFIG_DIR` set for Claude Code alone is not seen and its
//! entries are not found. Every read is bounded and every parse strict; a missing, unreadable,
//! oversized, malformed, foreign or mismatched entry is no entry, never an error. Beyond the entry
//! and whether that transcript exists it reads nothing, and it decides no capture. The same entry
//! names the transcript a conversation view follows ([`held`]): Claude Code rewrites it when the
//! process moves to another conversation, as `/clear` and `/resume` do.

use super::super::RunAnchor;
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use serde::Deserialize;
use std::{
    fs::File,
    io::Read,
    path::{Path, PathBuf},
};

#[cfg(test)]
mod tests;

/// Claude Code 2.1.322 writes entries of under 1 KiB; anything larger is not one.
const MAXIMUM_ENTRY_BYTES: u64 = 64 * 1024;
/// Claude Code names a directory's transcript folder by the directory, each UTF-16 unit but an
/// ASCII letter or digit written as `-`; a name longer than this is cut here and given a hash
/// suffix, so such a folder is found by its cut.
const MAXIMUM_FOLDER_NAME: usize = 200;

/// How an entry shows that the process it is read for wrote it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Start {
    /// Its `procStart` is the creation time the Host sampled, digit for digit: the native Windows
    /// build writes the same decimal 100 ns count since 1601.
    Sampled,
    /// Its `startedAt`, the Unix milliseconds at which the process wrote it, is the process's
    /// creation time or later: the POSIX build writes `procStart` as `ps -o lstart` text, which
    /// never equals a sampled creation time.
    Written,
}

/// This platform's [`Start`]. A policy constant rather than a `cfg`, so every branch compiles
/// everywhere.
const START: Start = if cfg!(windows) {
    Start::Sampled
} else {
    Start::Written
};

/// The session the first of `processes` with an entry names, if any. Call it with no lock held:
/// it reads one small file per process.
pub(super) fn read(processes: &[RunAnchor]) -> Option<RetainedAgentSession> {
    read_in(&root()?, processes, START)
        .into_iter()
        .next()
        .map(|(_, session)| session)
}

/// What Claude Code's own files say of the conversation a run holds now.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Held {
    /// No process of the run has an entry.
    Unknown,
    /// The entry names a conversation without a transcript yet, as before its first message.
    Unwritten,
    /// The entry names a conversation whose transcript is `transcript`.
    Written {
        session: RetainedAgentSession,
        transcript: PathBuf,
    },
}

/// The conversation the first of `processes` with an entry holds. Call it with no lock held: it
/// reads one small file per process and looks for one transcript.
pub(super) fn held(processes: &[RunAnchor]) -> Held {
    root().map_or(Held::Unknown, |root| held_in(&root, processes, START))
}

fn held_in(root: &Path, anchors: &[RunAnchor], start: Start) -> Held {
    let (sessions, projects) = (root.join("sessions"), root.join("projects"));
    let Some((session, directory)) = anchors
        .iter()
        .find_map(|&anchor| entry(&sessions, anchor, start))
    else {
        return Held::Unknown;
    };
    match transcript(&projects, &directory, &session) {
        Some(transcript) => Held::Written {
            session,
            transcript,
        },
        None => Held::Unwritten,
    }
}

/// Claude Code's default configuration directory, `~/.claude`, whose `sessions` folder is its run
/// table and whose `projects` folder holds its transcripts.
fn root() -> Option<PathBuf> {
    std::env::home_dir().map(|home| home.join(".claude"))
}

fn read_in(
    root: &Path,
    anchors: &[RunAnchor],
    start: Start,
) -> Vec<(RunAnchor, RetainedAgentSession)> {
    let (sessions, projects) = (root.join("sessions"), root.join("projects"));
    anchors
        .iter()
        .filter_map(|&anchor| {
            let (session, directory) = entry(&sessions, anchor, start)?;
            transcript(&projects, &directory, &session).map(|_| (anchor, session))
        })
        .collect()
}

/// The transcript of `session`, a conversation in `directory`, when `projects` holds it.
fn transcript(projects: &Path, directory: &str, session: &RetainedAgentSession) -> Option<PathBuf> {
    let name: String = directory
        .encode_utf16()
        .map(|unit| match u8::try_from(unit) {
            Ok(byte) if byte.is_ascii_alphanumeric() => char::from(byte),
            _ => '-',
        })
        .collect();
    let file = format!("{}.jsonl", session.session_id());
    if name.len() <= MAXIMUM_FOLDER_NAME {
        let path = projects.join(name).join(file);
        return path.is_file().then_some(path);
    }
    let cut = &name[..MAXIMUM_FOLDER_NAME];
    super::listed(projects)
        .into_iter()
        .find_map(|(folder, path, metadata)| {
            let path = path.join(&file);
            (metadata.is_dir()
                && folder
                    .strip_prefix(cut)
                    .is_some_and(|suffix| suffix.starts_with('-'))
                && path.is_file())
            .then_some(path)
        })
}

fn entry(
    directory: &Path,
    anchor: RunAnchor,
    start: Start,
) -> Option<(RetainedAgentSession, String)> {
    let file = File::open(directory.join(format!("{}.json", anchor.pid))).ok()?;
    let metadata = file.metadata().ok()?;
    if !metadata.is_file() || metadata.len() > MAXIMUM_ENTRY_BYTES {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(MAXIMUM_ENTRY_BYTES + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if u64::try_from(bytes.len()).ok()? > MAXIMUM_ENTRY_BYTES {
        return None;
    }
    parse(&bytes, anchor, start)
}

/// The fields an entry must carry, and the two starts of which [`Start`] reads one; Claude Code
/// writes others beside them, which are ignored. A repeated field is rejected.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    pid: u64,
    session_id: String,
    cwd: String,
    proc_start: Option<serde_json::Value>,
    started_at: Option<serde_json::Value>,
}

/// The session `bytes` names, with its directory, when they are one JSON object, as Claude Code
/// writes it, whose `pid` is `anchor`'s process id, whose start shows as `start` reads it that this
/// process wrote it, and whose `sessionId` is a valid Claude Code id.
fn parse(bytes: &[u8], anchor: RunAnchor, start: Start) -> Option<(RetainedAgentSession, String)> {
    // Serde would also read these fields from a JSON array.
    if bytes.first() != Some(&b'{') {
        return None;
    }
    let entry: Entry = serde_json::from_slice(bytes).ok()?;
    let written_by_it = match start {
        Start::Sampled => {
            entry
                .proc_start
                .as_ref()
                .and_then(serde_json::Value::as_str)
                == Some(anchor.created.to_string().as_str())
        }
        Start::Written => entry
            .started_at
            .as_ref()
            .and_then(serde_json::Value::as_u64)
            .zip(super::unix_milliseconds(anchor.created))
            .is_some_and(|(written, created)| written >= created),
    };
    if entry.pid != u64::from(anchor.pid) || !written_by_it {
        return None;
    }
    RetainedAgentSession::new(AgentResumeProvider::ClaudeCode, &entry.session_id)
        .map(|session| (session, entry.cwd))
}
