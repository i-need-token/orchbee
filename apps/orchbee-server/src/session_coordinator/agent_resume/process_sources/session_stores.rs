//! The session stores of Agents that keep no run table: a run's session is the one session the store
//! holds for the run's directory that was written since the run started. Several such sessions, or
//! none, give nothing; so does a directory another published run of the same provider shares, which
//! the caller withholds. Where such a run was there and left, only what it cannot have left behind
//! counts: a thread Codex still holds open for a run, and in the other stores what was written since.
//! OpenCode's one file for all its runs tells no writer, so nothing of it is left out. Only sessions
//! a run adds or rewrites count: a store layout that files new sessions under per-directory folders
//! is read through the folders written since the run started, so a session reopened from an older
//! folder inside the Agent is not seen.
//!
//! - Codex: `~/.codex/sessions/<year>/<month>/<day>/rollout-*.jsonl`, whose first line is the
//!   `session_meta` of a user thread with its `id` and `cwd`. A thread Codex holds open since counts
//!   too, also one reopened from an older folder, and then only those still open count.
//! - Pi: `~/.pi/agent/sessions/<folder>/*.jsonl`, and Oh My Pi: `~/.omp/agent/sessions/<folder>/`,
//!   whose `session` line carries `id` and `cwd`.
//! - Droid: `~/.factory/sessions/<folder>/*.jsonl`, whose first line carries `id` and `cwd`.
//! - Qoder CLI: `~/.qoder/projects/<folder>/<sessionId>.jsonl`, whose first line carries `sessionId`
//!   and the `directories` it opened, the first being its own. Its edition for China keeps the same
//!   files under `~/.qoder-cn`.
//! - Kimi: `~/.kimi-code/sessions/<folder>/session_<id>/state.json` with `id` and `cwd`.
//! - Gemini: `~/.gemini/tmp/<project>/chats/session-*.jsonl`, the project named for the directory in
//!   `~/.gemini/projects.json`, whose first line is a `main` session's `sessionId` and whose last
//!   `lastUpdated` says when it last went on.
//! - Antigravity: the conversation `~/.gemini/antigravity-cli/cache/last_conversations.json` names
//!   for the directory, while its `presence/<id>.lock` was written since the run started.
//! - OpenCode 2.x: the one tab `~/.local/state/opencode/latest/tui/tabs.json` keeps for the
//!   directory, when that file was written since the run started.
//! - OpenCode 1.x, which keeps no such file, and Kilo: the table `session` of
//!   `~/.local/share/opencode/opencode.db` and of `~/.local/share/kilo/kilo.db`, whose rows name each
//!   session, its folder, the session that started it and when it was last written.
//! - Cline: `~/.cline/data/sessions/<session>/<session>.json` with `session_id` and `cwd`, where its
//!   `pid` is the background hub's, which `~/.cline/data/locks/hub/*.json` names. A run that finds
//!   the hub there has it hold the session, so the run table knows no process of the run's.
//! - MiniMax Code: the table `local_runtime_sessions` of `~/.minimax/v2/sqlite/runtime-state.sqlite`,
//!   whose rows name each session, its folder, its kind and when it was last written.

use super::sqlite_table::{self, Log, Value};
use super::{
    RunAnchor, directories_since, files_since, json_file, leading_lines, same_directory, session,
    sole, text, written_since,
};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use std::path::{Path, PathBuf};

#[cfg(test)]
mod tests;

pub(super) fn reads(provider: AgentResumeProvider) -> bool {
    use AgentResumeProvider as P;
    matches!(
        provider,
        P::Codex
            | P::Pi
            | P::Omp
            | P::Droid
            | P::QoderCli
            | P::Kimi
            | P::Gemini
            | P::Antigravity
            | P::OpenCode
            | P::Kilo
            | P::Cline
            | P::MinimaxCode
    )
}

