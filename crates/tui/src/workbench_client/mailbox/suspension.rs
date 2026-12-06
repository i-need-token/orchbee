//! How the mailbox's waits suspend the task that awaits them instead of blocking a thread. A wait
//! reads the change epoch under the mailbox lock together with its condition, releases the lock,
//! and stays suspended until a later change wakes it or until its timeout passes; it leaves that
//! timeout for the executor polling it on this thread. The mailbox itself never parks a thread or
//! reads a clock here: each host's executor does the parking, or, without a thread to park, polls
//! the task again on its next entry.

use super::{CommandMailbox, MailboxState};
use std::{
    cell::Cell,
    pin::{Pin, pin},
    sync::MutexGuard,
    task::{Context, Poll, Waker},
    time::Duration,
};

#[cfg(any(test, feature = "test-support"))]
use std::sync::atomic::Ordering;

/// The changes that suspended waits watch, kept in the mailbox state under its lock.
#[derive(Default)]
pub(super) struct Changes {
    /// Moves on every change, so a wait that read it under the lock sees any change after that.
    epoch: u64,
    /// The identity of the next wait to suspend.
    next_waiter: u64,
    /// The suspended waits, each woken by the next change.
    waiters: Vec<(u64, Waker)>,
}

impl Changes {
    /// Records a change and wakes every suspended wait to re-check its condition.
    pub(super) fn note(&mut self) {
        self.epoch = self.epoch.wrapping_add(1);
        for (_, waker) in self.waiters.drain(..) {
            waker.wake();
        }
    }
}

impl CommandMailbox {
    /// Releases `state` and returns the wait for the mailbox's next change after it. The wait also
    /// resumes once `within` passes, when given, and whenever its task is polled again, like a
    /// condition variable's spurious wake: its caller re-checks its condition under a fresh lock.
    pub(super) fn change_after(
        &self,
        state: MutexGuard<'_, MailboxState>,
        within: Option<Duration>,
    ) -> Change<'_> {
        let epoch = state.changes.epoch;
        drop(state);
        Change {
            mailbox: self,
            epoch,
            within,
            waiter: None,
        }
    }
}

/// A wait for the mailbox's next change; see [`CommandMailbox::change_after`].
pub(super) struct Change<'a> {
    mailbox: &'a CommandMailbox,
    epoch: u64,
    within: Option<Duration>,
    /// The identity it is registered under while suspended.
    waiter: Option<u64>,
}

impl Future for Change<'_> {
    type Output = ();

    fn poll(self: Pin<&mut Self>, context: &mut Context<'_>) -> Poll<()> {
        let change = self.get_mut();
        if change.waiter.is_some() {
            change.withdraw();
            return Poll::Ready(());
        }
        let mut state = change.mailbox.lock();
        if state.changes.epoch != change.epoch {
            return Poll::Ready(());
        }
        let changes = &mut state.changes;
        let waiter = changes.next_waiter;
        changes.next_waiter = waiter.wrapping_add(1);
        changes.waiters.push((waiter, context.waker().clone()));
        drop(state);
        change.waiter = Some(waiter);
        #[cfg(any(test, feature = "test-support"))]
        change
            .mailbox
            .waiting_threads
            .fetch_add(1, Ordering::SeqCst);
        if let Some(within) = change.within {
            RESUME_WITHIN.set(Some(
                RESUME_WITHIN
                    .get()
                    .map_or(within, |earliest| earliest.min(within)),
            ));
        }
        Poll::Pending
    }
}

impl Change<'_> {
    fn withdraw(&mut self) {
        if let Some(waiter) = self.waiter.take() {
            self.mailbox
                .lock()
                .changes
                .waiters
                .retain(|(registered, _)| *registered != waiter);
            #[cfg(any(test, feature = "test-support"))]
            self.mailbox.waiting_threads.fetch_sub(1, Ordering::SeqCst);
        }
    }
}

impl Drop for Change<'_> {
    fn drop(&mut self) {
        self.withdraw();
    }
}

thread_local! {
    /// The earliest timeout among the waits that suspended on this thread since an executor last
    /// took it.
    static RESUME_WITHIN: Cell<Option<Duration>> = const { Cell::new(None) };
}

/// Runs `future`, which waits only on mailboxes, to completion on the caller. Each time it waits,
/// `park` blocks the caller until `waker` is woken or until the duration it is given passes: the
/// earliest timeout among the waits that suspended, or `None` when none has one.
pub fn block_on_with<F: Future>(
    future: F,
    waker: &Waker,
    mut park: impl FnMut(Option<Duration>),
) -> F::Output {
    let mut context = Context::from_waker(waker);
    let mut future = pin!(future);
    loop {
        RESUME_WITHIN.set(None);
        if let Poll::Ready(output) = future.as_mut().poll(&mut context) {
            return output;
        }
        park(RESUME_WITHIN.take());
    }
}

/// Polls `future`, which waits only on mailboxes, once on the caller, for a host that has no thread
/// to park: the future runs until it finishes or waits. It needs no waker, since a suspended wait
/// re-checks its condition, and its timeout against its own clock, each time it is polled again;
/// the host polls it again on its next entry.
pub fn poll_once<F: Future + ?Sized>(future: Pin<&mut F>) -> Poll<F::Output> {
    RESUME_WITHIN.set(None);
    let polled = future.poll(&mut Context::from_waker(Waker::noop()));
    // The waits' timeouts serve an executor that parks; this host polls on its own schedule.
    RESUME_WITHIN.set(None);
    polled
}
