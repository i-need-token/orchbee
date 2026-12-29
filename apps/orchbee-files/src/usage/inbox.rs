//! What waits for the thread that keeps the ledger: the Server's questions, which it takes first,
//! and what the readers found, who wait themselves once much of it waits. The thread runs only
//! while there is something to do, and ends only while nothing waits, so no question is lost
//! between one thread and the next.

use std::{
    collections::VecDeque,
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError},
    time::Instant,
};

use orchbee_agent_records::usage::{Limits, Reading};
use orchbee_files_protocol::{CallId, UsageQuestion};

use super::{ledger::Batch, places::Place, source::Source};

/// How many parts may wait before the readers do.
const MAXIMUM_PARTS: usize = 64;

/// A question of the Server and when it came.
#[derive(Debug)]
pub(super) struct Ask {
    pub(super) call: CallId,
    pub(super) question: UsageQuestion,
    pub(super) at: Instant,
}

impl Ask {
    /// Whether the Client has no report to show yet.
    pub(super) fn first(&self) -> bool {
        matches!(self.question, UsageQuestion::Report { known: None, .. })
    }
}

/// What the threads that list, read and save hand over.
#[derive(Debug)]
pub(super) enum Part {
    /// Every record there is.
    Listed(Vec<Source>),
    /// The account that asked for the answers that follow of a record.
    Account(Arc<Source>, u64),
    Answers(Arc<Source>, Batch),
    Limits(Arc<Source>, Limits),
    /// A record is read up to where its reading stands; to its end when nothing stopped it.
    Read(Arc<Source>, Reading, Result<bool, std::io::ErrorKind>),
    /// The place of the conversations that start in a folder, and whether a repository says so.
    Placed(String, Place, bool),
    /// One reader has nothing left to read.
    Ended,
    /// The ledger was saved, or could not be.
    Saved(Result<(), std::io::ErrorKind>),
}

pub(super) enum Item {
    Ask(Ask),
    Part(Part),
    /// The process ends.
    Drained,
}

#[derive(Default)]
pub(super) struct Inbox {
    state: Mutex<State>,
    changed: Condvar,
}

#[derive(Default)]
struct State {
    asks: VecDeque<Ask>,
    parts: VecDeque<Part>,
    /// A thread keeps the ledger.
    kept: bool,
    drained: bool,
}

impl Inbox {
    /// Queues `ask`. Answers whether the caller has to start the thread that takes it.
    pub(super) fn ask(&self, ask: Ask) -> bool {
        let mut state = self.lock();
        if state.drained {
            return false;
        }
        state.asks.push_back(ask);
        self.changed.notify_all();
        !std::mem::replace(&mut state.kept, true)
    }

    /// Queues `part`, waiting while many are queued.
    pub(super) fn found(&self, part: Part) {
        let mut state = self.lock();
        while state.parts.len() >= MAXIMUM_PARTS && !state.drained {
            state = self.wait(state);
        }
        state.parts.push_back(part);
        self.changed.notify_all();
    }

    /// The next item, waiting for one until `until`.
    pub(super) fn next(&self, until: Instant) -> Option<Item> {
        let mut state = self.lock();
        loop {
            if state.drained {
                return Some(Item::Drained);
            }
            if let Some(ask) = state.asks.pop_front() {
                return Some(Item::Ask(ask));
            }
            if let Some(part) = state.parts.pop_front() {
                self.changed.notify_all();
                return Some(Item::Part(part));
            }
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return None;
            }
            state = self
                .changed
                .wait_timeout(state, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }

    /// Notes that the thread that kept the ledger ends, unless something still waits for it.
    pub(super) fn end(&self) -> bool {
        let mut state = self.lock();
        let idle = state.drained || state.asks.is_empty() && state.parts.is_empty();
        if idle {
            state.kept = false;
            self.changed.notify_all();
        }
        idle
    }

    /// Drops the questions no thread could be started for.
    pub(super) fn abandon(&self) {
        let mut state = self.lock();
        state.asks.clear();
        state.kept = false;
        self.changed.notify_all();
    }

    /// Takes nothing more and tells the thread to end.
    pub(super) fn drain(&self) {
        self.lock().drained = true;
        self.changed.notify_all();
    }

    /// Waits until no thread keeps the ledger, at most until `deadline`.
    pub(super) fn ended_before(&self, deadline: Instant) {
        let left = deadline.saturating_duration_since(Instant::now());
        let state = self.lock();
        let _ = self
            .changed
            .wait_timeout_while(state, left, |state| state.kept);
    }

    /// A panic ends the process, so a poisoned lock is never observed.
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn wait<'a>(&self, state: MutexGuard<'a, State>) -> MutexGuard<'a, State> {
        self.changed
            .wait(state)
            .unwrap_or_else(PoisonError::into_inner)
    }
}