/// The sole session of `provider`'s store in `directory` that a run which started at `started` may
/// have written, beside which another run of that provider was there until `left`; both Unix
/// milliseconds. A folder counts by `started`, since a file in it that goes on leaves the folder's
/// own time as it was.
pub(super) fn read(
    home: &Path,
    provider: AgentResumeProvider,
    directory: &str,
    started: u64,
    left: Option<u64>,
) -> Option<RetainedAgentSession> {
    use AgentResumeProvider as P;
    // Just past the second by which times compare loosely.
    let written = left.map_or(started, |left| started.max(left.saturating_add(1_001)));
    let found = match provider {
        P::Codex => super::codex::stored_sessions(home, directory, started, left)
            .iter()
            .filter_map(|id| session(provider, id))
            .collect(),
        P::Pi => headed(
            &home.join(".pi").join("agent").join("sessions"),
            provider,
            directory,
            started,
            written,
        ),
        P::Omp => headed(
            &home.join(".omp").join("agent").join("sessions"),
            provider,
            directory,
            started,
            written,
        ),
        P::Droid => headed(
            &home.join(".factory").join("sessions"),
            provider,
            directory,
            started,
            written,
        ),
        P::QoderCli => qoder(home, directory, started, written),
        P::Kimi => kimi(home, directory, started, written),
        P::Gemini => gemini(home, directory, written),
        P::Antigravity => return antigravity(home, directory, written),
        // Every OpenCode of the account writes the one file, so its time tells nothing of who wrote
        // the tab of this directory.
        P::OpenCode if opencode_tabs(home).exists() => return opencode(home, directory, started),
        P::OpenCode => opencode_table(home, "opencode", provider, directory, written)?,
        P::Kilo => opencode_table(home, "kilo", provider, directory, written)?,
        P::Cline => cline(home, directory, started, written),
        P::MinimaxCode => minimax(home, directory, written)?,
        _ => return None,
    };
    sole(found)
}

/// The JSON Lines session files written since `written` under `root`'s per-directory folders that
/// gained one since `started`.
fn folder_files(root: &Path, started: u64, written: u64) -> Vec<PathBuf> {
    directories_since(root, started)
        .into_iter()
        .flat_map(|(_, folder)| files_since(&folder, ".jsonl", written))
        .collect()
}

/// Pi, Oh My Pi and Droid: the first of a file's two leading lines that carries both `id` and
/// `cwd` is its header.
fn headed(
    root: &Path,
    provider: AgentResumeProvider,
    directory: &str,
    started: u64,
    written: u64,
) -> Vec<RetainedAgentSession> {
    folder_files(root, started, written)
        .iter()
        .filter_map(|path| {
            let header = leading_lines(path, 2)
                .into_iter()
                .find(|line| text(line, "id").is_some() && text(line, "cwd").is_some())?;
            same_directory(text(&header, "cwd")?, directory)
                .then(|| session(provider, text(&header, "id")?))
                .flatten()
        })
        .collect()
}

/// The folder and the program of each edition of Qoder CLI. A person may have both.
const QODER_EDITIONS: [(&str, &str); 2] = [(".qoder", "qodercli"), (".qoder-cn", "qoderclicn")];

/// The program of the edition that holds the conversation `id`, the international one unless only
/// the other does.
pub(crate) fn qoder_program(id: &str) -> &'static str {
    let file = format!("{id}.jsonl");
    std::env::home_dir()
        .and_then(|home| {
            QODER_EDITIONS.into_iter().find(|(folder, _)| {
                super::listed(&home.join(folder).join("projects"))
                    .iter()
                    .any(|(_, project, _)| project.join(&file).is_file())
            })
        })
        .map_or(QODER_EDITIONS[0].1, |(_, program)| program)
}

fn qoder(home: &Path, directory: &str, started: u64, written: u64) -> Vec<RetainedAgentSession> {
    QODER_EDITIONS
        .into_iter()
        .flat_map(|(folder, _)| folder_files(&home.join(folder).join("projects"), started, written))
        .collect::<Vec<_>>()
        .iter()
        .filter_map(|path| {
            let line = leading_lines(path, 1).into_iter().next()?;
            let own = line.get("directories")?.as_array()?.first()?.as_str()?;
            same_directory(own, directory)
                .then(|| session(AgentResumeProvider::QoderCli, text(&line, "sessionId")?))
                .flatten()
        })
        .collect()
}

