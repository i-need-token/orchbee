//! Which thread a Codex interface shows while Codex's background server holds the locks of every
//! interface's threads. Up to Codex 0.179 each interface notes, under its own process ID, in the
//! log that every Codex of one configuration directory shares, `logs_<n>.sqlite` in there:
//!
//! - a connection to the small tool server it keeps for its threads. The background server makes
//!   one for each thread the interface opens, moments after it made the thread's lock;
//! - an answer it shows whole, within milliseconds of when the thread's record has it. That tells
//!   apart two interfaces that opened their threads at the same moment.
//!
//! Only the process, the time and the part of Codex that noted a row are used, never its words.
//! Codex soon forgets the older rows of a busy interface, so what was read of them is kept here.
//!
//! Later ones note only the answers, each interface in a log of its own that its process has open,
//! `log/tui/<run>.<number>.log`. Beside the time a line is only asked whether it is such a note;
//! those that hold the words of an answer are passed over.

use super::{Record, Threads, begun};
use crate::{
    RunAnchor,
    files::{listed, tail_text},
    followed::Followed,
    locks,
    sqlite::Row,
    times::{rfc3339_milliseconds, since, unix_milliseconds},
};
use serde::Deserialize;
use std::{
    collections::BTreeMap,
    ops::Range,
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

/// The part of Codex that notes a connection to an interface's tool server.
const CONNECTED: &str = "rmcp::transport::streamable_http_server::session::local";
/// The part that notes an answer an interface shows whole.
const ANSWERED: &str = "codex_tui::app::agent_message_consolidation";
/// What that part says after the time in a log of an interface's own.
const ANSWERED_ALONE: &str = "DEBUG ConsolidateAgentMessage: ";
/// How long after a thread was opened its interface may note the connection.
pub(super) const OPENING_MILLISECONDS: u64 = 2_000;
/// How long after an answer was recorded its interface may note it, and how long before.
const SHOWING_MILLISECONDS: u64 = 250;
const AHEAD_MILLISECONDS: u64 = 20;
/// How much of a record's end is looked at for an answer.
const END_BYTES: u64 = 1024 * 1024;
/// The most bytes of the log read at once. Codex keeps it well below.
const MAXIMUM_LOG_BYTES: u64 = 192 * 1024 * 1024;
/// The most views remembered, the latest ones.
const MAXIMUM_VIEWS: usize = 4_096;
/// How many of the last answers in a log of an interface's own are looked for in the records.
const MAXIMUM_ANSWERS: usize = 4;

/// One thread an interface showed, until it opened the next.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct View {
    /// The interface, as Codex names a process in its log: `pid:<process ID>:<random>`.
    interface: String,
    /// When it noted the connection, in Unix milliseconds; zero where the log had forgotten that.
    connected: u64,
    /// When it noted the latest answer it showed there.
    answered: Option<u64>,
}

impl View {
    /// Whether one of `processes` is the interface.
    fn of(&self, processes: &[RunAnchor]) -> bool {
        let noted = self.connected.max(self.answered.unwrap_or(0));
        let pid = self.interface.split(':').nth(1);
        let pid = pid.and_then(|pid| pid.parse::<u32>().ok());
        processes.iter().any(|process| {
            pid == Some(process.pid)
                && unix_milliseconds(process.created).is_some_and(|started| since(noted, started))
        })
    }
}

/// What was read of one log so far.
#[derive(Debug)]
struct Notes {
    log: Followed,
    views: Vec<View>,
}

/// The notes of each configuration directory.
static NOTES: Mutex<BTreeMap<PathBuf, Notes>> = Mutex::new(BTreeMap::new());

/// The views every interface of the configuration directory `root` noted, in the order they were
/// noted.
pub(super) fn views(root: &Path) -> Vec<View> {
    let Some(log) = newest_log(root) else {
        return Vec::new();
    };
    let unread = || Notes {
        log: Followed::new(&log),
        views: Vec::new(),
    };
    // Rows are added only once read whole, so a poisoned lock is reused.
    let mut notes = NOTES.lock().unwrap_or_else(PoisonError::into_inner);
    let notes = notes.entry(root.to_owned()).or_insert_with(unread);
    if !notes.log.is(&log) {
        *notes = unread();
    }
    for (interface, at, connected) in notes.log.added("logs", MAXIMUM_LOG_BYTES, noted) {
        notes.add(interface, at, connected);
    }
    let forgotten = notes.views.len().saturating_sub(MAXIMUM_VIEWS);
    notes.views.drain(..forgotten);
    notes.views.clone()
}

