//! Locates the record an Agent writes now for one published run, for a Client that shows its
//! conversation, from the same sources that name the run's session: the run table, else the
//! session store, read again each time a Client's conversation stream asks, never otherwise. It
//! names files and reads no conversation: a run table entry, a session store index and the leading
//! line of a Codex record, each bounded as the other sources bound them. A run the sources cannot
//! tell apart from another names nothing.
//!
//! A stream may instead ask for a subagent of that conversation by the subagent's own identity,
//! which only Antigravity records apart: its record is named only while the conversation the run
//! writes now notes the subagent as its own, and is otherwise absent for the reason the
//! conversation is, or not found.
//!
//! - Claude Code: the transcript its run table entry names, and the folder beside it that holds its
//!   subagents' records and large tool results; before the first message there is none.
//! - Codex: the newest record written since the run started among the user threads of the run's
//!   directory, so `/new` and `/resume` move to the conversation they open once it is written to;
//!   before the first message there is none.
//! - Antigravity: `brain/<id>/.system_generated/logs/transcript_full.jsonl`, else the shorter
//!   `transcript.jsonl` beside it, of the conversation the run holds open. Antigravity creates a
//!   conversation's presence lock, `presence/<id>.lock`, when the conversation starts, at its first
//!   message or at once on `/clear` and `/fork`, a subagent's too, never removes or writes it, and
//!   holds it open and locked while it runs that conversation, also after `/resume` returns to an
//!   older one; it updates its session store only at a first message, a `/fork` and its exit. Every
//!   Antigravity process of the account shares these folders. On macOS and Linux the conversation
//!   is the one whose lock the run's processes hold open. Windows offers no read here of which
//!   process holds a file, so there a lock counts as held while another handle's lock keeps it
//!   from being read, among the 256 conversations that started last. No held lock means no run has
//!   started one; otherwise a conversation is named only while every Antigravity process this
//!   account runs belongs to a run of Antigravity this Server published. While the run is the only
//!   one, every held lock is its own, and its conversation's was created first; else it is the
//!   conversation the session store names for the run's directory, created since the run started,
//!   while its lock is held, and a run without one has not started only while such conversations
//!   of the other runs hold every held lock. A lock created before the run started tells nothing,
//!   since `/resume` holds an older lock again. As a subagent starts, Antigravity notes it in its
//!   conversation's folder as `.system_generated/subagents/<id>.json` and gives it a folder of its
//!   own beside the conversation's, whose transcript is the subagent's record.

use super::super::RunProbe;
use super::{
    claude, directories_since, leading_lines, listed, modified, same_directory, since, text,
    unix_milliseconds,
};
#[cfg(windows)]
use super::{created, session_stores};
use orchbee_server::AgentResumeProvider;
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationProvider as Provider,
    MAXIMUM_AGENT_CONVERSATION_ID_BYTES, MAXIMUM_AGENT_CONVERSATION_PATH_BYTES,
};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

#[cfg(test)]
mod tests;

/// Codex records whose leading line one lease remembers before it forgets them all.
const MAXIMUM_REMEMBERED: usize = 1_024;
/// The Antigravity conversations, those that started last, whose presence locks are read on
/// Windows: a person returns with `/resume` to one of the latest.
#[cfg(windows)]
const MAXIMUM_RESUMABLE: usize = 256;

/// What one conversation stream keeps between two locations: the thread each Codex record's leading
/// line names, so each record's line is read once.
#[derive(Debug, Default)]
pub(crate) struct RecordMemory {
    codex: HashMap<PathBuf, Option<CodexThread>>,
}

/// A Codex record's user thread and the directory it works in.
#[derive(Clone, Debug)]
struct CodexThread {
    id: String,
    directory: String,
}

/// One published run whose record a conversation stream locates.
#[derive(Clone, Debug)]
pub(crate) struct ConversationRun {
    pub(crate) probe: RunProbe,
    /// The other runs of the same provider this Server published.
    #[cfg_attr(
        not(any(windows, test)),
        expect(
            dead_code,
            reason = "only Windows weighs other runs; elsewhere a run's own open files name its record"
        )
    )]
    pub(crate) others: Vec<RunProbe>,
}

