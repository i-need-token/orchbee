//! The run tables Agents keep for their running processes, each read for one probe's processes:
//! the run and its descendants, since some Agents record a child they start. A record counts only
//! for the exact process it names: its process id is one of the probe's, and the time it was written
//! or the start it records is that process's creation time or later, so a record a dead process left
//! behind never names a later process that reuses its id. An Agent that keeps no record but holds its
//! conversation's lock or transcript open counts through the process's own open files, read only
//! while its id still names the sampled process. The directories are the ones the Server's home
//! gives: process samples carry no environment, so an Agent pointed elsewhere for itself alone is
//! not seen, except Claude Code, whose entry is looked for in each directory it may use.
//!
//! - Claude Code: `sessions/<pid>.json` in `~/.claude`, each `~/.claude-*` folder or the Server's
//!   own `CLAUDE_CONFIG_DIR`, matched on its exact `procStart` on Windows and its `startedAt`
//!   elsewhere.
//! - Grok: `~/.grok/active_sessions.json`, the newest entry opened by the process.
//! - Qwen Code: `~/.qwen/sessions/<pid>.json`, the entry of its interactive interface.
//! - GitHub Copilot: `~/.copilot/session-state/<session>/inuse.<pid>.lock`, the one session the
//!   process holds open, once its `events.jsonl` holds a conversation to resume.
//! - Cline: `~/.cline/data/sessions/<session>/<session>.json`, the newest session the process
//!   started.
//! - Kimi: `~/.kimi-code/sessions/<folder>/<session>/presence/<pid>-<id>.json`, the one session the
//!   process marks open, matched on the start it records.
//! - Antigravity: `~/.gemini/antigravity-cli/presence/<conversation>.lock`, the one conversation
//!   lock the process holds open: on macOS and Linux among the process's open files, on Windows
//!   among the locks another handle holds locked, of the 256 that started last, whose holders the
//!   Restart Manager names.
//! - Oh My Pi, on macOS and Linux: `~/.omp/agent/sessions/<folder>/<file>.jsonl`, the one session
//!   transcript the process holds open.

use super::super::{RunAnchor, RunProbe};
use super::{
    directories_since, json_file, process_started, rfc3339_milliseconds, session, since, sole,
    text, unix_milliseconds, written_since,
};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use serde::Deserialize;
use std::path::Path;

#[cfg(all(test, windows))]
mod tests;

/// The Antigravity conversations, those that started last, whose presence locks are read on
/// Windows: a person returns with `/resume` to one of the latest.
#[cfg(windows)]
const MAXIMUM_RESUMABLE: usize = 256;

pub(super) fn reads(provider: AgentResumeProvider) -> bool {
    use AgentResumeProvider as P;
    matches!(
        provider,
        P::ClaudeCode
            | P::Grok
            | P::QwenCode
            | P::GitHubCopilot
            | P::Cline
            | P::Kimi
            | P::Antigravity
    ) || (cfg!(unix) && provider == P::Omp)
}

pub(super) fn read(home: &Path, probe: &RunProbe) -> Option<RetainedAgentSession> {
    use AgentResumeProvider as P;
    let processes = probe.processes.as_slice();
    match probe.provider {
        P::ClaudeCode => super::claude::read(processes),
        P::Grok => grok(home, processes),
        P::QwenCode => qwen(home, processes),
        P::GitHubCopilot => copilot(home, processes),
        P::Cline => cline(home, processes),
        P::Kimi => kimi(home, processes),
        P::Antigravity => antigravity(home, processes),
        #[cfg(unix)]
        P::Omp => omp(home, processes),
        _ => None,
    }
}

#[derive(Deserialize)]
struct GrokEntry {
    session_id: String,
    pid: u64,
    opened_at: String,
}

