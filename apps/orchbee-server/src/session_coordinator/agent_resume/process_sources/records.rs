//! Locates the record an Agent writes now for one published run, for a Client that shows its
//! conversation, from the same sources that name the run's session: the run table, else the
//! session store, read again each time a Client's conversation stream asks, never otherwise. It
//! names files and reads no conversation: a run table entry, a session store index and the leading
//! line of a Codex record, each bounded as the other sources bound them. A run the sources cannot
//! tell apart from another names nothing.
//!
//! - Claude Code: the transcript its run table entry names, and the folder beside it that holds its
//!   subagents' records and large tool results; before the first message there is none.
//! - Codex: the newest record written since the run started among the user threads of the run's
//!   directory, so `/new` moves to the next one; before the first message there is none.
//! - Antigravity: `brain/<id>/.system_generated/logs/transcript_full.jsonl`, else the shorter
//!   `transcript.jsonl` beside it, of the conversation whose presence lock the run created last
//!   while it is the only run of Antigravity, else of the one its session store names for the
//!   directory. Antigravity creates a conversation's lock when the conversation starts, at its
//!   first message or at once on `/clear` and `/fork`, and never removes it, while it updates the
//!   session store only at a first message, a `/fork` and its exit.

use super::super::RunProbe;
use super::{
    claude, created, directories_since, leading_lines, listed, modified, same_directory,
    session_stores, since, text, unix_milliseconds,
};
use orchbee_server::AgentResumeProvider;
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationProvider as Provider,
    MAXIMUM_AGENT_CONVERSATION_ID_BYTES, MAXIMUM_AGENT_CONVERSATION_PATH_BYTES,
};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

/// Codex records whose leading line one lease remembers before it forgets them all.
const MAXIMUM_REMEMBERED: usize = 1_024;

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
    /// No other published run of the same provider exists, so a file it creates is this run's.
    pub(crate) alone: bool,
}

/// The record `run` writes now, or why none is named.
pub(crate) fn locate(run: &ConversationRun, memory: &mut RecordMemory) -> AgentConversation {
    let Some(home) = std::env::home_dir() else {
        return absent(Absence::NotFound);
    };
    match run.probe.provider {
        AgentResumeProvider::ClaudeCode => claude_code(&run.probe),
        AgentResumeProvider::Codex => codex(&home, &run.probe, memory),
        AgentResumeProvider::Antigravity => antigravity(&home, run),
        _ => absent(Absence::UnsupportedAgent),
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
    let identity = (1..=MAXIMUM_AGENT_CONVERSATION_ID_BYTES).contains(&id.len())
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_');
    if !identity {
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
    let (directory, started) = match store_probe(&run.probe) {
        Ok(found) => found,
        Err(reason) => return absent(reason),
    };
    let root = home.join(".gemini").join("antigravity-cli");
    let created = run
        .alone
        .then(|| newest_lock(&root.join("presence"), started))
        .flatten();
    let stored = || {
        session_stores::read(home, AgentResumeProvider::Antigravity, directory, started)
            .map(|session| session.session_id().to_owned())
    };
    let Some(id) = created.or_else(stored) else {
        return absent(Absence::NotStarted);
    };
    let folder = root.join("brain").join(&id);
    let logs = folder.join(".system_generated").join("logs");
    let record = [
        logs.join("transcript_full.jsonl"),
        logs.join("transcript.jsonl"),
    ]
    .into_iter()
    .find(|record| record.is_file());
    match record {
        Some(record) => located(Provider::Antigravity, &id, &record, Some(&folder)),
        None => absent(Absence::NotStarted),
    }
}

/// The conversation whose presence lock was created last, at or after `started`.
fn newest_lock(presence: &Path, started: u64) -> Option<String> {
    listed(presence)
        .into_iter()
        .filter_map(|(name, _, metadata)| {
            let id = name.strip_suffix(".lock")?;
            let made = created(&metadata).filter(|made| since(*made, started))?;
            (metadata.is_file()
                && orchbee_server::RetainedAgentSession::new(AgentResumeProvider::Antigravity, id)
                    .is_some())
            .then(|| (made, id.to_owned()))
        })
        .max_by_key(|(made, _)| *made)
        .map(|(_, id)| id)
}
