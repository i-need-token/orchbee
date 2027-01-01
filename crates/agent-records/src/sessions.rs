//! Reads what a run's own files say about the session it holds, for who opens it again later: its
//! Agent's run table, a record one of the run's processes keeps that names its process id or the
//! conversation file it holds open, or what it notes of itself in its Agent's log, or the
//! [title](titles) its terminal shows for the session. Where an Agent has none of these but dates the
//! messages of its sessions, the session is the one that holds what was [sent](sent) from the run's
//! terminal last, and where nothing was sent since, the one it was told in. What is left is its session
//! store, where only the one session in the run's directory written since the run has been alone there
//! counts; where there is none, the one the run was last known in stands, and of several, the run may
//! have gone on to another, so none counts.
//!
//! Every read is bounded and every parse strict; anything missing, unreadable, oversized or malformed
//! is no session, never an error. The caller decides what one is worth, and whether its id is one its
//! Agent takes.

use crate::{
    Agent, RunAnchor, RunProbe, claude,
    codex::{self, Shown},
    files::{same_directory, system_milliseconds},
    run::identity,
    times::unix_milliseconds,
};
use orchbee_workbench_protocol::WorkbenchDirectoryPath;
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    time::SystemTime,
};

mod amp_notes;
mod run_tables;
mod sent;
mod session_stores;
#[cfg(test)]
mod tests;
mod titles;

pub use sent::Entered;
use sent::Runner;
use session_stores::Place;
pub use session_stores::{opens, qoder_program};
use titles::Titled;

/// Where a session is named, which orders it against the run's command line.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SessionSource {
    /// The Agent's run table: a record one of the run's own processes keeps under its exact process
    /// id, telling the conversation it holds now, or the title it gives its terminal for that.
    RunTable,
    /// What the run was sent: the session that holds the last message Enter sent from its terminal;
    /// where nothing was sent since, the one it was told in.
    Message,
    /// The Agent's session store: the one session it holds for the run's directory, written since
    /// the run has been the only one of that Agent there; where there is none, the one the run was
    /// known in.
    SessionStore,
}

/// The session a run holds, as its Agent's files tell it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HeldSession {
    pub source: SessionSource,
    pub id: String,
    /// The configuration directory the run uses, where that is another than its Agent's usual one:
    /// who opens the session again has to name it to the Agent. Only Claude Code and Codex are
    /// looked for in more than one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub config_directory: Option<WorkbenchDirectoryPath>,
}

/// What the caller saw of a run over time, where the Agent's store names no run in its sessions.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Seen {
    /// The session the run was in when it was asked last.
    pub known: Option<Known>,
    /// When another run of the Agent last left the run's directory, in Unix milliseconds by the
    /// caller's clock.
    pub neighbour_left: Option<u64>,
    /// Since when the caller watches the terminals of the run's machine, by the same clock. Who
    /// left the directory of a run that was there before is not known.
    pub watched: Option<u64>,
    /// When Enter was pressed in the run's terminal.
    pub entered: Entered,
    /// The title of the run's terminal, as far as the caller knows it.
    pub title: Option<String>,
    /// Whether the run's command line may have given it a first message.
    pub prompted: bool,
}

/// A session a run was found in.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Known {
    pub session: String,
    /// Whether only its Agent's session store told it, by directory and time.
    pub stored: bool,
}

/// As [`sessions`], for a caller whose clock showed `asked` as it asked: what `runs` tell by it is
/// taken to the clock of this computer.
pub(crate) fn sessions_as_of(
    home: &Path,
    asked: u64,
    runs: &[(RunProbe, Seen)],
) -> Vec<Option<HeldSession>> {
    let now = unix_now();
    let here = |then: u64| then.saturating_add(now).saturating_sub(asked);
    let mut runs = runs.to_vec();
    for (_, seen) in &mut runs {
        seen.neighbour_left = seen.neighbour_left.map(here);
        seen.watched = seen.watched.map(here);
    }
    sessions(home, &beside_each_other(&runs))
}

