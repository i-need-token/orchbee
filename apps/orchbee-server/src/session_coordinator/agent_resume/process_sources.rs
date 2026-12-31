//! Reads what each published Agent run's own files say about the conversation it holds, outside
//! every lock before a capture: its Agent's run table, a record one of the run's processes keeps
//! that names its process id or the conversation file it holds open, else, for an Agent that keeps
//! neither, its session store, where only the one session in the run's directory written since the
//! run started counts. Every read is bounded and every parse strict; anything missing, unreadable,
//! oversized, malformed or ambiguous is no entry, never an error. The capture rule decides what an
//! entry is worth. For a conversation view, `records` locates the record of that conversation and
//! `antigravity` reads what a run's files say of the run itself. What Claude Code, Codex and
//! Antigravity keep of their conversations `orchbee-agent-records` reads; `forks` finds what came
//! before an Antigravity conversation forked from another, and `answers` the answer one writes now;
//! both stand in the conversation's database, which `sqlite_table` and `protobuf` read.

use super::{ProcessSourceEntry, ProcessSourceKind, RunAnchor, RunProbe};
use orchbee_agent_records::{
    claude, codex, holds_open, leading_lines, listed, modified, rfc3339_milliseconds,
    same_directory, since, system_milliseconds, text, unix_milliseconds,
};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::MAXIMUM_AGENT_CONVERSATION_ID_BYTES;
use std::{
    fs::{File, Metadata},
    io::Read,
    path::{Path, PathBuf},
};

mod answers;
mod antigravity;
mod conversations;
mod forks;
mod protobuf;
mod records;
mod run_tables;
mod session_stores;
mod sqlite_table;

pub(crate) use answers::AnswerReader;
pub(crate) use antigravity::{
    AntigravityCompaction, AntigravityRun, antigravity_run, antigravity_starting,
};
pub(crate) use conversations::{SideReader, TitleReader, earlier as earlier_conversations};
pub(crate) use records::{
    Found, Location, RecordMemory, antigravity_deleted, antigravity_open, antigravity_taken,
    locate, locate_known, locates, name,
};
pub(crate) use session_stores::qoder_program;

/// A whole JSON file larger than this is not one an Agent keeps for its runs.
const MAXIMUM_FILE_BYTES: u64 = 1024 * 1024;

/// The providers of `probes` whose Agent a program outside this Session's terminals runs now, which
/// may write a conversation of any folder into the same session store.
pub(crate) fn programs_beside(probes: &[RunProbe]) -> Vec<AgentResumeProvider> {
    let provider = AgentResumeProvider::MinimaxCode;
    let runs: Vec<_> = probes
        .iter()
        .filter(|probe| probe.provider == provider)
        .flat_map(|probe| probe.processes.iter().chain(&probe.others))
        .copied()
        .collect();
    std::env::home_dir()
        .filter(|home| !runs.is_empty() && session_stores::minimax_beside(home, &runs))
        .map(|_| provider)
        .into_iter()
        .collect()
}

/// Whether `provider` has a process source this build reads.
pub(super) fn reads(provider: AgentResumeProvider) -> bool {
    run_tables::reads(provider) || session_stores::reads(provider)
}

/// Whether `provider` has a session store this build reads.
pub(super) fn stores(provider: AgentResumeProvider) -> bool {
    session_stores::reads(provider)
}

/// The entry each probe's own files give, if any: its run table's, else its session store's sole
/// session while its directory is its own.
pub(crate) fn read(probes: &[RunProbe]) -> Vec<ProcessSourceEntry> {
    std::env::home_dir().map_or_else(Vec::new, |home| read_in(&home, probes))
}

