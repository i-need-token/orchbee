//! What an Antigravity run's own files say of the run that its screen does not: the release it is,
//! when it compacts a conversation by itself, whether Shift+Tab goes on to its next mode, and
//! whether Alt+] does something else than leave its Agent View. Nothing else of either file is kept.
//!
//! - The release: every run writes a log as it starts, under `~/.gemini/antigravity-cli/log`, whose
//!   first lines name its process id and its release. A log is named by the second it was made in,
//!   so runs that start in the same one, as when a Session resumes them all, write into one file,
//!   whose first lines name only the last of them: of the others, the log each still has open
//!   tells, as they all started from the same program.
//! - The keys: `~/.gemini/antigravity-cli/keybindings.json` gives the keys of each action a person
//!   has bound; Antigravity's own defaults hold for the rest, and for all without the file. A run
//!   reads it once, as it starts.
//!
//! A run started with another home writes its log there, so none here names it and nothing is told
//! of it.

use crate::{
    Agent, RunAnchor, Version,
    files::{created, holds_open, json_file, listed, modified, system_milliseconds},
    times::{since, unix_milliseconds},
};
use compaction::RunLog;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs::File,
    io::{ErrorKind, Read},
    path::{Path, PathBuf},
    time::SystemTime,
};

pub use compaction::Compaction;

mod compaction;
#[cfg(test)]
mod tests;

/// A log names the process and the release within its first few hundred bytes.
const HEAD_BYTES: u64 = 4 * 1024;
/// A run makes its log as it starts; one made later than this is another run's.
const STARTING_MILLISECONDS: u64 = 60_000;
/// At most this many logs a run could have made are opened.
const MAXIMUM_LOGS: usize = 64;
/// So many of the newest logs are opened for the last release: a run that only begins has not written
/// its own yet.
const LAST_LOGS: usize = 4;
/// The action that goes on to the next mode, and the one that goes on from the list of the Agent View
/// to the open conversation, each with a key it has unless a person binds others.
const CYCLE_MODE: (&str, &str) = ("cli.cycle_mode", "shift+tab");
const FOCUS_RIGHT: (&str, &str) = ("agent_view.focus_right", "alt+]");

/// The keys a person has bound to actions, by the action.
type Bindings = HashMap<String, Vec<String>>;

/// What one run's own files say of it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RunFiles {
    /// The release it is.
    pub release: Version,
    /// When it compacts a conversation by itself; none for a release that may do so another way.
    pub compaction: Option<Compaction>,
    /// Shift+Tab goes on to the run's next mode, and no other action of the run has that key.
    pub cycles_modes: bool,
    /// Alt+] is bound to something else than going on from the list of the run's Agent View.
    pub rebinds_view: bool,
}

/// A run whose files were found: of its log, what that gained is read each time it is asked about.
#[derive(Debug)]
struct Known {
    release: Version,
    log: Option<RunLog>,
    cycles_modes: bool,
    rebinds_view: bool,
}

impl Known {
    fn files(&mut self) -> RunFiles {
        RunFiles {
            release: self.release.clone(),
            compaction: self.log.as_mut().map(RunLog::read),
            cycles_modes: self.cycles_modes,
            rebinds_view: self.rebinds_view,
        }
    }
}

/// Reads the files of one run, which it looks for until it found them, or until the run has long
/// written what names it.
#[derive(Debug, Default)]
pub(crate) struct RunReader {
    known: Option<Known>,
    settled: bool,
}

impl RunReader {
    /// What the own files of the run `anchor` of `agent` in the home folder `home` say of it; none
    /// for an Agent that keeps none of these, and while not exactly one log there is the run's own.
    /// Where no log names it, the system tells which one it has open, which can take tens of
    /// milliseconds for each log made as it started: a run that only starts is spared that unless
    /// the asker is `patient`.
    pub(crate) fn read(
        &mut self,
        home: &Path,
        agent: Agent,
        anchor: RunAnchor,
        patient: bool,
    ) -> Option<RunFiles> {
        if self.known.is_none() && !self.settled && agent == Agent::Antigravity {
            let starting = run_starting(anchor);
            let asks = patient || !starting;
            self.known = read(
                home,
                anchor.pid,
                unix_milliseconds(anchor.created)?,
                |log| asks && holds_open(anchor, log),
            );
            self.settled = !starting;
        }
        self.known.as_mut().map(Known::files)
    }
}

/// Whether `run` started so lately that its log may not be there yet.
pub(crate) fn run_starting(run: RunAnchor) -> bool {
    unix_milliseconds(run.created)
        .zip(system_milliseconds(Ok(SystemTime::now())))
        .is_some_and(|(started, now)| now <= started.saturating_add(STARTING_MILLISECONDS))
}

