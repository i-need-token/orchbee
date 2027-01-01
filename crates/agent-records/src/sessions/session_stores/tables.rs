//! The session stores Agents keep as a table of an SQLite database, which is read from its files alone:
//!
//! - MiniMax Code: the table `local_runtime_sessions` of `~/.minimax/v2/sqlite/runtime-state.sqlite`.
//! - OpenCode 1.x and Kilo: the table `session` of `~/.local/share/opencode/opencode.db` and of
//!   `~/.local/share/kilo/kilo.db`.

use super::{LEAVING_MILLISECONDS, Place, named};
use crate::{
    RunAnchor,
    files::{leading_lines, listed, modified, same_directory},
    sessions::process_started,
    sqlite::{Database, Row},
    times::since,
};
use std::{io, path::Path};

/// How often a read that a write of the Agent ran into is tried again at once.
const TRIES: usize = 3;
/// The most read of one database, its log included.
const MAXIMUM_BYTES: u64 = 64 * 1024 * 1024;
/// How long a program of MiniMax Code may go on after it last renewed its lease, by its own rule.
const MINIMAX_LEASE_MILLISECONDS: u64 = 10_000;
/// How long an OpenCode that starts may take to get to its directory's earlier sessions.
const OPENCODE_START_MILLISECONDS: u64 = 10_000;

/// What `session` finds in the rows of `table` in the database at `path`; nothing where that cannot
/// be read as it stood at one time.
fn sessions(path: &Path, table: &str, session: impl Fn(&Row<'_>) -> Option<String>) -> Vec<String> {
    let read = |database: &Database| {
        let mut found = Vec::new();
        if let Some(table) = database.table(table)? {
            database.rows(&table, i64::MIN, |row| {
                found.extend(session(row));
                true
            })?;
        }
        Ok::<_, io::Error>(found)
    };
    for _ in 0..TRIES {
        let Ok(database) = Database::open_within(path, MAXIMUM_BYTES) else {
            break;
        };
        let found = read(&database);
        if database.unchanged() {
            return found.unwrap_or_default();
        }
    }
    Vec::new()
}

/// Whether the time `row` has in `column`, in Unix milliseconds, is not before `instant`.
fn dated(row: &Row<'_>, column: &str, instant: u64) -> bool {
    row.integer(column)
        .and_then(|time| u64::try_from(time).ok())
        .is_some_and(|time| since(time, instant))
}

pub(super) fn opencode(home: &Path, place: &Place<'_>) -> Vec<String> {
    opencode_sessions(home, "opencode", place)
}

pub(super) fn kilo(home: &Path, place: &Place<'_>) -> Vec<String> {
    opencode_sessions(home, "kilo", place)
}

/// The sessions a person holds in the interface of `program`, which stems from OpenCode 1.x. A
/// subagent's has a parent, one of `opencode run` has permissions of its own, and one of Kilo's editor
/// extension has metadata. An OpenCode that starts where a repository was made since takes the
/// directory's earlier sessions into the new project, which gives each a new time.
fn opencode_sessions(home: &Path, program: &str, place: &Place<'_>) -> Vec<String> {
    let folder = home.join(".local").join("share").join(program);
    let taken_in = place.started + OPENCODE_START_MILLISECONDS;
    sessions(&folder.join(format!("{program}.db")), "session", |row| {
        let held = dated(row, "time_updated", place.alone())
            && (dated(row, "time_created", place.started) || dated(row, "time_updated", taken_in))
            && same_directory(row.text("directory")?, place.directory)
            && ["parent_id", "permission", "metadata"]
                .iter()
                .all(|column| row.text(column).is_none())
            && row.integer("time_archived").is_none();
        held.then(|| named(row.text("id")?)).flatten()
    })
}

/// The conversations a person holds there. Rows of earlier releases tell that in no column of their
/// own and do not count, nor does one marked interrupted: a MiniMax Code that starts marks so, with
/// a new time, each one that another left at work.
pub(super) fn minimax(home: &Path, place: &Place<'_>) -> Vec<String> {
    let root = home.join(".minimax").join("v2");
    let Some(alone) = minimax_alone(&root.join("runtime-owner-leases"), place) else {
        return Vec::new();
    };
    let database = root.join("sqlite").join("runtime-state.sqlite");
    sessions(&database, "local_runtime_sessions", |row| {
        let held = row.integer("columnar_version") == Some(3)
            && dated(row, "updated_at_ms", alone)
            && same_directory(row.text("workspace_dir")?, place.directory)
            && row.text("session_kind") == Some("conversation")
            && row.text("visibility") == Some("visible")
            && row.text("parent_session_id").is_none()
            && row.integer("archived") == Some(0)
            && row.text("status") != Some("interrupted");
        held.then(|| named(row.text("session_id")?)).flatten()
    })
}

/// Since when only the run can have written a conversation of MiniMax Code's: its desktop
/// application, its ACP server and `mcode exec` keep theirs in the same table, and no row tells
/// which program wrote it. Each program holds a lease while it runs, `<instance>.owner`, whose first
/// line is its process id, beside a `.lock` whose time it renews every few seconds; one that ends
/// takes both away. None where the run has no lease, and so keeps its conversations elsewhere.
fn minimax_alone(leases: &Path, place: &Place<'_>) -> Option<u64> {
    let time = |path: &Path| modified(&std::fs::metadata(path).ok()?);
    let mut alone = place.alone().max(time(leases)? + LEAVING_MILLISECONDS);
    let mut leased = false;
    for (name, lease, metadata) in listed(leases) {
        if !name.ends_with(".owner") {
            continue;
        }
        let renewed = time(&leases.join(format!("{name}.lock"))).max(modified(&metadata))?;
        let process = leading_lines(&lease, 1)
            .first()
            .and_then(serde_json::Value::as_u64);
        let held_by = |processes: &[RunAnchor]| {
            process
                .and_then(|process| process_started(processes, process))
                .is_some_and(|started| since(renewed, started))
        };
        if held_by(place.processes) {
            leased = true;
        } else if !held_by(place.others) {
            alone = alone.max(renewed + MINIMAX_LEASE_MILLISECONDS);
        }
    }
    leased.then_some(alone)
}
