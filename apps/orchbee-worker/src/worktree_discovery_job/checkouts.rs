//! What Git last said of each checkout Clients ask about, so that asking again starts no process
//! while nothing says that the checkout may have changed. Its branch facts stand while the files
//! they come from are the same, which every question compares; its line counts also stand only while
//! no entry of its working tree changes, which a watch of the checkout notices. Where a checkout
//! cannot be watched, its counts stand for a while that doubles as long as Git keeps saying the
//! same. A checkout nobody asks about for a while is forgotten with its watch, and asking again
//! reads it anew.

use super::{JobOutcome, LineChanges};
use std::{
    path::Path,
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError},
    time::Instant,
};

mod apart;
mod memory;
mod place;
mod watch;

pub(super) use apart::Apart;
use memory::{Memory, Next, Task};
pub(super) use place::{Found, Held, Names, Place, Sources, find, held, worktrees_in};

/// Whether the system watches each folder by itself, so that folders which came to be in a watched
/// checkout have to be looked for.
const FOLLOWS_FOLDERS: bool = cfg!(target_os = "linux");

/// What Git said when it was asked about a checkout.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Said {
    /// The branch headers of its status, the diagnostics beside them, and its line counts.
    Status {
        status: Vec<u8>,
        stderr: Vec<u8>,
        changes: Changes,
    },
    /// Git refused, or gave no answer in time.
    Failed(JobOutcome),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Changes {
    /// Nobody asked for them.
    Uncounted,
    /// They could not be counted.
    Unknown,
    /// Counting ran out of its time or bytes.
    Overran,
    Lines(LineChanges),
}

impl Said {
    /// The outcome of a job that asked for this, with or without line counts.
    pub(super) fn outcome(self, counted: bool) -> JobOutcome {
        match self {
            Self::Status { status, stderr, .. } if !counted => {
                JobOutcome::StatusCompleted { status, stderr }
            }
            Self::Status {
                status,
                stderr,
                changes,
            } => JobOutcome::StatusWithChangesCompleted {
                status,
                stderr,
                changes: match changes {
                    Changes::Lines(changes) => Some(changes),
                    Changes::Uncounted | Changes::Unknown | Changes::Overran => None,
                },
            },
            Self::Failed(outcome) => outcome,
        }
    }

    /// The line counts, when Git answered.
    fn changes(&self) -> Option<Changes> {
        match self {
            Self::Status { changes, .. } => Some(*changes),
            Self::Failed(_) => None,
        }
    }
}

/// One finished read of a checkout.
pub(super) struct Reading {
    /// The files behind the branch facts, as they were before Git was asked.
    pub(super) sources: Sources,
    pub(super) began: Instant,
    pub(super) ended: Instant,
    pub(super) said: Said,
    /// The entries of the checkout that no count depends on, when the read listed them.
    pub(super) apart: Option<Apart>,
    /// The read left out the count, which an earlier overrun has put to rest.
    pub(super) rested: bool,
}

/// Whether Git has to be asked.
#[derive(Debug, Eq, PartialEq)]
pub(super) enum Recall {
    /// What it said still stands.
    Stands(Said),
    Ask {
        /// Count lines too. A question for counts leaves them out while their checkout rests.
        count: bool,
    },
}

/// The remembered checkouts of one job slot. They and their watches end with it.
#[derive(Default)]
pub(super) struct Checkouts {
    shared: Arc<Shared>,
}

/// What the jobs and the watching thread share.
#[derive(Default)]
struct Shared {
    memory: Mutex<Memory>,
    /// Wakes the watching thread.
    turn: Condvar,
}

impl Shared {
    fn lock(&self) -> MutexGuard<'_, Memory> {
        self.memory.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Waits for what the watching thread has to do next; `None` once nothing is watched.
    fn next_task(&self) -> Option<Task> {
        let mut memory = self.lock();
        loop {
            let now = Instant::now();
            memory = match memory.next(now) {
                Next::Do(task) => return Some(task),
                Next::End => return None,
                Next::Rest(until) => {
                    let rest = until.saturating_duration_since(now);
                    self.turn
                        .wait_timeout(memory, rest)
                        .unwrap_or_else(PoisonError::into_inner)
                        .0
                }
            };
        }
    }
}

impl Checkouts {
    /// The branch and the upstream Git last named in the checkout at `root`.
    pub(super) fn names(&self, root: &Path) -> Names {
        self.shared.lock().names(root)
    }

    /// Whether what Git last said of the checkout at `root` answers a question asked now, while the
    /// files behind its branch facts are `sources`.
    pub(super) fn recall(&self, root: &Path, sources: &Sources, counted: bool) -> Recall {
        self.shared
            .lock()
            .recall(root, sources, counted, Instant::now())
    }

    /// Keeps what a read of the checkout at `root` said, and has the checkout watched when its
    /// counts depend on it.
    pub(super) fn remember(&self, root: &Path, reading: Reading) {
        let mut memory = self.shared.lock();
        memory.remember(root, reading);
        if memory.takes_thread() && watch::start(Arc::clone(&self.shared)).is_err() {
            memory.thread_ended(Instant::now());
        }
        drop(memory);
        self.shared.turn.notify_one();
    }
}

impl Drop for Checkouts {
    fn drop(&mut self) {
        self.shared.lock().close();
        self.shared.turn.notify_one();
    }
}