fn read(home: &Path, pid: u32, started: u64, holds: impl Fn(&Path) -> bool) -> Option<Known> {
    let data = home.join(".gemini").join("antigravity-cli");
    let bindings = bindings(&data.join("keybindings.json"), started);
    let keeps = |action| bindings.as_ref().map(|bindings| keeps(bindings, action));
    let (release, log) = release(&data.join("log"), pid, started, holds)?;
    Some(Known {
        log: RunLog::of(&release, log),
        release,
        cycles_modes: keeps(CYCLE_MODE) == Some(true),
        rebinds_view: keeps(FOCUS_RIGHT) == Some(false),
    })
}

/// The release of the process `pid` started at `started`, and its log: the one in `logs` that names
/// it, else the one that it `holds` open; written since and, where the system tells, made as it
/// started. An earlier process wrote its own log before, so a process id used again never takes that
/// one's release.
fn release(
    logs: &Path,
    pid: u32,
    started: u64,
    holds: impl Fn(&Path) -> bool,
) -> Option<(Version, PathBuf)> {
    let made: Vec<_> = listed(logs)
        .into_iter()
        .filter(|(name, _, metadata)| {
            metadata.is_file()
                && is_log(name)
                && modified(metadata).is_some_and(|written| since(written, started))
                && created(metadata).is_none_or(|made| {
                    since(made, started) && made <= started.saturating_add(STARTING_MILLISECONDS)
                })
        })
        .take(MAXIMUM_LOGS)
        .filter_map(|(_, log, _)| logged(&log).map(|(runs, release)| (runs, release, log)))
        .collect();
    let named = made.iter().any(|(runs, ..)| runs.contains(&pid));
    let mut own = (made.into_iter())
        .filter(|(runs, _, log)| {
            if named {
                runs.contains(&pid)
            } else {
                holds(log)
            }
        })
        .map(|(_, release, log)| (release, log));
    let found = own.next()?;
    own.next().is_none().then_some(found)
}

/// The release of the last run in the home folder `home` whose log names one.
pub(crate) fn last_release(home: &Path) -> Option<Version> {
    let logs = listed(&home.join(".gemini/antigravity-cli/log")).into_iter();
    let mut logs: Vec<_> = logs
        .filter(|(name, _, metadata)| metadata.is_file() && is_log(name))
        .map(|(name, log, _)| (name, log))
        .collect();
    logs.sort_unstable_by(|(one, _), (other, _)| other.cmp(one));
    let mut releases = logs
        .iter()
        .take(LAST_LOGS)
        .filter_map(|(_, log)| logged(log));
    releases.next().map(|(_, release)| release)
}

/// Whether a start of Antigravity leaves alone the conversations that others work in, by the release
/// of the last run in the home folder `home`. One of these went on with such a conversation, whatever
/// it was started for.
pub(crate) fn starts_apart(home: &Path) -> bool {
    let faulty = Version::parse("1.5.17")..=Version::parse("1.5.32");
    !faulty.contains(&last_release(home))
}

/// Whether a run's log goes by `name`, in which the second it was made in stands.
fn is_log(name: &str) -> bool {
    name.starts_with("cli-") && name.ends_with(".log")
}

/// The processes that the head of the log at `path` names, as several may that share it, and their
/// one release.
fn logged(path: &Path) -> Option<(Vec<u32>, Version)> {
    let mut head = Vec::new();
    File::open(path)
        .ok()?
        .take(HEAD_BYTES)
        .read_to_end(&mut head)
        .ok()?;
    let head = String::from_utf8_lossy(&head);
    let said = |what: &str| -> Vec<&str> {
        head.split_inclusive('\n')
            .filter_map(|line| line.strip_suffix('\n')?.split_once("] "))
            .filter_map(|(_, text)| Some(text.strip_prefix(what)?.trim_end()))
            .collect()
    };
    let runs = said("Starting language server process with pid ");
    let releases = said("Language server version: ");
    let (release, others) = releases.split_first()?;
    Some((
        runs.iter().filter_map(|run| run.parse().ok()).collect(),
        Version::parse(release).filter(|_| others.iter().all(|other| other == release))?,
    ))
}

/// The bindings of a run started at `started`, from the file at `path`. The run keeps those it
/// started with, so a file written since tells nothing of them.
fn bindings(path: &Path, started: u64) -> Option<Bindings> {
    match std::fs::metadata(path) {
        Err(error) => (error.kind() == ErrorKind::NotFound).then(Bindings::new),
        Ok(metadata) => modified(&metadata)
            .is_some_and(|written| written < started)
            .then(|| json_file(path))
            .flatten(),
    }
}

/// Whether the key of `action` does what it does without `bindings`, and nothing else.
fn keeps(bindings: &Bindings, (action, key): (&str, &str)) -> bool {
    bindings.iter().all(|(bound, keys)| {
        let held = (keys.iter()).any(|held| held.trim().eq_ignore_ascii_case(key));
        held == (bound == action)
    })
}