/// The record `run` writes now, or that of the subagent `subagent` of its conversation, or why
/// none is named.
pub(crate) fn locate(
    run: &ConversationRun,
    subagent: Option<&str>,
    memory: &mut RecordMemory,
) -> AgentConversation {
    let Some(home) = std::env::home_dir() else {
        return absent(Absence::NotFound);
    };
    let conversation = match run.probe.provider {
        AgentResumeProvider::ClaudeCode => claude_code(&run.probe),
        AgentResumeProvider::Codex => codex(&home, &run.probe, memory),
        AgentResumeProvider::Antigravity => antigravity(&home, run),
        _ => absent(Absence::UnsupportedAgent),
    };
    match (subagent, conversation) {
        (None, conversation) => conversation,
        (
            Some(subagent),
            AgentConversation::Located {
                provider: Provider::Antigravity,
                conversation_id,
                ..
            },
        ) => antigravity_subagent(&home, &conversation_id, subagent),
        (Some(_), AgentConversation::Absent { reason }) => absent(reason),
        (Some(_), AgentConversation::Located { .. }) => absent(Absence::NotFound),
    }
}

/// Whether this build locates the records of `provider`.
pub(crate) const fn locates(provider: AgentResumeProvider) -> bool {
    matches!(
        provider,
        AgentResumeProvider::ClaudeCode
            | AgentResumeProvider::Codex
            | AgentResumeProvider::Antigravity
    )
}

const fn absent(reason: Absence) -> AgentConversation {
    AgentConversation::Absent { reason }
}

/// A located record, when its identity and paths are what the Panel Agent protocol carries.
fn located(
    provider: Provider,
    id: &str,
    record: &Path,
    directory: Option<&Path>,
) -> AgentConversation {
    let carried = |path: &Path| {
        path.to_str()
            .filter(|text| {
                (1..=MAXIMUM_AGENT_CONVERSATION_PATH_BYTES).contains(&text.len())
                    && !text.contains('\0')
            })
            .map(str::to_owned)
    };
    if !identity(id) {
        return absent(Absence::NotFound);
    }
    let record = carried(record);
    let directory = directory.map(carried);
    match (record, directory) {
        (Some(record), None) => AgentConversation::Located {
            provider,
            conversation_id: id.to_owned(),
            record,
            directory: None,
        },
        (Some(record), Some(Some(directory))) => AgentConversation::Located {
            provider,
            conversation_id: id.to_owned(),
            record,
            directory: Some(directory),
        },
        _ => absent(Absence::NotFound),
    }
}