/// `runs` with each told of the others of its Agent, which their caller may have left out.
fn beside_each_other(runs: &[(RunProbe, Seen)]) -> Vec<(RunProbe, Seen)> {
    let told = |(own, seen): &(RunProbe, Seen)| {
        let mut probe = own.clone();
        let others = (runs.iter().map(|(other, _)| other))
            .filter(|other| other.agent == own.agent && other.anchor != own.anchor);
        for other in others {
            let directories = own.directory.as_deref().zip(other.directory.as_deref());
            probe.shared_directory |=
                directories.is_some_and(|(own, its)| same_directory(own, its));
            for process in &other.processes {
                if !probe.others.contains(process) {
                    probe.others.push(*process);
                }
            }
        }
        (probe, seen.clone())
    };
    runs.iter().map(told).collect()
}

/// This computer's clock, in Unix milliseconds.
pub(crate) fn unix_now() -> u64 {
    system_milliseconds(Ok(SystemTime::now())).unwrap_or(0)
}

/// The session the files of the home folder `home` name as the one each of `runs` holds: its run
/// table's, else the one the last message it was sent stands in, else its session store's sole one
/// while the run's directory is its own, else, where the store tells none, the one it was seen in.
/// `runs` are all there are on this computer, so that runs of one Agent in one directory can be told
/// apart.
fn sessions(home: &Path, runs: &[(RunProbe, Seen)]) -> Vec<Option<HeldSession>> {
    let mut titled = Vec::new();
    let (held, directories): (Vec<Shown>, Vec<Option<PathBuf>>) = runs
        .iter()
        .map(|(probe, seen)| match probe.agent {
            Agent::ClaudeCode => claude::read(home, &probe.processes)
                .map_or((Shown::Unknown, None), |(session, directory)| {
                    (Shown::Thread(session), Some(directory))
                }),
            Agent::Codex => {
                let known = seen.known.as_ref().map(|known| known.session.as_str());
                codex::shown(home, probe, known)
            }
            _ => {
                let shown = run_tables::read(home, probe)
                    .or_else(|| by_title(home, probe, seen, &mut titled));
                (shown.map_or(Shown::Unknown, Shown::Thread), None)
            }
        })
        .unzip();
    let told = told(home, runs, &held);
    (runs.iter().zip(held).zip(told).zip(directories))
        .map(|((((probe, seen), held), told), directory)| {
            let (source, id) = match held {
                Shown::Thread(id) => (SessionSource::RunTable, id),
                Shown::Empty => return None,
                Shown::Answered(..) | Shown::Unknown => told
                    .map(|id| (SessionSource::Message, id))
                    .or_else(|| stored(home, probe, seen))?,
            };
            Some(HeldSession {
                source,
                config_directory: unusual(home, probe.agent, &id, directory),
                id,
            })
        })
        .collect()
}

/// The configuration directory of a run of `agent` in the session `id`, where that is another than
/// the one its Agent uses by itself: the one whose files `told` of the run, else the one that holds
/// the session.
fn unusual(
    home: &Path,
    agent: Agent,
    id: &str,
    told: Option<PathBuf>,
) -> Option<WorkbenchDirectoryPath> {
    let (usual, directory) = match agent {
        Agent::ClaudeCode => (claude::USUAL, told),
        Agent::Codex => (codex::USUAL, told.or_else(|| codex::directory_of(home, id))),
        _ => return None,
    };
    let (directory, usual) = (directory?, home.join(usual));
    let directory = directory.to_str()?;
    (!same_directory(directory, usual.to_str()?))
        .then(|| WorkbenchDirectoryPath::parse(directory).ok())
        .flatten()
}