/// The log in `root`, whose number goes up with its form.
fn newest_log(root: &Path) -> Option<PathBuf> {
    listed(root)
        .into_iter()
        .filter_map(|(name, path, _)| {
            let number = name.strip_prefix("logs_")?.strip_suffix(".sqlite")?;
            Some((number.parse::<u32>().ok()?, path))
        })
        .max_by_key(|(number, _)| *number)
        .map(|(_, path)| path)
}

impl Notes {
    fn add(&mut self, interface: String, at: u64, connected: bool) {
        let mut earlier = self.views.iter_mut().rev();
        match earlier.find(|view| view.interface == interface) {
            Some(view) if !connected => view.answered = Some(at),
            _ => self.views.push(View {
                interface,
                connected: if connected { at } else { 0 },
                answered: (!connected).then_some(at),
            }),
        }
    }
}

/// The interface that noted `row`, when in Unix milliseconds, and whether it notes a connection
/// rather than an answer.
fn noted(row: &Row<'_>) -> Option<(String, u64, bool)> {
    let connected = match row.text("target")? {
        CONNECTED => true,
        ANSWERED => false,
        _ => return None,
    };
    let seconds = u64::try_from(row.integer("ts")?).ok()?;
    let nanoseconds = u64::try_from(row.integer("ts_nanos")?).ok()?;
    let at = seconds
        .checked_mul(1_000)?
        .checked_add(nanoseconds / 1_000_000)?;
    Some((row.text("process_uuid")?.to_owned(), at, connected))
}

/// What is known of the thread a run shows.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Shown {
    /// This one, the last it showed that has a record.
    Thread(String),
    /// This one when it showed an answer at that time, in Unix milliseconds. It may have gone to
    /// another since.
    Answered(String, u64),
    /// It showed none yet that has a record.
    Empty,
    /// Nothing tells.
    Unknown,
}

/// The thread that the interface among `processes` shows, of `threads`, by `views`, those of every
/// interface. `named` is the one the run's command line names, and `known` the one the run was last
/// found in.
pub(super) fn shown(
    views: &[View],
    processes: &[RunAnchor],
    threads: &Threads,
    named: Option<&str>,
    known: Option<&str>,
) -> Shown {
    let openings = openings(threads);
    let found = opened(views, &openings, threads);
    let user = |id: &str| (threads.records.iter()).any(|r| r.thread.user && r.thread.id == id);
    let open = |id: &str| threads.open.contains_key(id);
    let (mut left, mut empty, mut unsure) = (None, false, false);
    let own = views.iter().zip(&found).rev();
    for (view, found) in own.filter(|(view, _)| view.of(processes)) {
        let near = &openings[near(view, &openings)];
        let thread = match found {
            Some(index) => Some(openings[*index].1),
            None => (view.answered).and_then(|at| answer(at, threads.records.iter())),
        };
        match thread {
            Some(id) if !user(id) => empty = true,
            Some(id) if open(id) => return Shown::Thread(id.to_owned()),
            // Left since, as every thread an interface shows stays open.
            Some(id) => left = left.or(Some(id)),
            // One of several that were opened at the same moment.
            None if !near.is_empty() => {
                if let Some(named) = named.filter(|named| near.iter().any(|(_, id)| id == named)) {
                    return Shown::Thread(named.to_owned());
                }
                unsure = true;
                break;
            }
            // Of a thread that was open already, or of none.
            None => unsure = true,
        }
    }
    let known = known.filter(|known| unsure && (empty || open(known)));
    match left.or(known) {
        Some(id) => Shown::Thread(id.to_owned()),
        None if empty && !unsure => Shown::Empty,
        None => Shown::Unknown,
    }
}

/// The thread of `threads` whose answer the interface among `processes` showed last, by the log of
/// its own in `root`.
pub(super) fn answered(root: &Path, processes: &[RunAnchor], threads: &Threads) -> Shown {
    let folder = root.join("log").join("tui");
    let logs = (listed(&folder).into_iter())
        .filter(|(name, _, metadata)| metadata.is_file() && name.ends_with(".log"))
        .map(|(_, path, _)| path)
        .collect();
    let own = locks::writing(&folder, logs, processes).unwrap_or_default();
    let mut times: Vec<u64> = own.iter().flat_map(|log| answers(log)).collect();
    times.sort_unstable();
    (times.into_iter().rev().take(MAXIMUM_ANSWERS))
        .find_map(|at| Some((answer(at, threads.records.iter())?, at)))
        .map_or(Shown::Unknown, |(thread, at)| {
            Shown::Answered(thread.to_owned(), at)
        })
}

