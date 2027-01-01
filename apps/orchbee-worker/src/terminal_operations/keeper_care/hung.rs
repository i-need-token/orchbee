//! Another Keeper in place of one that hangs. A Keeper that answers nothing keeps every move and
//! every update waiting, takes no new terminal, and keeps the console of each that ends. The Worker
//! starts another beside it, has every Host attach that one too, makes it the Session's, and only
//! then retires the hung one, so a computer that cannot start another keeps the one it has.
//!
//! Its end ends no program that a running Host has, and it is never ended while it alone holds one:
//! each program its last status named has to have ended or be held by the new Keeper, which knows
//! only what running Hosts offered it. One that told this Worker nothing was silent at its adoption
//! already, which succeeds only while every Host the Session records runs and every bound terminal
//! is in one of them; all that such a Keeper may hold alone is what no person can reach any more.
//!
//! One this Worker started that never came up holds nothing, so it is ended as a start that failed,
//! whether or not another can start: while it lived, the next Worker would wait for it instead of
//! giving up a lost Host's terminals.

use std::{
    error::Error,
    io,
    path::Path,
    thread,
    time::{Duration, Instant},
};

use orchbee_local_runtime::{HoldingState, KeeperProcess, KeeperStatus};

use super::{Cared, END_BOUND, Keepers, LINK_WAITS, Link, START_WAITS, attach_all, stale::ended};
use crate::{
    diagnostic_events,
    session_keeper::{RetiringKeeper, SessionKeeper, programs},
    terminal_operations::backoff::Backoff,
};

/// How long a Keeper may answer nothing before it counts as hung, in which it is asked five times.
/// Replacing one costs the programs of a macOS or Linux Session their exit status, and one that
/// only is slow answers far sooner.
const HUNG: Duration = Duration::from_secs(30);
/// How long the new Keeper may take to hold every program: a Host offers each to a new link within
/// 50 milliseconds.
const HOLD_BUDGET: Duration = Duration::from_secs(2);
/// How long apart two looks at what the new Keeper holds lie.
const HOLD_GAP: Duration = Duration::from_millis(20);

/// What a silent Keeper came to.
pub(super) enum Outcome {
    /// It stays the Session's.
    Stays,
    /// Another took its place.
    Replaced,
    /// It never came up and was ended.
    Ended,
}

/// A living Keeper that left the Worker unanswered.
pub(super) struct Silence {
    /// When it is asked again.
    again: Backoff,
    /// Since when it answered nothing at all; a refusal is an answer.
    since: Option<Instant>,
    /// The tries to replace it that failed in a row, and when the next may begin.
    tries: Backoff,
}

impl Silence {
    pub(super) const fn new(now: Instant) -> Self {
        Self {
            again: Backoff::new(now),
            since: None,
            tries: Backoff::new(now),
        }
    }

    /// Whether the Keeper is to be asked again at `now`.
    pub(super) fn is_due(&self, now: Instant) -> bool {
        self.again.is_due(now)
    }

    /// Forgets how long the Keeper was silent, since this Worker did not run meanwhile.
    pub(super) const fn excuse(&mut self) {
        self.since = None;
    }

