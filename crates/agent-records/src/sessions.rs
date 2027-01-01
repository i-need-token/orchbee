//! Reads what a run's own files say about the session it holds, for who opens it again later: its
//! Agent's run table, a record one of the run's processes keeps that names its process id or the
//! conversation file it holds open, else, for an Agent that keeps neither, its session store, where
//! only the one session in the run's directory written since the run has been alone there counts.
//! Where there is none, the one the run was last known in stands; of several, the run may have gone
//! on to another, so none counts. Every read is bounded and every parse strict; anything missing,
//! unreadable, oversized or malformed is no session, never an error. The caller decides what one is
//! worth, and whether its id is one its Agent takes.

use crate::{RunAnchor, RunProbe, run::identity, times::unix_milliseconds};
use serde::{Deserialize, Serialize};
use std::path::Path;

mod run_tables;
mod session_stores;
#[cfg(test)]
mod tests;

use session_stores::Place;
pub use session_stores::qoder_program;

/// Where a session is named, which orders it against the run's command line.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SessionSource {
    /// The Agent's run table: a record one of the run's own processes keeps under its exact process
    /// id, naming the conversation it holds now.
    RunTable,
    /// The Agent's session store: the one session it holds for the run's directory, written since
    /// the run has been the only one of that Agent there; where there is none, the one the run was
    /// known in.
    SessionStore,
}

/// What the caller saw of a run over time, where the Agent's store tells its sessions apart only by
/// directory and time.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Seen {
    /// The session the run was in when it was asked last.
    pub known: Option<String>,
    /// When another run of the Agent last left the run's directory, in Unix milliseconds.
    pub neighbour_left: Option<u64>,
}

/// The session the files of the home folder `home` name as the one `probe`'s run holds: its run
/// table's, else its session store's sole one while the run's directory is its own, else, where the
/// store tells none, the one it was `seen` in.
#[must_use]
pub fn session(home: &Path, probe: &RunProbe, seen: &Seen) -> Option<(SessionSource, String)> {
    if let Some(id) = run_tables::read(home, probe) {
        return Some((SessionSource::RunTable, id));
    }
    let store = session_stores::of(probe.agent)?;
    let started = unix_milliseconds(probe.anchor.created)?;
    let stored = (probe.directory.as_deref())
        .filter(|_| !probe.shared_directory)
        .map_or_else(Vec::new, |directory| {
            let place = Place {
                directory,
                started,
                neighbour_left: seen.neighbour_left,
                processes: &probe.processes,
                others: &probe.others,
            };
            store(home, &place)
        });
    let id = if stored.is_empty() {
        seen.known.clone()
    } else {
        sole(stored)
    };
    Some((SessionSource::SessionStore, id?))
}

/// `id`, when it may be one.
fn named(id: &str) -> Option<String> {
    identity(id).then(|| id.to_owned())
}

/// The one distinct id of `found`, or none when there are several or none.
fn sole(found: impl IntoIterator<Item = String>) -> Option<String> {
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
