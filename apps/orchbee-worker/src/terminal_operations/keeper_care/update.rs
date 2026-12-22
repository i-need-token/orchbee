//! The Keeper update (`proposals/platform/host-handover.md`, the H4 design and H5's M7). A Worker
//! that answers for a Keeper running another installation's program updates it to its own once
//! nothing it holds is moving or orphaned. On Windows, where every Host holding terminals must have
//! attached it too, a new Keeper takes every holding over and the old one retires (`replacement`);
//! on macOS and Linux the Keeper executes the Worker's program in its own process, keeping every
//! holding and connection. A failed update leaves the old Keeper in charge and is tried again
//! later; an update that cannot begin for [`BLOCKED`] counts as a failed one. Moves wait while an
//! update is due, but no longer once [`PATIENCE`] of them failed.

use std::{
    error::Error,
    io,
    path::Path,
    time::{Duration, Instant},
};

use orchbee_local_runtime::{HoldingState, KeeperStatus};

use super::{
    super::backoff::{Backoff, Waits},
    Cared, Keepers,
};
use crate::{diagnostic_events, session_keeper::SessionKeeper};

#[cfg(windows)]
mod replacement;
#[cfg(test)]
mod tests;

#[cfg(windows)]
pub(super) use replacement::retire;

/// How long after a failed update the next may begin.
const RETRY_WAITS: Waits = (Duration::from_secs(30), Duration::from_secs(10 * 60));
/// Failed updates after which moves run under the old Keeper instead of waiting for the next one.
const PATIENCE: u32 = 3;
/// How long a due update may stay unable to begin before it counts as a failed one: the Keeper holds
/// something that is not held for a running Host or does not answer, or on Windows a Host that holds
/// terminals there did not attach it, or a Keeper still retires or may not start yet.
const BLOCKED: Duration = Duration::from_secs(60);

/// Whether the Session's Keeper is updated, judged once for each Keeper the Worker answers for.
pub(super) struct KeeperUpdate {
    /// The Keeper last judged, and whether it needs an update.
    judged: Option<((u32, u64), bool)>,
    /// The updates that failed in a row, and when the next may begin.
    attempts: Backoff,
    /// Since when a due update could not begin.
    blocked: Option<Instant>,
}

impl KeeperUpdate {
    pub(super) const fn new(now: Instant) -> Self {
        Self {
            judged: None,
            attempts: Backoff::new(now),
            blocked: None,
        }
    }

    /// Whether an update is due or not yet judged for the current Keeper, which moves wait for.
    pub(super) fn pending(&self, keeper: Option<&SessionKeeper>) -> bool {
        let Some(keeper) = keeper else {
            return false;
        };
        match self.judged {
            Some((judged, due)) if judged == keeper.identity() => {
                due && self.attempts.failures() < PATIENCE
            }
            _ => true,
        }
    }

    /// Updates the Keeper when it runs another program than the Worker's own Host and nothing it
    /// holds is moving, orphaned, or unheld by a Host.
    pub(super) fn run(&mut self, hosts: &[Cared<'_>], keepers: &mut Keepers<'_>) {
        let Some(old) = keepers.keeper.as_mut() else {
            return;
        };
        let due = match self.judged {
            Some((judged, due)) if judged == old.identity() => due,
            _ => {
                // A Keeper whose program cannot be read, one that cannot update, or a Worker that
                // knows no program to update to keeps the Keeper it has.
                let due = keepers.program.is_some_and(|(_, executable)| {
                    updatable(old) && old.runs(executable) == Some(false)
                });
                self.judged = Some((old.identity(), due));
                self.blocked = None;
                due
            }
        };
        let Some((runtime, executable)) = keepers.program else {
            return;
        };
        let now = Instant::now();
        if !due || !self.attempts.is_due(now) {
            return;
        }
        #[cfg(windows)]
        {
            if keepers.retiring.is_some() {
                return self.blocked("wait-retiring", now);
            }
            let mut holding = hosts.iter().filter(|host| host.connection.keeper());
            if holding.any(|host| !host.watch.attached()) {
                return self.blocked("wait-attach", now);
            }
        }
        let status = match old.status() {
            Ok(status) if settled(&status) => status,
            Ok(_) => return self.blocked("wait-held", now),
            Err(_) => return self.blocked("wait-status", now),
        };
        // A restart's successor Worker adopts the Hosts a few milliseconds before its Server's
        // commit names it in the Session record; a new Keeper started before then is refused, and
        // the update would wait out its spacing.
        #[cfg(windows)]
        if !SessionKeeper::may_start(runtime) {
            return self.blocked("wait-start", now);
        }
        self.blocked = None;
        self.apply(hosts, keepers, (runtime, executable), &status, now);
    }

    /// Replaces the Keeper with a new one started from the Worker's program.
    #[cfg(windows)]
    fn apply(
        &mut self,
        hosts: &[Cared<'_>],
        keepers: &mut Keepers<'_>,
        program: (&Path, &Path),
        _status: &KeeperStatus,
        began: Instant,
    ) {
        replacement::update(self, hosts, keepers, program, began);
    }

    /// Has the Keeper execute the Worker's program in its own process. One that does not answer
    /// within the update's bound may still do so, so its program is read again before the next try.
    #[cfg(unix)]
    fn apply(
        &mut self,
        _hosts: &[Cared<'_>],
        keepers: &mut Keepers<'_>,
        (_, executable): (&Path, &Path),
        status: &KeeperStatus,
        began: Instant,
    ) {
        let Some(keeper) = keepers.keeper.as_mut() else {
            return;
        };
        match keeper.reexec(executable) {
            Ok(Ok(())) => {
                self.judged = Some((keeper.identity(), false));
                diagnostic_events::keeper_updated(
                    status.holdings.len(),
                    status.programs.len(),
                    began.elapsed(),
                );
            }
            Ok(Err(refusal)) => self.failed("reexec", &refusal),
            Err(error) => {
                self.judged = None;
                self.failed("reexec", &error);
            }
        }
    }

    /// Notes at `now` that a due update cannot begin, waiting at `step`; once it could not for
    /// [`BLOCKED`] in a row, that counts as a failed update.
    fn blocked(&mut self, step: &'static str, now: Instant) {
        let since = *self.blocked.get_or_insert(now);
        if now.saturating_duration_since(since) >= BLOCKED {
            self.blocked = None;
            self.failed(step, &io::Error::from(io::ErrorKind::TimedOut));
        }
    }

    /// Records a failed update; the next may begin after a wait.
    fn failed(&mut self, step: &'static str, error: &(dyn Error + 'static)) {
        self.attempts.failed(Instant::now(), RETRY_WAITS);
        diagnostic_events::keeper_update_failed(step, self.attempts.failures(), error);
    }
}

/// Whether `keeper` can be updated at all: every Windows Keeper can be replaced.
#[cfg(windows)]
const fn updatable(_keeper: &SessionKeeper) -> bool {
    true
}

/// Whether `keeper` can be updated at all: a macOS or Linux Keeper must offer the update in place.
#[cfg(unix)]
fn updatable(keeper: &SessionKeeper) -> bool {
    keeper.reexecs()
}

/// Whether every holding `status` reports is held for a running Host: none moving, orphaned, or in
/// a state this build does not know, which an update would have to carry across.
fn settled(status: &KeeperStatus) -> bool {
    status
        .holdings
        .iter()
        .all(|holding| holding.state == HoldingState::Held)
        && status
            .programs
            .iter()
            .all(|program| program.state == HoldingState::Held)
}
