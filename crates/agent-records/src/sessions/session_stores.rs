//! The session stores of Agents that keep no run table: a run's session is the one session the store
//! holds for the run's directory that was written since the run started. Several such sessions, or
//! none, give nothing; so does a directory another run of the same Agent shares, which the
//! caller withholds. Only sessions a run adds or rewrites count: a store layout that files new
//! sessions under per-directory folders is read through the folders written since the run started,
//! so a session reopened from an older folder inside the Agent is not seen.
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
//!   `~/.gemini/projects.json`, whose first line is a `main` session's `sessionId`.
//! - Antigravity: the conversation `~/.gemini/antigravity-cli/cache/last_conversations.json` names
//!   for the directory, while its `presence/<id>.lock` was written since the run started.
//! - OpenCode: the one tab `~/.local/state/opencode/latest/tui/tabs.json` keeps for the directory,
//!   when that file was written since the run started.

use super::{named, sole};
use crate::{
    Agent, codex,
    files::{
        directories_since, files_since, json_file, leading_lines, listed, modified, same_directory,
        text, written_since,
    },
    times::since,
};
use std::path::{Path, PathBuf};

/// The sole session of `agent`'s store in `directory` written since `started`, Unix milliseconds.
pub(super) fn read(home: &Path, agent: Agent, directory: &str, started: u64) -> Option<String> {
    let found = match agent {
        Agent::Codex => codex::stored_sessions(home, directory, started),
        Agent::Pi => headed(
            &home.join(".pi").join("agent").join("sessions"),
            directory,
            started,
        ),
        Agent::Omp => headed(
            &home.join(".omp").join("agent").join("sessions"),
            directory,
            started,
        ),
        Agent::Droid => headed(&home.join(".factory").join("sessions"), directory, started),
        Agent::QoderCli => qoder(home, directory, started),
        Agent::Kimi => kimi(home, directory, started),
        Agent::Gemini => gemini(home, directory, started),
        Agent::Antigravity => return antigravity(home, directory, started),
        Agent::OpenCode => return opencode(home, directory, started),
        _ => return None,
    };
    sole(found)
}

/// The JSON Lines session files under `root`'s per-directory folders written since `started`.
fn folder_files(root: &Path, started: u64) -> Vec<PathBuf> {
    directories_since(root, started)
        .into_iter()
        .flat_map(|(_, folder)| files_since(&folder, ".jsonl", started))
        .collect()
}

/// Pi, Oh My Pi and Droid: the first of a file's two leading lines that carries both `id` and
/// `cwd` is its header.
fn headed(root: &Path, directory: &str, started: u64) -> Vec<String> {
    folder_files(root, started)
        .iter()
        .filter_map(|path| {
            let header = leading_lines(path, 2)
                .into_iter()
                .find(|line| text(line, "id").is_some() && text(line, "cwd").is_some())?;
            same_directory(text(&header, "cwd")?, directory)
                .then(|| named(text(&header, "id")?))
                .flatten()
        })
        .collect()
}

/// The folder and the program of each edition of Qoder CLI. A person may have both.
const QODER_EDITIONS: [(&str, &str); 2] = [(".qoder", "qodercli"), (".qoder-cn", "qoderclicn")];

/// The program of the edition that holds the conversation `id` in the home folder `home`, the
/// international one unless only the other does.
#[must_use]
pub fn qoder_program(home: &Path, id: &str) -> &'static str {
    let file = format!("{id}.jsonl");
    QODER_EDITIONS
        .into_iter()
        .find(|(folder, _)| {
            listed(&home.join(folder).join("projects"))
                .iter()
                .any(|(_, project, _)| project.join(&file).is_file())
        })
        .map_or(QODER_EDITIONS[0].1, |(_, program)| program)
}

fn qoder(home: &Path, directory: &str, started: u64) -> Vec<String> {
    QODER_EDITIONS
        .into_iter()
        .flat_map(|(folder, _)| folder_files(&home.join(folder).join("projects"), started))
        .collect::<Vec<_>>()
        .iter()
        .filter_map(|path| {
            let line = leading_lines(path, 1).into_iter().next()?;
            let own = line.get("directories")?.as_array()?.first()?.as_str()?;
            same_directory(own, directory)
                .then(|| named(text(&line, "sessionId")?))
                .flatten()
        })
        .collect()
}

fn kimi(home: &Path, directory: &str, started: u64) -> Vec<String> {
    directories_since(&home.join(".kimi-code").join("sessions"), started)
        .into_iter()
        .flat_map(|(_, folder)| listed(&folder))
        .filter(|(name, _, metadata)| metadata.is_dir() && name.starts_with("session_"))
        .filter_map(|(name, folder, _)| {
            let path = folder.join("state.json");
            if !written_since(&path, started) {
                return None;
            }
            let state: serde_json::Value = json_file(&path)?;
            (text(&state, "id")? == name && same_directory(text(&state, "cwd")?, directory))
                .then(|| named(&name))
                .flatten()
        })
        .collect()
}

fn gemini(home: &Path, directory: &str, started: u64) -> Vec<String> {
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
    listed(&chats)
        .into_iter()
        .filter(|(name, _, metadata)| {
            metadata.is_file()
                && name.starts_with("session-")
                && modified(metadata).is_some_and(|written| since(written, started))
        })
        .filter_map(|(_, path, _)| {
            let line = leading_lines(&path, 1).into_iter().next()?;
            let main = text(&line, "kind").is_none_or(|kind| kind == "main");
            main.then(|| named(text(&line, "sessionId")?)).flatten()
        })
        .collect()
}

fn antigravity(home: &Path, directory: &str, started: u64) -> Option<String> {
    let root = home.join(".gemini").join("antigravity-cli");
    let last: serde_json::Value = json_file(&root.join("cache").join("last_conversations.json"))?;
    let id = sole_text(
        last.as_object()?
            .iter()
            .filter(|(path, _)| same_directory(path, directory))
            .filter_map(|(_, id)| id.as_str()),
    )?;
    let id = named(id)?;
    written_since(&root.join("presence").join(format!("{id}.lock")), started).then_some(id)
}

fn opencode(home: &Path, directory: &str, started: u64) -> Option<String> {
    let path = home
        .join(".local")
        .join("state")
        .join("opencode")
        .join("latest")
        .join("tui")
        .join("tabs.json");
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
    named(text(tab, "sessionID")?)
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
