//! Reads what a run's own files say about the session it holds, for who opens it again later: its
//! Agent's run table, a record one of the run's processes keeps that names its process id or the
//! conversation file it holds open, else, for an Agent that keeps neither, its session store, where
//! only the one session in the run's directory written since the run started counts. Every read is
//! bounded and every parse strict; anything missing, unreadable, oversized, malformed or ambiguous
//! is no session, never an error. The caller decides what one is worth, and whether its id is one
//! its Agent takes.

use crate::{RunAnchor, RunProbe, run::identity, times::unix_milliseconds};
use serde::{Deserialize, Serialize};
use std::path::Path;

mod run_tables;
mod session_stores;

pub use session_stores::qoder_program;

/// Where a session is named, which orders it against the run's command line.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SessionSource {
    /// The Agent's run table: a record one of the run's own processes keeps under its exact process
    /// id, naming the conversation it holds now.
    RunTable,
    /// The Agent's session store: the one session it holds for the run's directory, written since
    /// the run started, while no other run of that Agent has that directory.
    SessionStore,
}

/// The session the files of the home folder `home` name as the one `probe`'s run holds: its run
/// table's, else its session store's sole one while the run's directory is its own.
#[must_use]
pub fn session(home: &Path, probe: &RunProbe) -> Option<(SessionSource, String)> {
    if let Some(id) = run_tables::read(home, probe) {
        return Some((SessionSource::RunTable, id));
    }
    let directory = (probe.directory.as_deref()).filter(|_| !probe.shared_directory)?;
    let started = unix_milliseconds(probe.anchor.created)?;
    session_stores::read(home, probe.agent, directory, started)
        .map(|id| (SessionSource::SessionStore, id))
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
