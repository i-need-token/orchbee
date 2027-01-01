//! Which thread a Codex run writes, for session resume and for a conversation view, from what
//! Codex keeps in its configuration directory, `~/.codex` or [another](roots) that a person gives a
//! run with `CODEX_HOME`:
//!
//! - **Records**, `sessions/<year>/<month>/<day>/rollout-<time>-<thread>.jsonl`. Codex makes a
//!   thread's record with its first message, in the folder of that day, and goes on in it when the
//!   thread is resumed later, which leaves the folder's own time as it was. A thread a person took
//!   back to an earlier message goes on in a new record, `rollout-<time>-<thread>_<rollout>.jsonl`,
//!   in the folder of the day it was taken back. A record's leading line names its thread, the
//!   thread's directory and whether a person started it. One Codex has compressed since is not
//!   read; Codex unpacks it as its thread is resumed.
//! - **Locks**, `thread-writer-locks/<thread>.lock`. The process that opens a thread makes and holds
//!   its lock, also before the first message, and removes it once the thread is closed, a minute
//!   after the last run left it. Usually that process is the one server Codex keeps in the
//!   background for every run of the account, so a lock says that some run shows the thread and
//!   since when, not which run. The run that found no server started it, which makes it one of that
//!   run's processes, so it is told by [its note](interfaces_of). A run without that server, as
//!   `--no-daemon` starts one, holds the locks of its own threads. An older Codex makes none.
//! - **The log** all of them share, in which each interface notes the threads it opens, or since
//!   Codex 0.180 the one each interface keeps for itself ([`interfaces`]).
//!
//! So a run's thread is the one its own processes hold, else, for who opens it again later, the one
//! its interface noted. Without one it is the thread its command line names or one of its directory,
//! whichever was opened or written last since the run started, and a thread still open goes before
//! one that no run shows any more.

use crate::{
    Run, RunAnchor, RunProbe, Unnamed,
    files::{
        configuration_directories, json_file, leading_lines, listed, modified, same_directory,
        system_milliseconds, text,
    },
    is_conversation_id, locks,
    times::{rfc3339_milliseconds, since, unix_milliseconds},
};
use serde::Deserialize;
use std::{
    cmp::Reverse,
    collections::{HashMap, HashSet},
    ffi::OsStr,
    fs::Metadata,
    path::{Path, PathBuf},
    time::SystemTime,
};

mod interfaces;
#[cfg(test)]
mod tests;

pub use interfaces::Shown;

/// Records whose leading line one conversation stream remembers before it forgets them all.
const MAXIMUM_REMEMBERED: usize = 1_024;
/// The end of a day folder's day in the last time zone to reach it, after the day began in UTC.
const DAY_MILLISECONDS: u64 = 36 * 60 * 60 * 1_000;
/// How long a thread may stay open, and be written, after the last run that showed it left.
const CLOSING_MILLISECONDS: u64 = 65_000;

/// The name of the configuration directory Codex uses by itself in the home folder.
pub(crate) const USUAL: &str = ".codex";

/// The [configuration directories](configuration_directories) Codex may use with the home folder
/// `home`.
pub(crate) fn roots(home: &Path) -> Vec<PathBuf> {
    configuration_directories(home, "CODEX_HOME", USUAL)
}

/// What a record's leading line says of its thread.
#[derive(Clone, Debug)]
struct Thread {
    id: String,
    directory: String,
    /// Whether it is a person's conversation, not a thread Codex started for one.
    user: bool,
    /// The user thread at the top of the threads that started it, itself for a user thread; older
    /// releases name none.
    session: Option<String>,
}

/// The leading lines read so far, so a conversation stream reads each record's once it is there.
#[derive(Debug, Default)]
pub struct Headers(HashMap<PathBuf, Thread>);

impl Headers {
    fn thread(&mut self, record: &Path) -> Option<Thread> {
        if let Some(thread) = self.0.get(record) {
            return Some(thread.clone());
        }
        let thread = header(record)?;
        if self.0.len() >= MAXIMUM_REMEMBERED {
            self.0.clear();
        }
        self.0.insert(record.to_owned(), thread.clone());
        Some(thread)
    }
}

struct Record {
    thread: Thread,
    path: PathBuf,
    /// When it was last written.
    written: u64,
}

/// The threads open now, each with when it was opened, and the records a run may write.
struct Threads {
    open: HashMap<String, u64>,
    records: Vec<Record>,
}