/// When an interface noted the answers it showed, by the `log` it writes now, or while that has
/// none by the one before it, which Codex left because it was full.
fn answers(log: &Path) -> Vec<u64> {
    let noted = |log: &Path| -> Vec<u64> {
        let end = tail_text(log, END_BYTES).unwrap_or_default();
        let times = end.lines().filter_map(|line| {
            let (at, said) = line.split_once(' ')?;
            let answer = said.trim_start().starts_with(ANSWERED_ALONE);
            answer.then(|| rfc3339_milliseconds(at)).flatten()
        });
        times.collect()
    };
    let before = || {
        let (run, number) = log.file_stem()?.to_str()?.rsplit_once('.')?;
        let before = number.parse::<u64>().ok()?.checked_sub(1)?;
        Some(log.with_file_name(format!("{run}.{before}.log")))
    };
    let times = noted(log);
    if times.is_empty() {
        return before().map(|log| noted(&log)).unwrap_or_default();
    }
    times
}

/// When each thread was opened, as far as its lock and its own ID tell, in Unix milliseconds;
/// subagents' aside.
fn openings(threads: &Threads) -> Vec<(u64, &str)> {
    let subagent = |id: &str| (threads.records.iter()).any(|r| !r.thread.user && r.thread.id == id);
    let locked = (threads.open.iter()).map(|(id, made)| (*made, id.as_str()));
    let started = threads.records.iter().filter_map(|record| {
        let id = record.thread.id.as_str();
        let begun = begun(id)?;
        let lock = threads.open.get(id);
        // Its lock was made with it.
        let same = lock.is_some_and(|made| made.abs_diff(begun) <= OPENING_MILLISECONDS);
        (!same).then_some((begun, id))
    });
    let mut openings: Vec<_> = (locked.chain(started))
        .filter(|(_, id)| !subagent(id))
        .collect();
    openings.sort_unstable();
    openings.dedup();
    openings
}

/// Those of `openings`, in the order of their times, that `view` may be of.
fn near(view: &View, openings: &[(u64, &str)]) -> Range<usize> {
    let first = view.connected.saturating_sub(OPENING_MILLISECONDS);
    openings.partition_point(|(at, _)| *at < first)
        ..openings.partition_point(|(at, _)| *at <= view.connected)
}

/// Which of `openings` each of `views` is of: the only one near it that is no other's, else, of
/// several, the one whose thread recorded the answer shown.
fn opened(views: &[View], openings: &[(u64, &str)], threads: &Threads) -> Vec<Option<usize>> {
    let mut found = vec![None; views.len()];
    let mut told = vec![None; views.len()];
    loop {
        let before = found.clone();
        for (index, view) in views.iter().enumerate() {
            if found[index].is_some() {
                continue;
            }
            let free = |opening: &usize| !found.contains(&Some(*opening));
            let near: Vec<_> = near(view, openings).filter(free).collect();
            found[index] = match near[..] {
                [] => None,
                [sole] => Some(sole),
                _ => {
                    let of = |opening: &usize| {
                        let id = openings[*opening].1;
                        let own = threads.records.iter().filter(|r| r.thread.id == id);
                        (view.answered).and_then(|at| answer(at, own))
                    };
                    let told = told[index].get_or_insert_with(|| {
                        near.iter()
                            .copied()
                            .filter(|o| of(o).is_some())
                            .collect::<Vec<_>>()
                    });
                    sole(told.iter().copied().filter(free))
                }
            };
        }
        if found == before {
            return found;
        }
    }
}

/// The only thread of `records` that recorded an answer as it was `shown`.
fn answer<'a>(shown: u64, records: impl Iterator<Item = &'a Record>) -> Option<&'a str> {
    let mut threads: Vec<_> = records
        .filter(|record| record.thread.user && since(record.written, shown))
        .filter(|record| records_answer(&record.path, shown))
        .map(|record| record.thread.id.as_str())
        .collect();
    threads.sort_unstable();
    threads.dedup();
    sole(threads.into_iter())
}

fn sole<T>(mut of: impl Iterator<Item = T>) -> Option<T> {
    let first = of.next()?;
    of.next().is_none().then_some(first)
}

/// Whether the end of `record` holds an answer that was written as it was `shown`. Only when a line
/// was written and whose it is are looked at.
fn records_answer(record: &Path, shown: u64) -> bool {
    #[derive(Deserialize)]
    struct Line {
        timestamp: String,
        payload: Payload,
    }
    #[derive(Deserialize)]
    struct Payload {
        role: Option<String>,
    }
    tail_text(record, END_BYTES).is_ok_and(|end| {
        end.lines()
            .rev()
            .filter_map(|line| serde_json::from_str::<Line>(line).ok())
            .filter(|line| line.payload.role.as_deref() == Some("assistant"))
            .filter_map(|line| rfc3339_milliseconds(&line.timestamp))
            .any(|written| {
                written <= shown + AHEAD_MILLISECONDS
                    && shown.saturating_sub(written) <= SHOWING_MILLISECONDS
            })
    })
}
