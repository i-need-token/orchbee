//! Runs the mailbox's waits on a test thread, for tests that play the worker's part or drive the
//! worker themselves: the thread parks while a wait is suspended, as the native host's does.

use super::block_on_with;
use std::{
    sync::Arc,
    task::{Wake, Waker},
    thread::{self, Thread},
};

/// Runs a future that waits only on mailboxes to completion on the calling thread.
pub(in crate::workbench_client) trait BlockOn: Future + Sized {
    /// Polls this future on the calling thread until it completes, parking the thread while it
    /// waits.
    fn block_on(self) -> Self::Output {
        let waker = Waker::from(Arc::new(Unpark(thread::current())));
        block_on_with(self, &waker, |within| match within {
            Some(within) => thread::park_timeout(within),
            None => thread::park(),
        })
    }
}

impl<F: Future> BlockOn for F {}

/// Wakes a waiting task by unparking the thread that polls it.
struct Unpark(Thread);

impl Wake for Unpark {
    fn wake(self: Arc<Self>) {
        self.0.unpark();
    }

    fn wake_by_ref(self: &Arc<Self>) {
        self.0.unpark();
    }
}
