//! What an Antigravity run's own files say of the run that its screen does not: the release it is,
//! and whether Shift+Tab goes on to its next mode. Nothing else of either file is kept.
//!
//! - The release: every run writes a log of its own as it starts, under
//!   `~/.gemini/antigravity-cli/log`, whose first lines name its process id and its release.
//! - The key: `~/.gemini/antigravity-cli/keybindings.json` gives the keys of each action a person
//!   has bound; Antigravity's own defaults hold for the rest, and for all without the file. A run
//!   reads it once, as it starts.
//!
//! A run started with another home writes its log there, so none here names it and nothing is told
//! of it.

use super::{created, json_file, listed, modified, since, system_milliseconds, unix_milliseconds};
use crate::agent_screen::Version;
use crate::session_coordinator::HostAgentRun;
use std::{
    collections::HashMap,
    fs::File,
    io::{ErrorKind, Read},
    path::Path,
    time::SystemTime,
};

#[cfg(test)]
mod tests;

/// A log names the process and the release within its first few hundred bytes.
const HEAD_BYTES: u64 = 4 * 1024;
/// A run makes its log as it starts; one made later than this is another run's.
const STARTING_MILLISECONDS: u64 = 60_000;
/// At most this many logs a run could have made are opened.
const MAXIMUM_LOGS: usize = 64;
/// The action that goes on to the next mode, and the key it has unless a person binds another.
const CYCLE_MODE: &str = "cli.cycle_mode";
const SHIFT_TAB: &str = "shift+tab";

/// What one run's own files say of it.
pub(crate) struct AntigravityRun {
    pub(crate) version: Version,
    /// Shift+Tab goes on to the run's next mode, and no other action of the run has that key.
    pub(crate) cycles_modes: bool,
}

/// What `run`'s own files say of it; none while not exactly one log here names it.
pub(crate) fn antigravity_run(run: HostAgentRun) -> Option<AntigravityRun> {
    read(
        &std::env::home_dir()?,
        run.pid(),
        unix_milliseconds(run.created())?,
    )
}

/// Whether `run` started so lately that its log may not be there yet.
pub(crate) fn antigravity_starting(run: HostAgentRun) -> bool {
    unix_milliseconds(run.created())
        .zip(system_milliseconds(Ok(SystemTime::now())))
        .is_some_and(|(started, now)| now <= started.saturating_add(STARTING_MILLISECONDS))
}

fn read(home: &Path, pid: u32, started: u64) -> Option<AntigravityRun> {
    let data = home.join(".gemini").join("antigravity-cli");
    Some(AntigravityRun {
        version: release(&data.join("log"), pid, started)?,
        cycles_modes: cycles_modes(&data.join("keybindings.json"), started),
    })
}

/// The release of the process `pid` started at `started`, from the one log in `logs` that names it,
/// written since and, where the system tells, made as it started. An earlier process wrote its own
/// log before, so a process id used again never takes that one's release.
fn release(logs: &Path, pid: u32, started: u64) -> Option<Version> {
    let mut named = listed(logs)
        .into_iter()
        .filter(|(name, _, metadata)| {
            metadata.is_file()
                && name.starts_with("cli-")
                && name.ends_with(".log")
                && modified(metadata).is_some_and(|written| since(written, started))
                && created(metadata).is_none_or(|made| {
                    since(made, started) && made <= started.saturating_add(STARTING_MILLISECONDS)
                })
        })
        .take(MAXIMUM_LOGS)
        .filter_map(|(_, log, _)| logged(&log, pid));
    let release = named.next()?;
    named.next().is_none().then_some(release)
}

/// The release the log at `path` names, when its head names `pid` as its one process.
fn logged(path: &Path, pid: u32) -> Option<Version> {
    let mut head = Vec::new();
    File::open(path)
        .ok()?
        .take(HEAD_BYTES)
        .read_to_end(&mut head)
        .ok()?;
    let head = String::from_utf8_lossy(&head);
    let sole = |said: &str| {
        let mut found = head
            .split_inclusive('\n')
            .filter_map(|line| line.strip_suffix('\n')?.split_once("] "))
            .filter_map(|(_, text)| text.strip_prefix(said));
        let value = found.next()?.trim_end();
        found.next().is_none().then_some(value)
    };
    let process = sole("Starting language server process with pid ")?;
    (process.parse() == Ok(pid))
        .then(|| Version::parse(sole("Language server version: ")?))
        .flatten()
}

/// Whether Shift+Tab goes on to the next mode, and does nothing else, in a run started at
/// `started`. The run keeps the bindings it started with, so a file written since tells nothing of
/// them.
fn cycles_modes(bindings: &Path, started: u64) -> bool {
    match std::fs::metadata(bindings) {
        Err(error) => error.kind() == ErrorKind::NotFound,
        Ok(metadata) => {
            modified(&metadata).is_some_and(|written| written < started)
                && json_file::<HashMap<String, Vec<String>>>(bindings).is_some_and(|bindings| {
                    bindings.iter().all(|(action, keys)| {
                        let held = keys
                            .iter()
                            .any(|key| key.trim().eq_ignore_ascii_case(SHIFT_TAB));
                        held == (action == CYCLE_MODE)
                    })
                })
        }
    }
}