fn kimi(home: &Path, directory: &str, started: u64, written: u64) -> Vec<RetainedAgentSession> {
    directories_since(&home.join(".kimi-code").join("sessions"), started)
        .into_iter()
        .flat_map(|(_, folder)| super::listed(&folder))
        .filter(|(name, _, metadata)| metadata.is_dir() && name.starts_with("session_"))
        .filter_map(|(name, folder, _)| {
            let path = folder.join("state.json");
            if !written_since(&path, written) {
                return None;
            }
            let state: serde_json::Value = json_file(&path)?;
            (text(&state, "id")? == name && same_directory(text(&state, "cwd")?, directory))
                .then(|| session(AgentResumeProvider::Kimi, &name))
                .flatten()
        })
        .collect()
}

fn gemini(home: &Path, directory: &str, since: u64) -> Vec<RetainedAgentSession> {
    let root = home.join(".gemini");
    let Some(projects) = json_file::<serde_json::Value>(&root.join("projects.json")) else {
        return Vec::new();
    };
    let Some(project) = projects
        .get("projects")
        .and_then(serde_json::Value::as_object)
        .and_then(|projects| {
            sole_text(
                projects
                    .iter()
                    .filter(|(path, _)| same_directory(path, directory))
                    .filter_map(|(_, name)| name.as_str()),
            )
        })
        .filter(|name| plain_name(name))
    else {
        return Vec::new();
    };
    let chats = root.join("tmp").join(project).join("chats");
    super::listed(&chats)
        .into_iter()
        .filter(|(name, _, metadata)| {
            metadata.is_file()
                && name.starts_with("session-")
                && super::modified(metadata).is_some_and(|written| super::since(written, since))
        })
        .filter_map(|(_, path, _)| {
            let line = leading_lines(&path, 1).into_iter().next()?;
            let main = text(&line, "kind").is_none_or(|kind| kind == "main")
                && gemini_updated(&path).is_none_or(|updated| super::since(updated, since));
            main.then(|| session(AgentResumeProvider::Gemini, text(&line, "sessionId")?))
                .flatten()
        })
        .collect()
}

/// When the session in the file at `path` last went on, where the file's end says so. As Gemini
/// starts it adds a summary to the folder's session before, which changes that file's time alone.
fn gemini_updated(path: &Path) -> Option<u64> {
    const END_BYTES: u64 = 64 * 1024;
    let end = super::conversations::tail_text(path, END_BYTES).ok()?;
    end.lines().rev().find_map(|line| {
        let line: serde_json::Value = serde_json::from_str(line).ok()?;
        super::rfc3339_milliseconds(text(line.get("$set")?, "lastUpdated")?)
    })
}

fn cline(home: &Path, directory: &str, started: u64, written: u64) -> Vec<RetainedAgentSession> {
    let data = home.join(".cline").join("data");
    let process = |record: &serde_json::Value| record.get("pid")?.as_u64();
    let hubs: Vec<u64> = super::listed(&data.join("locks").join("hub"))
        .into_iter()
        .filter(|(name, _, _)| name.ends_with(".json"))
        .filter_map(|(_, path, _)| process(&json_file(&path)?))
        .collect();
    if hubs.is_empty() {
        return Vec::new();
    }
    super::listed(&data.join("sessions"))
        .into_iter()
        .filter(|(name, _, metadata)| metadata.is_dir() && super::cline_since(name, started))
        .filter_map(|(name, folder, _)| {
            let path = folder.join(format!("{name}.json"));
            if !written_since(&path, written) {
                return None;
            }
            let record: serde_json::Value = json_file(&path)?;
            let own = text(&record, "session_id")? == name
                && record.get("interactive")?.as_bool()?
                && hubs.contains(&process(&record)?)
                && same_directory(text(&record, "cwd")?, directory);
            own.then(|| session(AgentResumeProvider::Cline, &name))
                .flatten()
        })
        .collect()
}

fn antigravity(home: &Path, directory: &str, since: u64) -> Option<RetainedAgentSession> {
    let root = home.join(".gemini").join("antigravity-cli");
    let last: serde_json::Value = json_file(&root.join("cache").join("last_conversations.json"))?;
    let id = sole_text(
        last.as_object()?
            .iter()
            .filter(|(path, _)| same_directory(path, directory))
            .filter_map(|(_, id)| id.as_str()),
    )?;
    let reference = session(AgentResumeProvider::Antigravity, id)?;
    written_since(&root.join("presence").join(format!("{id}.lock")), since).then_some(reference)
}