/// The session whose title the run's terminal shows, where its Agent puts that there. `read` keeps
/// the sessions of each Agent for the next of its runs.
fn by_title(
    home: &Path,
    probe: &RunProbe,
    seen: &Seen,
    read: &mut Vec<(Agent, Vec<Titled>)>,
) -> Option<String> {
    let store = session_stores::titles_of(probe.agent)?;
    let shown = titles::shown(seen.title.as_deref()?)?;
    let kept = read.iter().position(|(agent, _)| *agent == probe.agent);
    let kept = kept.unwrap_or_else(|| {
        read.push((probe.agent, store(home)));
        read.len() - 1
    });
    titles::named(shown, probe.directory.as_deref(), &read[kept].1)
}

/// The session each of `runs` was last sent a message in, where its Agent's store dates those: all
/// runs of one Agent are told apart together. `held` is what their own files name.
fn told(home: &Path, runs: &[(RunProbe, Seen)], held: &[Shown]) -> Vec<Option<String>> {
    let mut told = vec![None; runs.len()];
    let now = unix_now();
    for agent in Agent::ALL {
        let Some(messages) = session_stores::messages_of(agent) else {
            continue;
        };
        let own =
            (runs.iter().zip(held).enumerate()).filter(|(_, ((probe, _), _))| probe.agent == agent);
        if (own.clone()).all(|(_, (_, held))| matches!(held, Shown::Thread(_) | Shown::Empty)) {
            continue;
        }
        let (places, members): (Vec<usize>, Vec<Runner<'_>>) = own
            .filter_map(|(index, ((probe, seen), held))| {
                let known = match held {
                    Shown::Thread(id) | Shown::Answered(id, _) => Some(id.as_str()),
                    _ => seen.known.as_ref().map(|known| known.session.as_str()),
                };
                let answered = match held {
                    Shown::Answered(_, at) => Some(*at),
                    _ => None,
                };
                let runner = Runner {
                    started: unix_milliseconds(probe.anchor.created)?,
                    directory: probe.directory.as_deref(),
                    known,
                    answered,
                    prompted: seen.prompted,
                    entered: &seen.entered,
                };
                Some((index, runner))
            })
            .unzip();
        let Some(since) = members.iter().filter_map(|run| run.since(now)).min() else {
            continue;
        };
        let sent = sent::told(&members, messages(home, since));
        for (index, session) in places.into_iter().zip(sent) {
            told[index] = session;
        }
    }
    told
}

/// What is known of a run that no message tells of.
fn stored(home: &Path, probe: &RunProbe, seen: &Seen) -> Option<(SessionSource, String)> {
    let messages = session_stores::messages_of(probe.agent);
    let store = session_stores::of(probe.agent);
    if store.is_none() && messages.is_none() {
        return None;
    }
    let started = unix_milliseconds(probe.anchor.created)?;
    let known = seen.known.as_ref();
    // What was told by more than the directory and the time stands until as much tells another.
    let told = known.filter(|known| !known.stored);
    let stands = |known: &Known| Some((SessionSource::Message, known.session.clone()));
    let entered = || seen.entered.times.iter().any(|time| *time >= started);
    if let Some(known) = told.filter(|_| messages.is_some() && entered()) {
        return stands(known);
    }
    let directory = (probe.directory.as_deref()).filter(|_| !probe.shared_directory);
    let unwatched = seen.watched.filter(|since| started < *since);
    let stored = directory.map_or_else(Vec::new, |directory| {
        let place = Place {
            directory,
            started,
            neighbour_left: seen.neighbour_left.max(unwatched),
            processes: &probe.processes,
            others: &probe.others,
        };
        match (store, messages) {
            (Some(store), _) => store(home, &place),
            (None, Some(messages)) => session_stores::written(messages(home, started), &place),
            (None, None) => Vec::new(),
        }
    });
    if let Some(known) = told
        && (stored.is_empty() || stored.contains(&known.session))
    {
        return stands(known);
    }
    let id = if stored.is_empty() {
        known.map(|known| known.session.clone())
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