/// Grok keeps one entry per open session; a process that opened several holds the newest.
fn grok(home: &Path, processes: &[RunAnchor]) -> Option<RetainedAgentSession> {
    let entries: Vec<GrokEntry> = json_file(&home.join(".grok").join("active_sessions.json"))?;
    entries
        .into_iter()
        .filter_map(|entry| {
            let opened = rfc3339_milliseconds(&entry.opened_at)?;
            since(opened, process_started(processes, entry.pid)?).then_some((opened, entry))
        })
        .max_by_key(|(opened, _)| *opened)
        .and_then(|(_, entry)| session(AgentResumeProvider::Grok, &entry.session_id))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct QwenEntry {
    pid: u64,
    session_id: String,
    started_at: u64,
    kind: String,
}

fn qwen(home: &Path, processes: &[RunAnchor]) -> Option<RetainedAgentSession> {
    let directory = home.join(".qwen").join("sessions");
    sole(processes.iter().filter_map(|process| {
        let entry: QwenEntry = json_file(&directory.join(format!("{}.json", process.pid)))?;
        let started = unix_milliseconds(process.created)?;
        (entry.pid == u64::from(process.pid)
            && entry.kind == "tui"
            && since(entry.started_at, started))
        .then(|| session(AgentResumeProvider::QwenCode, &entry.session_id))
        .flatten()
    }))
}

/// Copilot locks each session it holds open with `inuse.<pid>.lock`, holding its process id, in
/// that session's folder; a new lock adds an entry there, so only folders written since the run
/// started are looked in. Copilot writes the session's `events.jsonl` with its first message and
/// cannot resume a session without one.
fn copilot(home: &Path, processes: &[RunAnchor]) -> Option<RetainedAgentSession> {
    let state = home.join(".copilot").join("session-state");
    let started = unix_milliseconds(processes.first()?.created)?;
    sole(
        directories_since(&state, started)
            .into_iter()
            .filter_map(|(name, folder)| {
                processes.iter().find_map(|process| {
                    let lock = folder.join(format!("inuse.{}.lock", process.pid));
                    let metadata = std::fs::metadata(&lock).ok()?;
                    let created = super::created(&metadata)?;
                    let holder = std::fs::read_to_string(&lock).ok()?;
                    (metadata.len() <= 32
                        && holder.trim_end() == process.pid.to_string()
                        && since(created, unix_milliseconds(process.created)?)
                        && folder.join("events.jsonl").is_file())
                    .then(|| session(AgentResumeProvider::GitHubCopilot, &name))
                    .flatten()
                })
            }),
    )
}

/// Cline names each session by its start in Unix milliseconds, so only sessions named for a time
/// since the run started are read; a process that started several holds the newest.
fn cline(home: &Path, processes: &[RunAnchor]) -> Option<RetainedAgentSession> {
    let sessions = home.join(".cline").join("data").join("sessions");
    let started = unix_milliseconds(processes.first()?.created)?;
    super::listed(&sessions)
        .into_iter()
        .filter(|(name, _, metadata)| {
            metadata.is_dir()
                && name
                    .get(..13)
                    .and_then(|digits| digits.parse::<u64>().ok())
                    .is_some_and(|named| since(named, started))
        })
        .filter_map(|(name, folder, _)| {
            let record: serde_json::Value = json_file(&folder.join(format!("{name}.json")))?;
            let pid = record.get("pid")?.as_u64()?;
            let begun = rfc3339_milliseconds(text(&record, "started_at")?)?;
            let own = text(&record, "session_id")? == name
                && since(begun, process_started(processes, pid)?);
            own.then(|| Some((begun, session(AgentResumeProvider::Cline, &name)?)))
                .flatten()
        })
        .max_by_key(|(begun, _)| *begun)
        .map(|(_, session)| session)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct KimiMarker {
    version: u64,
    pid: u64,
    started_at: u64,
}

/// Kimi marks each session a process holds open with `presence/<pid>-<id>.json` in that session's
/// folder, naming the process and the Unix millisecond it started, and removes the marker once the
/// process leaves the session or exits. Adding a marker rewrites the `presence` folder, so only
/// folders written since the run started are read; a marker a crashed process left names a start
/// before any later process with its ID.
fn kimi(home: &Path, processes: &[RunAnchor]) -> Option<RetainedAgentSession> {
    let started = unix_milliseconds(processes.first()?.created)?;
    let sessions = home.join(".kimi-code").join("sessions");
    sole(
        super::listed(&sessions)
            .into_iter()
            .filter(|(_, _, metadata)| metadata.is_dir())
            .flat_map(|(_, folder, _)| super::listed(&folder))
            .filter(|(name, _, metadata)| metadata.is_dir() && name.starts_with("session_"))
            .filter(|(_, folder, _)| {
                let presence = folder.join("presence");
                written_since(&presence, started)
                    && super::listed(&presence)
                        .iter()
                        .any(|(name, marker, metadata)| {
                            metadata.is_file() && kimi_marks(name, marker, processes)
                        })
            })
            .filter_map(|(name, _, _)| session(AgentResumeProvider::Kimi, &name)),
    )
}

/// Whether the presence marker `name` at `path` names one of `processes`, recording a start not
/// before that process's creation.
fn kimi_marks(name: &str, path: &Path, processes: &[RunAnchor]) -> bool {
    let Some(pid) = name
        .strip_suffix(".json")
        .and_then(|stem| stem.split_once('-'))
        .and_then(|(pid, _)| pid.parse::<u64>().ok())
    else {
        return false;
    };
    process_started(processes, pid).is_some_and(|created| {
        json_file::<KimiMarker>(path).is_some_and(|marker| {
            marker.version == 1 && marker.pid == pid && since(marker.started_at, created)
        })
    })
}

/// Antigravity holds the presence lock of the conversation it runs, `presence/<id>.lock`, open for
/// as long as it runs it, and the lock is empty; so the run's conversation is the one whose lock its
/// processes hold.
fn antigravity(home: &Path, processes: &[RunAnchor]) -> Option<RetainedAgentSession> {
    let presence = home
        .join(".gemini")
        .join("antigravity-cli")
        .join("presence");
    sole(
        antigravity_held(&presence, processes)?
            .iter()
            .filter_map(|id| session(AgentResumeProvider::Antigravity, id)),
    )
}

/// The conversations whose presence lock in `presence` one of `processes` holds open: none when no
/// process's open files could be read.
#[cfg(unix)]
pub(super) fn antigravity_held(presence: &Path, processes: &[RunAnchor]) -> Option<Vec<String>> {
    let mut read = false;
    let mut held = Vec::new();
    for process in processes {
        let Some(names) =
            orchbee_local_runtime::open_files_in((process.pid, process.created), presence)
        else {
            continue;
        };
        read = true;
        held.extend(names.iter().filter_map(|name| {
            let id = name.to_str()?.strip_suffix(".lock")?;
            session(AgentResumeProvider::Antigravity, id).map(|_| id.to_owned())
        }));
    }
    read.then_some(held)
}

/// The conversations whose presence lock in `presence` one of `processes` holds open: none when
/// Windows cannot name the holders. Windows names a file's holders rather than a process's files,
/// so only the locks that another handle holds locked now, among the [`MAXIMUM_RESUMABLE`] that
/// started last, are asked about.
#[cfg(windows)]
pub(super) fn antigravity_held(presence: &Path, processes: &[RunAnchor]) -> Option<Vec<String>> {
    let mut locks: Vec<_> = super::listed(presence)
        .into_iter()
        .filter_map(|(name, path, metadata)| {
            let id = name.strip_suffix(".lock")?;
            let id = session(AgentResumeProvider::Antigravity, id)?;
            metadata.is_file().then_some(())?;
            Some((super::created(&metadata)?, id, path))
        })
        .collect();
    locks.sort_unstable_by_key(|(made, _, _)| std::cmp::Reverse(*made));
    let (ids, files): (Vec<_>, Vec<_>) = locks
        .into_iter()
        .take(MAXIMUM_RESUMABLE)
        .filter(|(_, _, path)| locked(path))
        .map(|(_, id, path)| (id, path))
        .unzip();
    let processes: Vec<_> = processes
        .iter()
        .map(|process| (process.pid, process.created))
        .collect();
    let held = orchbee_local_runtime::files_held_by(&files, &processes)?;
    Some(
        ids.into_iter()
            .zip(files)
            .filter(|(_, file)| held.contains(file))
            .map(|(id, _)| id.session_id().to_owned())
            .collect(),
    )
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

/// Oh My Pi holds the transcript of the session it writes open from the session's first write until
/// it leaves the session, as `<folder>/<file>.jsonl` directly under its sessions folder, its
/// subagents' a level deeper; the transcript's `session` line names the session.
#[cfg(unix)]
fn omp(home: &Path, processes: &[RunAnchor]) -> Option<RetainedAgentSession> {
    let sessions = home.join(".omp").join("agent").join("sessions");
    sole(
        processes
            .iter()
            .filter_map(|process| {
                orchbee_local_runtime::open_files_beneath((process.pid, process.created), &sessions)
            })
            .flatten()
            .filter(|relative| {
                relative.components().count() == 2
                    && relative
                        .extension()
                        .is_some_and(|extension| extension == "jsonl")
            })
            .filter_map(|relative| {
                let header = super::leading_lines(&sessions.join(relative), 2)
                    .into_iter()
                    .find(|line| text(line, "type") == Some("session"))?;
                session(AgentResumeProvider::Omp, text(&header, "id")?)
            }),
    )
}