fn opencode(home: &Path, directory: &str, started: u64) -> Option<RetainedAgentSession> {
    let path = opencode_tabs(home);
    if !written_since(&path, started) {
        return None;
    }
    let tabs: serde_json::Value = json_file(&path)?;
    let entries: Vec<_> = tabs
        .get("cwd")?
        .as_object()?
        .iter()
        .filter(|(path, _)| same_directory(path, directory))
        .collect();
    let [(_, entry)] = entries.as_slice() else {
        return None;
    };
    let [tab] = entry.get("tabs")?.as_array()?.as_slice() else {
        return None;
    };
    session(AgentResumeProvider::OpenCode, text(tab, "sessionID")?)
}

/// The file OpenCode 2.x keeps its tabs in; OpenCode 1.x keeps none.
fn opencode_tabs(home: &Path) -> PathBuf {
    home.join(".local")
        .join("state")
        .join("opencode")
        .join("latest")
        .join("tui")
        .join("tabs.json")
}

/// The sessions of `directory` written since `since` in the database `program`, OpenCode 1.x or Kilo,
/// keeps; two stand for any number. None where the table does not tell. A subagent's session has a
/// parent, and one the person put away is archived: neither is the one a run shows.
fn opencode_table(
    home: &Path,
    program: &str,
    provider: AgentResumeProvider,
    directory: &str,
    since: u64,
) -> Option<Vec<RetainedAgentSession>> {
    let database = (home.join(".local").join("share"))
        .join(program)
        .join(format!("{program}.db"));
    let wanted = [
        "time_updated",
        "directory",
        "parent_id",
        "time_archived",
        "id",
    ];
    let mut found = Some(Vec::new());
    let read = sqlite_table::columns(&database, "session", wanted, &mut Log::default(), |row| {
        let Some(sessions) = &mut found else {
            return;
        };
        match opencode_session(&row, provider, directory, since) {
            Some(Some(session)) if sessions.len() < 2 => sessions.push(session),
            Some(_) => {}
            None => found = None,
        }
    });
    found.filter(|_| matches!(read, Ok(true)))
}

/// The session `row` holds, where it is one of `directory` that a run could show, written since
/// `since`. The outer none stands for a row that tells nothing certain.
fn opencode_session(
    row: &[Option<Value>; 5],
    provider: AgentResumeProvider,
    directory: &str,
    since: u64,
) -> Option<Option<RetainedAgentSession>> {
    let [Some(Value::Integer(written)), folder, parent, archived, id] = row else {
        return None;
    };
    if !super::since(u64::try_from(*written).ok()?, since)
        || !same_directory(word(folder)?, directory)
    {
        return Some(None);
    }
    match (parent, archived) {
        (Some(Value::Other), Some(Value::Other)) => session(provider, word(id)?).map(Some),
        (Some(Value::Bytes(_)), _) | (_, Some(Value::Integer(_))) => Some(None),
        _ => None,
    }
}

/// The leases the programs of MiniMax Code keep, each with the process it names, if it names one,
/// and its lock. Each program keeps `<instance>.owner`, whose first line is its process id, until it
/// ends, and as long as it runs writes the time of the `.lock` beside it anew.
fn minimax_leases(home: &Path) -> Vec<(Option<u32>, PathBuf)> {
    let leases = (home.join(".minimax").join("v2")).join("runtime-owner-leases");
    super::listed(&leases)
        .into_iter()
        .filter(|(name, ..)| name.ends_with(".owner"))
        .map(|(name, lease, _)| {
            let lease = super::small_file(&lease).unwrap_or_default();
            let process = (lease.split(|byte| *byte == b'\n').next())
                .and_then(|line| std::str::from_utf8(line).ok()?.trim().parse().ok());
            (process, leases.join(format!("{name}.lock")))
        })
        .collect()
}

/// Whether one of the run's own `processes` keeps a lease, so that this build sees the leases where
/// the MiniMax Code that runs there keeps them.
pub(super) fn minimax_leased(home: &Path, processes: &[RunAnchor]) -> bool {
    let own = |process| processes.iter().any(|run| Some(run.pid) == process);
    minimax_leases(home)
        .into_iter()
        .any(|(process, _)| own(process))
}

