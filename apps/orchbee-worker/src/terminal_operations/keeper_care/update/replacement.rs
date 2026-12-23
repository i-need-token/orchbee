//! The Keeper update on Windows (`proposals/platform/host-handover.md`, H4 design). The Worker starts
//! a new Keeper from its own program in the other slot, has every Host attach it, and commits once
//! the new Keeper holds every program the old one does that still runs; the old Keeper is then
//! retired. A failure before the commit retires the new Keeper instead, so the old one stays in
//! charge. Moves wait while a Keeper retires.

use std::{
    error::Error,
    io,
    path::Path,
    thread,
    time::{Duration, Instant},
};

use orchbee_local_runtime::{Holding, HoldingState, ProgramHolding};

use super::{
    super::{Cared, Keepers, attach_all, stale::ended},
    KeeperUpdate, settled,
};
use crate::{diagnostic_events, session_keeper::SessionKeeper};

/// How long the new Keeper may take to hold every holding the old one holds: a Host offers each
/// running terminal to a new link within 50 milliseconds.
const COMPARE_BUDGET: Duration = Duration::from_secs(2);
/// How long apart two comparisons of the Keepers' holdings lie.
const COMPARE_GAP: Duration = Duration::from_millis(20);

/// Replaces the current Keeper with a new one started from `program`, the Session runtime folder
/// and the Worker's Terminal Host.
pub(super) fn update(
    update: &mut KeeperUpdate,
    hosts: &[Cared<'_>],
    keepers: &mut Keepers<'_>,
    (runtime, executable): (&Path, &Path),
    began: Instant,
) {
    let Some(old) = keepers.keeper.as_mut() else {
        return;
    };
    let slot = old.slot().other();
    let mut new = match SessionKeeper::start(runtime, slot, executable) {
        Ok(new) => new,
        Err(error) => return failed(update, "start", error.as_ref(), None, keepers),
    };
    if let Err(error) = attach_all(&mut new, hosts) {
        return failed(update, "attach", error.as_ref(), Some(new), keepers);
    }
    let counts = match covered(old, &mut new) {
        Ok(counts) => counts,
        Err(error) => return failed(update, "compare", error.as_ref(), Some(new), keepers),
    };
    if let Err(error) = new.make_current(runtime) {
        return failed(update, "commit", &error, Some(new), keepers);
    }
    update.judged = Some((new.identity(), false));
    if let Some(old) = keepers.keeper.replace(new) {
        *keepers.retiring = Some(old.retire());
    }
    diagnostic_events::keeper_updated(counts.0, counts.1, began.elapsed());
}

/// Records a failed update and retires the new Keeper, if one started, so the old one stays.
fn failed(
    update: &mut KeeperUpdate,
    step: &'static str,
    error: &(dyn Error + 'static),
    new: Option<SessionKeeper>,
    keepers: &mut Keepers<'_>,
) {
    update.failed(step, error);
    if let Some(new) = new {
        *keepers.retiring = Some(new.retire());
    }
}

/// Waits until `new` holds every holding `old` does whose program runs, the same terminal or program
/// under the same holding id for the same Host with the same processes, and answers how many
/// terminal and program holdings `old` has. A Host holds nothing anew that ended: what a failed link
/// left of it goes with the old Keeper.
fn covered(
    old: &mut SessionKeeper,
    new: &mut SessionKeeper,
) -> Result<(usize, usize), Box<dyn Error>> {
    let deadline = Instant::now() + COMPARE_BUDGET;
    loop {
        let (before, after) = (old.status()?, new.status()?);
        if !settled(&before) {
            return Err(io::Error::other("a holding began to move during the update").into());
        }
        let terminals = before.holdings.iter().all(|held| {
            after.holdings.iter().any(|copy| same_holding(held, copy)) || ended(held.program)
        });
        let programs = before.programs.iter().all(|held| {
            after.programs.iter().any(|copy| same_program(held, copy)) || ended(held.process)
        });
        if terminals && programs {
            return Ok((before.holdings.len(), before.programs.len()));
        }
        if Instant::now() >= deadline {
            return Err(io::Error::new(
                io::ErrorKind::TimedOut,
                "the new Keeper did not hold every holding in time",
            )
            .into());
        }
        thread::sleep(COMPARE_GAP);
    }
}

fn same_holding(held: &Holding, copy: &Holding) -> bool {
    copy.state == HoldingState::Held
        && copy.holding == held.holding
        && copy.owner == held.owner
        && copy.terminal == held.terminal
        && copy.program == held.program
        && copy.console == held.console
}

fn same_program(held: &ProgramHolding, copy: &ProgramHolding) -> bool {
    copy.state == HoldingState::Held
        && copy.holding == held.holding
        && copy.owner == held.owner
        && copy.process == held.process
        && copy.program_id == held.program_id
}
