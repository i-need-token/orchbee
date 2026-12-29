//! Reads Claude Code's own run table: the `sessions/<pid>.json` entry each running Claude Code
//! process keeps in its configuration directory, naming the conversation that process holds. An
//! entry counts only for the exact process it is read for, the run or one of its descendants: its
//! `pid` is that process id, and it was written by that process ([`Start`]), so an entry a dead
//! process left behind never names a later process that reuses its id. On Windows its `procStart`
//! is the creation time the Host sampled, written as the same decimal 100 ns count since 1601;
//! elsewhere its `startedAt` is that creation time or later. An entry also counts only while the
//! conversation it names has a transcript: Claude Code writes none before the first message, and
//! resuming such a session fails. Process samples carry no environment, so the directory a run
//! was given with `CLAUDE_CONFIG_DIR` is not known; the entry is looked for in each directory
//! Claude Code may use ([`roots`]), and the transcript in the directory that holds the entry. Every
//! read is bounded and every parse strict; a missing, unreadable, oversized, malformed, foreign or
//! mismatched entry is no entry, never an error. Beyond the entry and whether that transcript
//! exists it reads nothing, and it decides no capture. The same entry names the transcript a
//! conversation view follows ([`held`]): Claude Code rewrites it when the process moves to another
//! conversation, as `/clear` and `/resume` do.

use crate::{RunAnchor, files::listed, is_conversation_id, times::unix_milliseconds};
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
/// it lists the home folder `home` and reads one small file per process and directory.
pub(crate) fn read(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    read_in(&roots(home), processes, START)
        .into_iter()
        .next()
        .map(|(_, session)| session)
}

/// What Claude Code's own files say of the conversation a run holds now.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Held {
    /// No process of the run has an entry.
    Unknown,
    /// The entry names a conversation without a transcript yet, as before its first message.
    Unwritten,
    /// The entry names a conversation whose transcript is `transcript`.
    Written {
        session: String,
        transcript: PathBuf,
    },
}

/// The conversation the first of `processes` with an entry holds. Call it with no lock held: it
/// lists the home folder `home`, reads one small file per process and directory and looks for one
/// transcript.
pub(crate) fn held(home: &Path, processes: &[RunAnchor]) -> Held {
    held_in(&roots(home), processes, START)
}

fn held_in(roots: &[PathBuf], anchors: &[RunAnchor], start: Start) -> Held {
    let Some((root, (session, directory))) = anchors.iter().find_map(|&anchor| {
        roots.iter().find_map(|root| {
            entry(&root.join("sessions"), anchor, start).map(|entry| (root, entry))
        })
    }) else {
        return Held::Unknown;
    };
    match transcript(&root.join("projects"), &directory, &session) {
        Some(transcript) => Held::Written {
            session,
            transcript,
        },
        None => Held::Unwritten,
    }
}

/// The configuration directories Claude Code may use with the home folder `home`, each with a
/// `sessions` folder that is its run table and a `projects` folder that holds its transcripts: the
/// one the reading process's own `CLAUDE_CONFIG_DIR` names, the default `~/.claude`, and each
/// `~/.claude-*` folder, as a person keeps for another account and gives a run with
/// `CLAUDE_CONFIG_DIR`. An entry names one process and was written by it, so it counts in whichever
/// directory holds it.
pub(crate) fn roots(home: &Path) -> Vec<PathBuf> {
    let mut roots = Vec::new();
    let mut add = |root: PathBuf| {
        if !roots.contains(&root) {
            roots.push(root);
        }
    };
    if let Some(configured) =
        std::env::var_os("CLAUDE_CONFIG_DIR").filter(|value| !value.is_empty())
    {
        add(PathBuf::from(configured));
    }
    add(home.join(".claude"));
    let mut others: Vec<PathBuf> = listed(home)
        .into_iter()
        .filter(|(name, path, _)| name.starts_with(".claude-") && path.is_dir())
        .map(|(_, path, _)| path)
        .collect();
    others.sort();
    others.into_iter().for_each(add);
    roots
}

fn read_in(roots: &[PathBuf], anchors: &[RunAnchor], start: Start) -> Vec<(RunAnchor, String)> {
    anchors
        .iter()
        .filter_map(|&anchor| {
            roots.iter().find_map(|root| {
                let (session, directory) = entry(&root.join("sessions"), anchor, start)?;
                transcript(&root.join("projects"), &directory, &session).map(|_| (anchor, session))
            })
        })
        .collect()
}

/// The transcript of `session`, a conversation in `directory`, when `projects` holds it.
fn transcript(projects: &Path, directory: &str, session: &str) -> Option<PathBuf> {
    let file = format!("{session}.jsonl");
    transcript_folders(projects, directory)
        .into_iter()
        .map(|folder| folder.join(&file))
        .find(|path| path.is_file())
}

/// The transcript of the conversation `id`, in whichever project of whichever directory holds it.
/// Call it with no lock held: it lists the projects of each directory Claude Code may use with the
/// home folder `home`.
pub(crate) fn recorded(home: &Path, id: &str) -> Option<PathBuf> {
    let file = format!("{id}.jsonl");
    roots(home)
        .iter()
        .flat_map(|root| listed(&root.join("projects")))
        .filter(|(_, _, metadata)| metadata.is_dir())
        .map(|(_, folder, _)| folder.join(&file))
        .find(|path| path.is_file())
}

/// The folders of `projects` that may hold the transcripts of conversations in `directory`: the
/// one its name gives, or for a name Claude Code cuts, each whose name starts with the cut.
pub(crate) fn transcript_folders(projects: &Path, directory: &str) -> Vec<PathBuf> {
    let name: String = directory
        .encode_utf16()
        .map(|unit| match u8::try_from(unit) {
            Ok(byte) if byte.is_ascii_alphanumeric() => char::from(byte),
            _ => '-',
        })
        .collect();
    if name.len() <= MAXIMUM_FOLDER_NAME {
        return vec![projects.join(name)];
    }
    let cut = &name[..MAXIMUM_FOLDER_NAME];
    listed(projects)
        .into_iter()
        .filter(|(folder, _, metadata)| {
            metadata.is_dir()
                && folder
                    .strip_prefix(cut)
                    .is_some_and(|suffix| suffix.starts_with('-'))
        })
        .map(|(_, path, _)| path)
        .collect()
}

fn entry(directory: &Path, anchor: RunAnchor, start: Start) -> Option<(String, String)> {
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
fn parse(bytes: &[u8], anchor: RunAnchor, start: Start) -> Option<(String, String)> {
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
            .zip(unix_milliseconds(anchor.created))
            .is_some_and(|(written, created)| written >= created),
    };
    if entry.pid != u64::from(anchor.pid) || !written_by_it {
        return None;
    }
    is_conversation_id(&entry.session_id).then_some((entry.session_id, entry.cwd))
}