/// Whether a program of MiniMax Code's that is none of `runs` may run now, such as its desktop
/// application, its ACP server or `mcode exec`, which hold their conversations in the same table and
/// leave no mark there of which program did.
pub(super) fn minimax_beside(home: &Path, runs: &[RunAnchor]) -> bool {
    /// How long a program lets the time of its lock grow old, by MiniMax Code's own rule.
    const STALE_MILLISECONDS: u64 = 10_000;
    let now = super::system_milliseconds(Ok(std::time::SystemTime::now())).unwrap_or(0);
    minimax_leases(home).into_iter().any(|(process, lock)| {
        // One that is late with its lock may run on: it ended only once its process is gone too.
        let ended = || {
            process.is_some_and(|process| orchbee_local_runtime::live_process(process).is_none())
                && !written_since(&lock, now.saturating_sub(STALE_MILLISECONDS))
        };
        !runs.iter().any(|run| Some(run.pid) == process) && !ended()
    })
}

/// The conversations of `directory` written since `since` that a person holds in MiniMax Code, two
/// of them at most. None where one there may be another kind of conversation, or a row reads as none
/// this build knows, so that nothing tells which one the run holds.
fn minimax(home: &Path, directory: &str, since: u64) -> Option<Vec<RetainedAgentSession>> {
    let database = (home.join(".minimax").join("v2"))
        .join("sqlite")
        .join("runtime-state.sqlite");
    let wanted = [
        "updated_at_ms",
        "columnar_version",
        "workspace_dir",
        "parent_session_id",
        "archived",
        "session_kind",
        "visibility",
        "session_id",
    ];
    let mut found = Some(Vec::new());
    let table = "local_runtime_sessions";
    let read = sqlite_table::columns(&database, table, wanted, &mut Log::default(), |row| {
        let Some(sessions) = &mut found else {
            return;
        };
        match minimax_session(&row, directory, since) {
            Some(Some(session)) if sessions.len() < 2 => sessions.push(session),
            Some(_) => {}
            None => found = None,
        }
    });
    found.filter(|_| matches!(read, Ok(true)))
}

/// The conversation of `directory` written since `since` that `row` of MiniMax Code's table holds,
/// if it is one a person holds: no subagent's or side conversation, which has a parent, and no
/// scheduled, channel or task one. None at all where the row does not tell.
fn minimax_session(
    row: &[Option<Value>; 8],
    directory: &str,
    since: u64,
) -> Option<Option<RetainedAgentSession>> {
    /// The form of a row whose columns, and not its JSON text alone, tell what it holds.
    const VERSION: i64 = 3;
    let [
        Some(Value::Integer(written)),
        version,
        folder,
        parent,
        archived,
        kind,
        visibility,
        id,
    ] = row
    else {
        return None;
    };
    if !super::since(u64::try_from(*written).ok()?, since) {
        return Some(None);
    }
    if *version != Some(Value::Integer(VERSION)) {
        return None;
    }
    if !same_directory(word(folder)?, directory) {
        return Some(None);
    }
    match (parent, archived) {
        (Some(Value::Other), Some(Value::Integer(0))) => {}
        (Some(Value::Bytes(_)), _) | (_, Some(Value::Integer(1))) => return Some(None),
        _ => return None,
    }
    match (word(kind)?, word(visibility)?) {
        ("conversation", "visible") => {
            session(AgentResumeProvider::MinimaxCode, word(id)?).map(Some)
        }
        ("task" | "peek" | "channel" | "cron", _) => Some(None),
        _ => None,
    }
}

/// The text a column holds.
fn word(value: &Option<Value>) -> Option<&str> {
    match value {
        Some(Value::Bytes(bytes)) => std::str::from_utf8(bytes).ok(),
        _ => None,
    }
}

/// The one distinct text of `found`, or none.
fn sole_text<'a>(found: impl IntoIterator<Item = &'a str>) -> Option<&'a str> {
    let mut found = found.into_iter();
    let first = found.next()?;
    found.all(|other| other == first).then_some(first)
}

/// A folder name that stays inside its parent.
fn plain_name(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".." && !name.contains(['/', '\\', ':'])
}