impl Threads {
    /// In the directories `roots`, the records of the open threads and of `named`, and every record
    /// written since `started`.
    fn read(roots: &[PathBuf], named: Option<&str>, started: u64, headers: &mut Headers) -> Self {
        let mut open: HashMap<String, u64> = HashMap::new();
        for (id, made) in (roots.iter()).flat_map(|root| locks::open(&lock_folder(root))) {
            let last = open.entry(id).or_insert(made);
            *last = made.max(*last);
        }
        let wanted = open.keys().map(String::as_str).chain(named).collect();
        let records = records(roots, &wanted, Some(started), headers);
        Self { open, records }
    }

    fn opened(&self, record: &Record) -> Option<u64> {
        self.open.get(&record.thread.id).copied()
    }

    /// When `record`'s thread was last opened or written.
    fn last(&self, record: &Record) -> u64 {
        record.written.max(self.opened(record).unwrap_or(0))
    }

    /// The person's thread opened or written last of those `of_run` admits, an open one first.
    fn newest(&self, of_run: impl Fn(&Record) -> bool) -> Option<&Record> {
        self.records
            .iter()
            .filter(|record| record.thread.user && of_run(record))
            .max_by_key(|record| (self.opened(record).is_some(), self.last(record)))
    }

    /// The open threads in the directories `roots` that `processes` hold themselves, subagents'
    /// aside.
    fn held(&self, roots: &[PathBuf], processes: &[RunAnchor]) -> HashSet<String> {
        let subagent = |id: &str| {
            let mut records = self.records.iter();
            records.any(|record| record.thread.id == id && !record.thread.user)
        };
        (roots.iter())
            .filter_map(|root| {
                let own = interfaces_of(root, processes);
                locks::held(&lock_folder(root), &own, |id| !subagent(id))
            })
            .flatten()
            .collect()
    }

    /// Whether `record`'s thread is one of `directory`, opened or written since `started`.
    fn of_directory(&self, record: &Record, directory: &str, started: u64) -> bool {
        same_directory(&record.thread.directory, directory) && since(self.last(record), started)
    }
}

fn lock_folder(root: &Path) -> PathBuf {
    root.join("thread-writer-locks")
}

/// `processes` without the server Codex keeps in the background of the directory `root`, whose
/// process it notes there as it starts one.
fn interfaces_of(root: &Path, processes: &[RunAnchor]) -> Vec<RunAnchor> {
    #[derive(Deserialize)]
    struct Server {
        pid: u32,
    }
    let servers: Vec<(u32, u64)> = ["daemon.pid", "app-server.pid"]
        .iter()
        .filter_map(|name| {
            let note = root.join("app-server-daemon").join(name);
            let noted = modified(&std::fs::metadata(&note).ok()?)?;
            Some((json_file::<Server>(&note)?.pid, noted))
        })
        .collect();
    let server = |process: &RunAnchor| {
        let started = unix_milliseconds(process.created);
        // A process that started after the note was written only got the ID again.
        let there = |noted: u64| started.is_some_and(|started| since(noted, started));
        (servers.iter()).any(|(pid, noted)| *pid == process.pid && there(*noted))
    };
    (processes.iter().copied())
        .filter(|process| !server(process))
        .collect()
}

/// The thread `run` writes now and its record, or why none is named.
///
/// # Errors
///
/// [`Unnamed`] when no thread is the run's or it has no record yet.
pub fn current(
    home: &Path,
    run: &Run<'_>,
    headers: &mut Headers,
) -> Result<(String, PathBuf), Unnamed> {
    let started = unix_milliseconds(run.anchor.created).ok_or(Unnamed::NotFound)?;
    let named = run.named;
    let roots = roots(home);
    let threads = Threads::read(&roots, named, started, headers);
    let held = threads.held(&roots, run.processes);
    let newest = threads.newest(|record| {
        let id = record.thread.id.as_str();
        if !held.is_empty() {
            held.contains(id)
        } else if run.shared_directory {
            named == Some(id) && threads.open.contains_key(id)
        } else {
            named == Some(id)
                || run
                    .directory
                    .is_some_and(|directory| threads.of_directory(record, directory, started))
        }
    });
    if newest.is_none() && held.is_empty() && run.shared_directory {
        return Err(Unnamed::SharedDirectory);
    }
    // A run keeps the thread it shows open, so it left one that is closed for one opened since.
    let left = newest.map_or(started, |record| threads.last(record).max(started));
    let mut later = (threads.open.iter())
        .filter(|(_, opened)| **opened >= left)
        .map(|(id, _)| id)
        .peekable();
    let written = |id: &String| threads.records.iter().any(|record| record.thread.id == *id);
    match newest {
        Some(record) if threads.opened(record).is_some() || later.peek().is_none() => {
            Ok((record.thread.id.clone(), record.path.clone()))
        }
        _ if later.peek().is_some() && later.all(written) => Err(Unnamed::NotFound),
        _ => Err(Unnamed::NotStarted),
    }
}