    /// Notes that asking the Keeper failed with `error`, and once it hangs replaces it, or ends one
    /// that never came up.
    pub(super) fn unanswered(
        &mut self,
        error: &(dyn Error + 'static),
        hosts: &mut [Cared<'_>],
        keepers: &mut Keepers<'_>,
    ) -> Outcome {
        let now = Instant::now();
        self.again.failed(now, LINK_WAITS);
        let unused = keepers.keeper.as_ref().is_some_and(SessionKeeper::unused);
        // A refusal does not make a Keeper that was started come up.
        if !unused && !no_answer(error) {
            self.since = None;
            return Outcome::Stays;
        }
        let silent = now.duration_since(*self.since.get_or_insert(now));
        if silent < HUNG {
            return Outcome::Stays;
        }
        if unused && let Some(mut keeper) = keepers.keeper.take() {
            keeper.end(now + END_BOUND);
            return Outcome::Ended;
        }
        // A Host attaches two Keepers at most.
        if !self.tries.is_due(now) || keepers.retiring.is_some() {
            return Outcome::Stays;
        }
        let Some(program) = keepers.program else {
            return Outcome::Stays;
        };
        let taken = take_over(hosts, keepers, program);
        let replaced = taken.is_ok();
        if let Err((step, error)) = &taken
            && self.tries.failures() == 0
        {
            diagnostic_events::keeper_failed(step, error.as_ref());
        }
        if replaced || self.tries.failures() == 0 {
            diagnostic_events::keeper_hung(replaced, silent);
        }
        self.tries.failed(Instant::now(), START_WAITS);
        if replaced {
            Outcome::Replaced
        } else {
            Outcome::Stays
        }
    }
}

/// Starts a Keeper from `executable` in the slot beside the hung one, has every Host attach it, and
/// makes it the Session's at `runtime`; the hung one then retires. The error names the step that
/// failed, which leaves the hung one the Session's.
fn take_over(
    hosts: &mut [Cared<'_>],
    keepers: &mut Keepers<'_>,
    (runtime, executable): (&Path, &Path),
) -> Result<(), (&'static str, Box<dyn Error>)> {
    let hung = match keepers.keeper.as_ref() {
        Some(_) => None,
        // Only the Session record names one this Worker never reached.
        None => RetiringKeeper::unadopted(runtime).map_err(|error| ("adopt", error))?,
    };
    let (slot, held) = match (keepers.keeper.as_ref(), &hung) {
        (Some(keeper), _) => (keeper.slot(), keeper.last_programs()),
        (None, Some(hung)) => (hung.slot(), [].as_slice()),
        (None, None) => return Err(("adopt", io::Error::from(io::ErrorKind::NotFound).into())),
    };
    let mut new = SessionKeeper::start(runtime, slot.other(), executable)
        .map_err(|error| ("start", error))?;
    let taken = attach_all(&mut new, hosts)
        .map_err(|error| ("attach", error))
        .and_then(|()| holds(&mut new, held).map_err(|error| ("compare", error.into())))
        .and_then(|()| {
            new.make_current(runtime)
                .map_err(|error| ("commit", error.into()))
        });
    if let Err(failed) = taken {
        *keepers.retiring = Some(new.retire());
        return Err(failed);
    }
    *keepers.retiring = keepers
        .keeper
        .replace(new)
        .map(SessionKeeper::retire)
        .or(hung);
    for host in hosts.iter_mut().filter(|host| host.connection.keeper()) {
        host.watch.link = Link::Attached;
    }
    Ok(())
}

/// Waits until `new` holds everything of `held` that still runs.
fn holds(new: &mut SessionKeeper, held: &[KeeperProcess]) -> io::Result<()> {
    let deadline = Instant::now() + HOLD_BUDGET;
    while alone(held, &new.status()?, ended) {
        if Instant::now() >= deadline {
            return Err(io::Error::new(
                io::ErrorKind::TimedOut,
                "no running Host has a program the hung Keeper holds",
            ));
        }
        thread::sleep(HOLD_GAP);
    }
    Ok(())
}

/// Whether the hung Keeper, which holds the programs `held`, alone holds one that has not `ended`:
/// one that the new Keeper of `status` holds for no running Host.
fn alone(
    held: &[KeeperProcess],
    status: &KeeperStatus,
    ended: impl Fn(KeeperProcess) -> bool,
) -> bool {
    held.iter().any(|program| {
        programs(status).all(|taken| taken != (HoldingState::Held, *program)) && !ended(*program)
    })
}

/// Whether asking the Keeper failed because it answered nothing: no reply came in time, or it takes
/// no connection though its process lives.
fn no_answer(error: &(dyn Error + 'static)) -> bool {
    error.downcast_ref::<io::Error>().is_some_and(|error| {
        matches!(
            error.kind(),
            io::ErrorKind::TimedOut
                | io::ErrorKind::WouldBlock
                | io::ErrorKind::ConnectionRefused
                | io::ErrorKind::NotFound
        )
    })
}

#[cfg(test)]
mod tests {
    use orchbee_local_runtime::ProgramHolding;

    use super::*;

    const HOST: KeeperProcess = process(9);

    const fn process(pid: u32) -> KeeperProcess {
        KeeperProcess { pid, created: 1 }
    }

    fn status(taken: &[(HoldingState, u32)]) -> KeeperStatus {
        KeeperStatus {
            programs: taken
                .iter()
                .map(|(state, pid)| ProgramHolding {
                    holding: [1; 16],
                    owner: HOST,
                    state: *state,
                    process: process(*pid),
                    program_id: [1; 16],
                })
                .collect(),
            ..KeeperStatus::default()
        }
    }

    /// Ending the hung Keeper would end a program that only it holds, whatever else is held.
    #[test]
    fn a_running_program_no_host_offered_the_new_keeper_keeps_the_hung_one() {
        use HoldingState::{Held, Orphaned};
        const ENDED: u32 = 3;
        let alone = |held: &[u32], taken: &[(HoldingState, u32)]| {
            let held: Vec<_> = held.iter().copied().map(process).collect();
            alone(&held, &status(taken), |program| program.pid == ENDED)
        };
        assert!(!alone(&[1, 2, ENDED], &[(Held, 1), (Held, 2)]));
        assert!(alone(&[1, 2], &[(Held, 1)]));
        assert!(alone(&[1, 2], &[(Held, 1), (Orphaned, 2)]));
    }
}
