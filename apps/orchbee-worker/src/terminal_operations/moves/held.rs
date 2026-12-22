//! Which moves were refused, and when each is tried again. A refusal holds back its own terminal
//! and no other, and never for good: the wait before the next try doubles with every refusal in a
//! row up to a bound, so a cause that ends by itself is found soon, while a try, which may pause
//! the terminal and makes every other request wait for the Worker, stays rare. It decides nothing
//! about a terminal that no move was refused for.

use std::{
    collections::{BTreeMap, BTreeSet},
    time::{Duration, Instant},
};

use super::IdentityKey;
use crate::{
    session_keeper::Refused,
    terminal_operations::backoff::{Waits, wait_after},
};

/// The first wait after a refusal that may pass by itself, and the longest: such a try costs at
/// most the second its Host waits for the terminal's reader.
const PASSING: Waits = (Duration::from_secs(2), Duration::from_secs(5 * 60));
/// The same after any other refusal, whose try may have paused the terminal for its whole budget.
const FAILED: Waits = (Duration::from_secs(10), Duration::from_secs(60 * 60));

/// The refusals in a row of one move, or of every move.
#[derive(Clone, Copy, Debug)]
pub(super) struct Hold {
    pub(super) step: &'static str,
    pub(super) refused: Refused,
    /// How many refusals there were in a row.
    pub(super) refusals: u32,
    /// When the first of them came.
    pub(super) since: Instant,
    /// When the next try is due.
    pub(super) next: Instant,
}

impl Hold {
    /// The hold after `step` refused at `now` what `before` held back so far.
    pub(super) fn after(
        before: Option<Self>,
        step: &'static str,
        refused: Refused,
        now: Instant,
    ) -> Self {
        let refusals = before.map_or(0, |hold| hold.refusals) + 1;
        let waits = match refused {
            Refused::Passing(_) => PASSING,
            Refused::Ineligible(_) | Refused::Failed(_) => FAILED,
        };
        Self {
            step,
            refused,
            refusals,
            since: before.map_or(now, |hold| hold.since),
            next: now + wait_after(refusals, waits),
        }
    }

    /// Whether both came from the same step for the same reason.
    pub(super) fn repeats(&self, other: &Self) -> bool {
        self.step == other.step && self.refused.reason() == other.refused.reason()
    }
}

/// The terminals whose last move was refused.
#[derive(Default)]
pub(super) struct Held(BTreeMap<IdentityKey, Hold>);

impl Held {
    pub(super) fn get(&self, terminal: &IdentityKey) -> Option<&Hold> {
        self.0.get(terminal)
    }

    /// Notes that `step` refused to move `terminal` at `now`. Returns whether that is another
    /// refusal than its last one, which the caller then records.
    pub(super) fn note(
        &mut self,
        terminal: IdentityKey,
        step: &'static str,
        refused: Refused,
        now: Instant,
    ) -> bool {
        let before = self.0.get(&terminal).copied();
        let hold = Hold::after(before, step, refused, now);
        self.0.insert(terminal, hold);
        !before.is_some_and(|before| before.repeats(&hold))
    }

    /// Notes that `terminal`, which no move was refused for, waits behind what another move left in
    /// its Host. It is due as soon as that is settled.
    pub(super) fn note_behind(&mut self, terminal: IdentityKey, now: Instant) {
        self.0.entry(terminal).or_insert(Hold {
            step: "export",
            refused: Refused::Passing("old-copy"),
            refusals: 0,
            since: now,
            next: now,
        });
    }

    pub(super) fn settle(&mut self, terminal: &IdentityKey) {
        self.0.remove(terminal);
    }

    /// Forgets every terminal `keep` does not name.
    pub(super) fn retain(&mut self, keep: impl Fn(&IdentityKey) -> bool) {
        self.0.retain(|terminal, _| keep(terminal));
    }
}

/// How many terminals in a row must fail alike before every move waits: that many point at a cause
/// each terminal meets, such as the new Host's restore, so trying the rest at once would only pause
/// more terminals for nothing.
const COMMON: usize = 3;

/// The terminals whose moves failed one after another at the same step for the same reason, while no
/// move passed.
pub(super) struct Common {
    terminals: BTreeSet<IdentityKey>,
    hold: Hold,
}

impl Common {
    /// Notes in `common` that `step` failed for `terminal` at `now`. A terminal that fails again
    /// adds nothing until [`COMMON`] did, so one alone never holds back the others.
    pub(super) fn note(
        common: &mut Option<Self>,
        terminal: IdentityKey,
        step: &'static str,
        refused: Refused,
        now: Instant,
    ) {
        let hold = Hold::after(None, step, refused, now);
        match common {
            Some(same) if same.hold.repeats(&hold) => {
                if same.terminals.insert(terminal) || same.terminals.len() >= COMMON {
                    same.hold = Hold::after(Some(same.hold), step, refused, now);
                }
            }
            _ => {
                *common = Some(Self {
                    terminals: BTreeSet::from([terminal]),
                    hold,
                });
            }
        }
    }

    /// What every move waits for at `now`, if they do.
    pub(super) fn held(&self, now: Instant) -> Option<&Hold> {
        (self.terminals.len() >= COMMON && now < self.hold.next).then_some(&self.hold)
    }
}