/// A person's thread, as it is looked at for what was last sent to a run.
pub(crate) struct Recent {
    pub(crate) id: String,
    pub(crate) directory: String,
    pub(crate) record: PathBuf,
    /// When it was opened, where it is open now and was begun before.
    pub(crate) reopened: Option<u64>,
}

/// The person's threads that are open now or were written since `instant`, at most `most` of them,
/// the ones written last.
pub(crate) fn recent(home: &Path, instant: u64, most: usize) -> Vec<Recent> {
    let Threads { open, mut records } =
        Threads::read(&roots(home), None, instant, &mut Headers::default());
    records.retain(|record| record.thread.user);
    records.sort_unstable_by_key(|record| Reverse(record.written));
    // Two accounts may share one folder of records.
    let mut seen = HashSet::new();
    records.retain(|record| {
        let file = record.path.file_name().map(OsStr::to_owned);
        seen.insert((record.thread.id.clone(), file))
    });
    records.truncate(most);
    (records.into_iter())
        .map(|Record { thread, path, .. }| {
            let opened = open.get(&thread.id).copied();
            let before = |opened: &u64| {
                let begun = begun(&thread.id);
                begun.is_some_and(|begun| *opened > begun + interfaces::OPENING_MILLISECONDS)
            };
            Recent {
                reopened: opened.filter(before),
                id: thread.id,
                directory: thread.directory,
                record: path,
            }
        })
        .collect()
}

/// The thread the run of `probe` shows, and the directory whose files tell it: of those its own
/// processes hold open, the one opened or written last, else the one its interface noted. `known`
/// is the one it was last found in.
#[must_use]
pub fn shown(home: &Path, probe: &RunProbe, known: Option<&str>) -> (Shown, Option<PathBuf>) {
    (roots(home).into_iter())
        .find_map(|root| match shown_in(&root, probe, known) {
            Shown::Unknown => None,
            told => Some((told, Some(root))),
        })
        .unwrap_or((Shown::Unknown, None))
}

fn shown_in(root: &Path, probe: &RunProbe, known: Option<&str>) -> Shown {
    let processes = probe.processes.as_slice();
    let Some(started) = (processes.first()).and_then(|run| unix_milliseconds(run.created)) else {
        return Shown::Unknown;
    };
    let roots = [root.to_owned()];
    let threads = Threads::read(&roots, None, started, &mut Headers::default());
    let held = threads.held(&roots, processes);
    if let Some(newest) = threads.newest(|record| held.contains(&record.thread.id)) {
        return Shown::Thread(newest.thread.id.clone());
    }
    let (views, named) = (interfaces::views(root), probe.named.as_deref());
    match interfaces::shown(&views, processes, &threads, named, known) {
        Shown::Unknown => interfaces::answered(root, processes, &threads),
        told => told,
    }
}

/// The directory that holds the thread `id`: where several do, as of two accounts that share one
/// folder of records, one in which it is open, else the one it was written in last.
pub(crate) fn directory_of(home: &Path, id: &str) -> Option<PathBuf> {
    let mut roots = roots(home);
    // The first of those that are equal.
    roots.reverse();
    (roots.into_iter())
        .filter_map(|root| {
            let open = locks::open(&lock_folder(&root)).contains_key(id);
            let of = std::slice::from_ref(&root);
            let records = records(of, &HashSet::from([id]), None, &mut Headers::default());
            let written = records.iter().map(|record| record.written).max();
            (open || written.is_some()).then_some(((open, written), root))
        })
        .max_by_key(|(holds, _)| *holds)
        .map(|(_, root)| root)
}

/// The threads of `directory` opened or written since `started`, only those still open if any is;
/// of those, where another run left the directory at `neighbour_left`, the ones that were still open
/// or written once that run's own had closed.
#[must_use]
pub fn stored_sessions(
    home: &Path,
    directory: &str,
    started: u64,
    neighbour_left: Option<u64>,
) -> Vec<String> {
    let threads = Threads::read(&roots(home), None, started, &mut Headers::default());
    let open = |record: &&Record| threads.opened(record).is_some();
    let now = system_milliseconds(Ok(SystemTime::now())).unwrap_or(0);
    let found: Vec<_> = (threads.records.iter())
        .filter(|record| record.thread.user && threads.of_directory(record, directory, started))
        .filter(|record| {
            let shown = if open(record) { now } else { record.written };
            neighbour_left.is_none_or(|left| shown >= left + CLOSING_MILLISECONDS)
        })
        .collect();
    let any_open = found.iter().any(open);
    found
        .into_iter()
        .filter(|record| !any_open || open(record))
        .map(|record| record.thread.id.clone())
        .collect()
}