/// Whether `id` is a conversation identity the Panel Agent protocol carries, which names no other
/// folder as a path's part.
fn identity(id: &str) -> bool {
    (1..=MAXIMUM_AGENT_CONVERSATION_ID_BYTES).contains(&id.len())
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn claude_code(probe: &RunProbe) -> AgentConversation {
    match claude::held(&probe.processes) {
        claude::Held::Unknown => absent(Absence::NotFound),
        claude::Held::Unwritten => absent(Absence::NotStarted),
        claude::Held::Written {
            session,
            transcript,
        } => located(
            Provider::ClaudeCode,
            session.session_id(),
            &transcript,
            Some(&transcript.with_extension("")),
        ),
    }
}

/// The run's directory and start, which the session stores need, or why the run lacks them.
fn store_probe(probe: &RunProbe) -> Result<(&str, u64), Absence> {
    if probe.shared_directory {
        return Err(Absence::SharedDirectory);
    }
    let directory = probe.directory.as_deref().ok_or(Absence::NotFound)?;
    let started = unix_milliseconds(probe.anchor.created).ok_or(Absence::NotFound)?;
    Ok((directory, started))
}

/// Codex files each new thread in the day folder of its start and appends to it from then on, so
/// the thread the run writes now is the user thread of its directory written last among those it
/// started. A file's own metadata is read, since Windows updates a directory's entry of a file
/// held open late.
fn codex(home: &Path, probe: &RunProbe, memory: &mut RecordMemory) -> AgentConversation {
    let (directory, started) = match store_probe(probe) {
        Ok(found) => found,
        Err(reason) => return absent(reason),
    };
    if memory.codex.len() > MAXIMUM_REMEMBERED {
        memory.codex.clear();
    }
    let root = home.join(".codex").join("sessions");
    let newest = listed(&root)
        .into_iter()
        .filter(|(_, _, metadata)| metadata.is_dir())
        .flat_map(|(_, year, _)| listed(&year))
        .filter(|(_, _, metadata)| metadata.is_dir())
        .flat_map(|(_, month, _)| directories_since(&month, started))
        .flat_map(|(_, day)| listed(&day))
        .filter(|(name, _, metadata)| metadata.is_file() && name.ends_with(".jsonl"))
        .filter_map(|(_, path, _)| {
            let written = modified(&std::fs::metadata(&path).ok()?)?;
            since(written, started).then_some((written, path))
        })
        .filter_map(|(written, path)| {
            let thread = memory
                .codex
                .entry(path.clone())
                .or_insert_with(|| codex_thread(&path))
                .clone()?;
            same_directory(&thread.directory, directory).then_some((written, thread.id, path))
        })
        .max_by_key(|(written, _, _)| *written);
    match newest {
        Some((_, id, path)) => located(Provider::Codex, &id, &path, None),
        None => absent(Absence::NotStarted),
    }
}

/// The user thread a Codex record's leading `session_meta` line names.
fn codex_thread(path: &Path) -> Option<CodexThread> {
    let line = leading_lines(path, 1).into_iter().next()?;
    let payload = line.get("payload")?;
    let user = text(payload, "thread_source").is_none_or(|source| source == "user");
    let (id, directory) = (text(payload, "id")?, text(payload, "cwd")?);
    let valid = text(&line, "type")? == "session_meta"
        && user
        && orchbee_server::RetainedAgentSession::new(AgentResumeProvider::Codex, id).is_some();
    valid.then(|| CodexThread {
        id: id.to_owned(),
        directory: directory.to_owned(),
    })
}

fn antigravity(home: &Path, run: &ConversationRun) -> AgentConversation {
    let root = home.join(".gemini").join("antigravity-cli");
    let id = match antigravity_conversation(home, &root, run) {
        Ok(id) => id,
        Err(reason) => return absent(reason),
    };
    let folder = root.join("brain").join(&id);
    match antigravity_transcripts(&folder).find(|record| record.is_file()) {
        Some(record) => located(Provider::Antigravity, &id, &record, Some(&folder)),
        None => absent(Absence::NotStarted),
    }
}

/// The record of `subagent` while the Antigravity conversation `parent` notes it as its own.
fn antigravity_subagent(home: &Path, parent: &str, subagent: &str) -> AgentConversation {
    if !identity(subagent) || subagent == parent {
        return absent(Absence::NotFound);
    }
    let brain = home.join(".gemini").join("antigravity-cli").join("brain");
    let noted = brain
        .join(parent)
        .join(".system_generated")
        .join("subagents")
        .join(format!("{subagent}.json"));
    if !noted.is_file() {
        return absent(Absence::NotFound);
    }
    let folder = brain.join(subagent);
    match antigravity_transcripts(&folder).find(|record| record.is_file()) {
        Some(record) => located(Provider::Antigravity, subagent, &record, Some(&folder)),
        None => absent(Absence::NotStarted),
    }
}

/// The conversation whose presence lock the run's processes hold open.
#[cfg(unix)]
fn antigravity_conversation(
    _home: &Path,
    root: &Path,
    run: &ConversationRun,
) -> Result<String, Absence> {
    let mut held =
        super::run_tables::antigravity_held(&root.join("presence"), &run.probe.processes)
            .ok_or(Absence::NotFound)?;
    held.sort_unstable();
    held.dedup();
    match held.as_slice() {
        [] => Err(Absence::NotStarted),
        [id] => Ok(id.clone()),
        _ => Err(Absence::NotFound),
    }
}

/// The conversation the run holds open, by [`held_conversation`].
#[cfg(windows)]
fn antigravity_conversation(
    home: &Path,
    root: &Path,
    run: &ConversationRun,
) -> Result<String, Absence> {
    if run.probe.shared_directory {
        return Err(Absence::SharedDirectory);
    }
    let held = held_locks(&root.join("presence"));
    let running = orchbee_local_runtime::processes_running(antigravity_program);
    held_conversation(run, &held, running.as_deref(), |probe| {
        let (directory, started) = store_probe(probe).ok()?;
        session_stores::read(home, AgentResumeProvider::Antigravity, directory, started)
            .map(|session| session.session_id().to_owned())
    })
}

/// The conversation `run` holds open, from one read of Windows' evidence: each held presence lock's
/// conversation with when the lock was created, every Antigravity process running as its ID and,
/// when it could be opened, its creation time, if the process list was read, and the conversation
/// the session store names for a run's directory, created since that run started, through
/// `stored`.
#[cfg(any(windows, test))]
fn held_conversation(
    run: &ConversationRun,
    held: &[(u64, String)],
    running: Option<&[(u32, Option<u64>)]>,
    stored: impl Fn(&RunProbe) -> Option<String>,
) -> Result<String, Absence> {
    if held.is_empty() {
        return Err(Absence::NotStarted);
    }
    let published = |&(pid, created): &(u32, Option<u64>)| {
        std::iter::once(&run.probe)
            .chain(&run.others)
            .flat_map(|probe| &probe.processes)
            .any(|process| process.pid == pid && Some(process.created) == created)
    };
    // A process outside these runs may hold any of the locks, this run's own in its place.
    if !running.ok_or(Absence::NotFound)?.iter().all(published) {
        return Err(Absence::NotFound);
    }
    if run.others.is_empty() {
        return held
            .iter()
            .min_by_key(|(created, _)| *created)
            .map(|(_, id)| id.clone())
            .ok_or(Absence::NotStarted);
    }
    let holds = |id: &String| held.iter().any(|(_, held)| held == id);
    if let Some(id) = stored(&run.probe).filter(holds) {
        return Ok(id);
    }
    let theirs: Vec<String> = run
        .others
        .iter()
        .filter_map(&stored)
        .filter(holds)
        .collect();
    if held.iter().all(|(_, id)| theirs.contains(id)) {
        Err(Absence::NotStarted)
    } else {
        Err(Absence::NotFound)
    }
}

/// Whether a program file is Antigravity's by its name, as the Host's process identity reads it.
#[cfg(windows)]
fn antigravity_program(name: &str) -> bool {
    use orchbee_agent_observation_protocol::{
        AgentProcessRecognition as Recognition, AgentReportProvider as Provider,
        classify_agent_process,
    };
    matches!(
        classify_agent_process(Some(name), None),
        Recognition::Interactive {
            provider: Provider::Antigravity,
            ..
        } | Recognition::Noninteractive {
            provider: Provider::Antigravity,
            ..
        } | Recognition::Unresolved {
            provider: Some(Provider::Antigravity),
            ..
        }
    )
}

/// The conversations, among the [`MAXIMUM_RESUMABLE`] that started last, whose presence lock a
/// process holds locked now, each with when its lock was created.
#[cfg(windows)]
fn held_locks(presence: &Path) -> Vec<(u64, String)> {
    let mut locks: Vec<_> = listed(presence)
        .into_iter()
        .filter_map(|(name, path, metadata)| {
            let id = name.strip_suffix(".lock")?;
            if !metadata.is_file()
                || orchbee_server::RetainedAgentSession::new(AgentResumeProvider::Antigravity, id)
                    .is_none()
            {
                return None;
            }
            Some((created(&metadata)?, id.to_owned(), path))
        })
        .collect();
    locks.sort_unstable_by_key(|(made, _, _)| std::cmp::Reverse(*made));
    locks
        .into_iter()
        .take(MAXIMUM_RESUMABLE)
        .filter(|(_, _, path)| locked(path))
        .map(|(made, id, _)| (made, id))
        .collect()
}

/// Whether another handle holds `file` locked, so its first byte cannot be read. The file is opened
/// for reading only, sharing every access, so the holder's own opens and writes go on.
#[cfg(windows)]
fn locked(file: &Path) -> bool {
    use std::io::Read;
    use std::os::windows::fs::OpenOptionsExt;
    /// `FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE`.
    const SHARE_ALL: u32 = 0x7;
    /// `ERROR_LOCK_VIOLATION`.
    const LOCK_VIOLATION: i32 = 33;
    std::fs::OpenOptions::new()
        .read(true)
        .share_mode(SHARE_ALL)
        .open(file)
        .is_ok_and(|mut opened| {
            opened
                .read(&mut [0; 1])
                .is_err_and(|error| error.raw_os_error() == Some(LOCK_VIOLATION))
        })
}

/// An Antigravity conversation's transcripts, the full one first.
fn antigravity_transcripts(folder: &Path) -> impl Iterator<Item = PathBuf> {
    let logs = folder.join(".system_generated").join("logs");
    ["transcript_full.jsonl", "transcript.jsonl"]
        .into_iter()
        .map(move |name| logs.join(name))
}