/// [`read`], with the Agents' files under the home folder `home`.
pub(in crate::session_coordinator) fn read_in(
    home: &Path,
    probes: &[RunProbe],
) -> Vec<ProcessSourceEntry> {
    probes
        .iter()
        .filter_map(|probe| {
            let entry = |kind, session| ProcessSourceEntry {
                anchor: probe.anchor,
                session,
                kind,
            };
            if let Some(session) = run_tables::read(home, probe) {
                return Some(entry(ProcessSourceKind::RunTable, session));
            }
            let directory = probe
                .directory
                .as_deref()
                .filter(|_| !probe.shared_directory)?;
            let started = unix_milliseconds(probe.anchor.created)?;
            let sole = |left| session_stores::read(home, probe.provider, directory, started, left);
            // Where a MiniMax Code run shows no lease, nothing shows who else writes its table.
            let left = if probe.provider != AgentResumeProvider::MinimaxCode
                || session_stores::minimax_leased(home, &probe.processes)
            {
                probe.neighbour_left
            } else {
                Some(u64::MAX)
            };
            // What another run there may have written is not this run's, and what this one wrote until
            // then is its own only where it was known in it.
            match left {
                None => sole(None),
                left => sole(left).or_else(|| {
                    sole(None)
                        .filter(|session| probe.known.as_deref() == Some(session.session_id()))
                }),
            }
            .map(|session| entry(ProcessSourceKind::SessionStore, session))
        })
        .collect()
}

/// When `metadata`'s file was created, in Unix milliseconds.
fn created(metadata: &Metadata) -> Option<u64> {
    system_milliseconds(metadata.created())
}

/// Whether `path` was written at or after `instant`.
fn written_since(path: &Path, instant: u64) -> bool {
    std::fs::metadata(path)
        .ok()
        .and_then(|metadata| modified(&metadata))
        .is_some_and(|written| since(written, instant))
}

/// The subdirectories of `directory` written at or after `instant`: those a new entry was added to
/// since then.
fn directories_since(directory: &Path, instant: u64) -> Vec<(String, PathBuf)> {
    listed(directory)
        .into_iter()
        .filter(|(_, _, metadata)| {
            metadata.is_dir() && modified(metadata).is_some_and(|written| since(written, instant))
        })
        .map(|(name, path, _)| (name, path))
        .collect()
}

/// The files of `directory` with `suffix` written at or after `instant`.
fn files_since(directory: &Path, suffix: &str, instant: u64) -> Vec<PathBuf> {
    listed(directory)
        .into_iter()
        .filter(|(name, _, metadata)| {
            metadata.is_file()
                && name.ends_with(suffix)
                && modified(metadata).is_some_and(|written| since(written, instant))
        })
        .map(|(_, path, _)| path)
        .collect()
}

/// A whole small file, when it is a regular file within [`MAXIMUM_FILE_BYTES`].
fn small_file(path: &Path) -> Option<Vec<u8>> {
    let file = File::open(path).ok()?;
    let metadata = file.metadata().ok()?;
    if !metadata.is_file() || metadata.len() > MAXIMUM_FILE_BYTES {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(MAXIMUM_FILE_BYTES + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (u64::try_from(bytes.len()).ok()? <= MAXIMUM_FILE_BYTES).then_some(bytes)
}

/// A small file parsed as one JSON value of type `T`.
fn json_file<T: serde::de::DeserializeOwned>(path: &Path) -> Option<T> {
    serde_json::from_slice(&small_file(path)?).ok()
}

/// Whether `id` is a conversation identity the Panel Agent protocol carries, which names no other
/// folder as a path's part.
fn identity(id: &str) -> bool {
    (1..=MAXIMUM_AGENT_CONVERSATION_ID_BYTES).contains(&id.len())
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

/// The session of `provider` that `id` names, when it is valid there.
fn session(provider: AgentResumeProvider, id: &str) -> Option<RetainedAgentSession> {
    RetainedAgentSession::new(provider, id)
}

/// Whether the Cline session `name`, which its start in Unix milliseconds opens, started at or after
/// `instant`.
fn cline_since(name: &str, instant: u64) -> bool {
    name.get(..13)
        .and_then(|digits| digits.parse().ok())
        .is_some_and(|named| since(named, instant))
}

/// The one distinct session of `found`, or none when there are several or none.
fn sole(found: impl IntoIterator<Item = RetainedAgentSession>) -> Option<RetainedAgentSession> {
    let mut found = found.into_iter();
    let first = found.next()?;
    found.all(|other| other == first).then_some(first)
}

/// The creation time, in Unix milliseconds, of the probe's process with `pid`, if it has one.
fn process_started(processes: &[RunAnchor], pid: u64) -> Option<u64> {
    processes
        .iter()
        .find(|process| u64::from(process.pid) == pid)
        .and_then(|process| unix_milliseconds(process.created))
}