/// The record of the subagent thread `subagent` while its leading line names the conversation
/// `conversation` at the top of the threads that started it.
pub fn subagent(
    home: &Path,
    conversation: &str,
    subagent: &str,
    headers: &mut Headers,
) -> Option<PathBuf> {
    records(&roots(home), &HashSet::from([subagent]), None, headers)
        .into_iter()
        .filter(|Record { thread, .. }| {
            !thread.user && thread.id == subagent && thread.session.as_deref() == Some(conversation)
        })
        .max_by_key(|record| record.written)
        .map(|record| record.path)
}

/// The record of the person's thread `id`, the one written last where it has several.
pub fn recorded(home: &Path, id: &str, headers: &mut Headers) -> Option<PathBuf> {
    records(&roots(home), &HashSet::from([id]), None, headers)
        .into_iter()
        .filter(|Record { thread, .. }| thread.user && thread.id == id)
        .max_by_key(|record| record.written)
        .map(|record| record.path)
}

/// In the directories `roots`, the records of the `wanted` threads, found by name in the day
/// folders that can hold them, and every other one written since `started`, in the folders that
/// gained one since.
fn records(
    roots: &[PathBuf],
    wanted: &HashSet<&str>,
    started: Option<u64>,
    headers: &mut Headers,
) -> Vec<Record> {
    let recent = |written: Option<u64>| {
        let both = written.zip(started);
        both.is_some_and(|(written, started)| since(written, started))
    };
    let first = wanted.iter().map(|id| begun(id).unwrap_or(0)).min();
    let mut records = Vec::new();
    for (day, metadata) in roots.iter().flat_map(|root| days(root)) {
        let gained = recent(modified(&metadata));
        if !gained && first.is_none_or(|first| ended(&day).is_some_and(|ended| ended < first)) {
            continue;
        }
        for (name, path, metadata) in listed(&day) {
            let wanted = named(&name).is_some_and(|id| wanted.contains(id));
            if !metadata.is_file() || !name.ends_with(".jsonl") || !(wanted || gained) {
                continue;
            }
            // Windows updates a directory's entry of a file held open late, so the file is asked.
            let written = std::fs::metadata(&path).ok().as_ref().and_then(modified);
            let Some(written) = written.filter(|_| wanted || recent(written)) else {
                continue;
            };
            if let Some(thread) = headers.thread(&path) {
                records.push(Record {
                    thread,
                    path,
                    written,
                });
            }
        }
    }
    records
}

/// The day folders of the directory `root`, each with its metadata.
fn days(root: &Path) -> impl Iterator<Item = (PathBuf, Metadata)> + use<> {
    let folders = |directory: &Path| {
        listed(directory)
            .into_iter()
            .filter(|(_, _, metadata)| metadata.is_dir())
            .map(|(_, path, metadata)| (path, metadata))
    };
    folders(&root.join("sessions"))
        .flat_map(move |(year, _)| folders(&year))
        .flat_map(move |(month, _)| folders(&month))
}

/// When the day of the day folder `<year>/<month>/<day>` had ended everywhere, in Unix
/// milliseconds: Codex files a record by the local date.
fn ended(day: &Path) -> Option<u64> {
    let mut parts = day.iter().rev().map(|part| part.to_str());
    let (day, month, year) = (parts.next()??, parts.next()??, parts.next()??);
    let began = rfc3339_milliseconds(&format!("{year}-{month}-{day}T00:00:00Z"))?;
    Some(began + DAY_MILLISECONDS)
}

/// When the thread `id` was started, in Unix milliseconds, which a version 7 UUID begins with.
fn begun(id: &str) -> Option<u64> {
    if id.as_bytes().get(14) != Some(&b'7') {
        return None;
    }
    u64::from_str_radix(&format!("{}{}", id.get(..8)?, id.get(9..13)?), 16).ok()
}

/// The thread a record's name gives.
fn named(record: &str) -> Option<&str> {
    let name = record.strip_prefix("rollout-")?.strip_suffix(".jsonl")?;
    let threads = name.get("2026-01-01T00-00-00-".len()..)?;
    Some(
        threads
            .split_once('_')
            .map_or(threads, |(thread, _)| thread),
    )
}

/// The thread a record's leading `session_meta` line names.
fn header(record: &Path) -> Option<Thread> {
    let line = leading_lines(record, 1).into_iter().next()?;
    let payload = line.get("payload")?;
    let (id, directory) = (text(payload, "id")?, text(payload, "cwd")?);
    let valid = text(&line, "type")? == "session_meta" && is_conversation_id(id);
    valid.then(|| Thread {
        id: id.to_owned(),
        directory: directory.to_owned(),
        user: text(payload, "thread_source").is_none_or(|source| source == "user"),
        session: text(payload, "session_id").map(str::to_owned),
    })
}
