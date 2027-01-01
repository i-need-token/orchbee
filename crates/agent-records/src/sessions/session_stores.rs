//! The session stores of Agents that keep no run table: a run's session is the one session the store
//! holds for the run's directory that was written since the run started, and since any other run of
//! the Agent left that directory, which may have written the others. The caller withholds a directory
//! another run of the same Agent shares now, and takes none of several. Only sessions a run adds or
//! rewrites count: a store layout that files new sessions under per-directory folders is read through
//! the folders written since the run started, so a session reopened from an older folder inside the
//! Agent is not seen.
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
//! - OpenCode: the tabs `~/.local/state/opencode/latest/tui/tabs.json` keeps for the directory, when
//!   that file was written since the run started. Every OpenCode writes it. OpenCode 1.x keeps none,
//!   but a table of its [database](tables), as Kilo and MiniMax Code do.
//! - Cline: `~/.cline/data/sessions/<session>/<session>.json`, of an interactive session of the
//!   terminal interface, with its `cwd`.

use super::{named, run_tables::cline_begun_since};
use crate::{
    Agent, RunAnchor, codex,
    files::{
        directories_since, files_since, json_file, leading_lines, listed, modified, same_directory,
        tail_text, text, written_since,
    },
    times::{rfc3339_milliseconds, since},
};
use std::path::{Path, PathBuf};

mod tables;
#[cfg(test)]
mod tests;

/// How long an Agent may go on writing a session after its run was seen to leave, as one does whose
/// terminal was closed under it.
const LEAVING_MILLISECONDS: u64 = 5_000;
/// How much of its end tells when a Gemini session last went on.
const GEMINI_END_BYTES: u64 = 64 * 1024;

/// The directory a run has to itself now, and what tells the run's sessions there from others'.
pub(super) struct Place<'a> {
    pub(super) directory: &'a str,
    /// When the run started, in Unix milliseconds.
    pub(super) started: u64,
    /// When another run of the Agent last left the directory, in Unix milliseconds.
    pub(super) neighbour_left: Option<u64>,
    /// The run's processes, and those of the Agent's other runs in any directory.
    pub(super) processes: &'a [RunAnchor],
    pub(super) others: &'a [RunAnchor],
}

impl Place<'_> {
    /// Since when only the run can have written a session there.
    fn alone(&self) -> u64 {
        let left = self.neighbour_left.unwrap_or(0);
        self.started.max(left + LEAVING_MILLISECONDS)
    }
}

/// The sessions one Agent's store holds in a home folder for a run at a place.
type Store = fn(&Path, &Place<'_>) -> Vec<String>;

/// The store of `agent`, if it keeps one that is read here.
pub(super) fn of(agent: Agent) -> Option<Store> {
    Some(match agent {
        Agent::Codex => |home, place| {
            codex::stored_sessions(home, place.directory, place.started, place.neighbour_left)
        },
        Agent::Pi => |home, place| headed(&home.join(".pi").join("agent").join("sessions"), place),
        Agent::Omp => {
            |home, place| headed(&home.join(".omp").join("agent").join("sessions"), place)
        }
        Agent::Droid => |home, place| headed(&home.join(".factory").join("sessions"), place),
        Agent::QoderCli => qoder,
        Agent::Kimi => kimi,
        Agent::Gemini => gemini,
        Agent::Antigravity => |home, place| antigravity(home, place).into_iter().collect(),
        Agent::OpenCode => |home, place| {
            (opencode(home, place).filter(|tabs| !tabs.is_empty()))
                .unwrap_or_else(|| tables::opencode(home, place))
        },
        Agent::Kilo => tables::kilo,
        Agent::Cline => cline,
        Agent::MinimaxCode => tables::minimax,
        _ => return None,
    })
}

/// The JSON Lines session files under `root`'s per-directory folders that only the run at `place`
/// can have written.
fn folder_files(root: &Path, place: &Place<'_>) -> Vec<PathBuf> {
    directories_since(root, place.started)
        .into_iter()
        .flat_map(|(_, folder)| files_since(&folder, ".jsonl", place.alone()))
        .collect()
}

/// Pi, Oh My Pi and Droid: the first of a file's two leading lines that carries both `id` and
/// `cwd` is its header.
fn headed(root: &Path, place: &Place<'_>) -> Vec<String> {
    folder_files(root, place)
        .iter()
        .filter_map(|path| {
            let header = leading_lines(path, 2)
                .into_iter()
                .find(|line| text(line, "id").is_some() && text(line, "cwd").is_some())?;
            same_directory(text(&header, "cwd")?, place.directory)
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

fn qoder(home: &Path, place: &Place<'_>) -> Vec<String> {
    QODER_EDITIONS
        .into_iter()
        .flat_map(|(folder, _)| folder_files(&home.join(folder).join("projects"), place))
        .collect::<Vec<_>>()
        .iter()
        .filter_map(|path| {
            let line = leading_lines(path, 1).into_iter().next()?;
            let own = line.get("directories")?.as_array()?.first()?.as_str()?;
            same_directory(own, place.directory)
                .then(|| named(text(&line, "sessionId")?))
                .flatten()
        })
        .collect()
}

fn kimi(home: &Path, place: &Place<'_>) -> Vec<String> {
    directories_since(&home.join(".kimi-code").join("sessions"), place.started)
        .into_iter()
        .flat_map(|(_, folder)| listed(&folder))
        .filter(|(name, _, metadata)| metadata.is_dir() && name.starts_with("session_"))
        .filter_map(|(name, folder, _)| {
            let path = folder.join("state.json");
            if !written_since(&path, place.alone()) {
                return None;
            }
            let state: serde_json::Value = json_file(&path)?;
            (text(&state, "id")? == name && same_directory(text(&state, "cwd")?, place.directory))
                .then(|| named(&name))
                .flatten()
        })
        .collect()
}

fn gemini(home: &Path, place: &Place<'_>) -> Vec<String> {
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
                    .filter(|(path, _)| same_directory(path, place.directory))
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
                && modified(metadata).is_some_and(|written| since(written, place.alone()))
        })
        .filter_map(|(_, path, _)| {
            let line = leading_lines(&path, 1).into_iter().next()?;
            let own = text(&line, "kind").is_none_or(|kind| kind == "main")
                && since(gemini_updated(&path)?, place.alone());
            own.then(|| named(text(&line, "sessionId")?)).flatten()
        })
        .collect()
}

/// When a message was last added to the session in the file at `path`, as the line after it says. The
/// file's own time tells less: a Gemini that starts adds a summary to the directory's session before.
fn gemini_updated(path: &Path) -> Option<u64> {
    let end = tail_text(path, GEMINI_END_BYTES).ok()?;
    end.lines().rev().find_map(|line| {
        let line: serde_json::Value = serde_json::from_str(line).ok()?;
        rfc3339_milliseconds(text(line.get("$set")?, "lastUpdated")?)
    })
}

/// A run that finds Cline's background process leaves its session to that one, whose process id the
/// record then names. What a run that left was at work on may go on there, so only a session begun
/// since the run is alone counts. Cline's other programs leave theirs there too.
fn cline(home: &Path, place: &Place<'_>) -> Vec<String> {
    listed(&home.join(".cline").join("data").join("sessions"))
        .into_iter()
        .filter(|(name, _, metadata)| metadata.is_dir() && cline_begun_since(name, place.alone()))
        .filter_map(|(name, folder, _)| {
            let record: serde_json::Value = json_file(&folder.join(format!("{name}.json")))?;
            let own = text(&record, "session_id")? == name
                && text(&record, "source")? == "cli"
                && record.get("interactive")?.as_bool()?
                && same_directory(text(&record, "cwd")?, place.directory);
            own.then(|| named(&name)).flatten()
        })
        .collect()
}

fn antigravity(home: &Path, place: &Place<'_>) -> Option<String> {
    let root = home.join(".gemini").join("antigravity-cli");
    let last: serde_json::Value = json_file(&root.join("cache").join("last_conversations.json"))?;
    let id = sole_text(
        last.as_object()?
            .iter()
            .filter(|(path, _)| same_directory(path, place.directory))
            .filter_map(|(_, id)| id.as_str()),
    )?;
    let id = named(id)?;
    let lock = root.join("presence").join(format!("{id}.lock"));
    written_since(&lock, place.alone()).then_some(id)
}

/// One that runs elsewhere gives the file its time too, so a tab that one who left may have opened
/// counts only while there is none.
fn opencode(home: &Path, place: &Place<'_>) -> Option<Vec<String>> {
    let path = home
        .join(".local")
        .join("state")
        .join("opencode")
        .join("latest")
        .join("tui")
        .join("tabs.json");
    let alone = place.alone();
    let only = place.others.is_empty() || alone == place.started;
    if !only || !written_since(&path, alone) {
        return None;
    }
    let tabs: serde_json::Value = json_file(&path)?;
    let entries: Vec<_> = tabs
        .get("cwd")?
        .as_object()?
        .iter()
        .filter(|(path, _)| same_directory(path, place.directory))
        .collect();
    let [(_, entry)] = entries.as_slice() else {
        return None;
    };
    let tabs = entry.get("tabs")?.as_array()?;
    let sessions = tabs.iter().filter_map(|tab| named(text(tab, "sessionID")?));
    Some(sessions.collect())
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
