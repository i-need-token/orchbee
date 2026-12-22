//! The last resort for a Host whose terminals do not move. The Worker ends the Host once the Keeper
//! holds every program it runs, so the programs run on, and the Worker's replacement recovers them
//! into a Host of its own version, as after a crash. What a terminal showed is lost until its
//! program draws again, so a Host is taken over only when waiting is worse:
//!
//! - a move that could not be undone left one of its terminals stopped, or a copy keeps it from
//!   moving any other;
//! - it runs another version, and its own refusals kept every terminal left on it for
//!   [`PATIENCE`]; or
//! - every Host slot is taken by such Hosts, so no Host of this version could start.
//!
//! A program whose unread input the Host still holds keeps it, since that input would be lost.

use std::{
    collections::BTreeMap,
    time::{Duration, Instant},
};

use super::{Candidate, Moves, PATIENCE, QUIET, held::Hold, key};
use crate::{
    session_keeper::Refused, terminal_authorization::AuthorizedHostOperationKernel,
    terminal_operations::host_set::HostSet,
};

/// How long a terminal stays stopped by a move that could not be undone before its Host is taken
/// over: a few turns, since it takes no input meanwhile.
const STOPPED: Duration = Duration::from_secs(10);

/// Takes over one Host that is due, if the Keeper holds everything it runs. Returns whether it
/// ended, after which this Worker's connection to it is gone.
pub(super) fn run(
    moves: &Moves,
    hosts: &mut HostSet<'_>,
    kernel: &AuthorizedHostOperationKernel,
    candidates: &[Candidate],
    now: Instant,
) -> bool {
    if hosts.keeper_change().is_some() {
        return false;
    }
    let typing = moves
        .last_relayed
        .is_some_and(|last| now.duration_since(last) < QUIET);
    let crowded = hosts.own().is_none() && !hosts.has_free_slot();
    let mut left: BTreeMap<usize, Vec<Option<&Hold>>> = BTreeMap::new();
    for candidate in candidates {
        left.entry(candidate.host)
            .or_default()
            .push(moves.held.get(&key(candidate.from)));
    }
    let due = left
        .into_iter()
        .filter_map(|(host, held)| {
            let reason = if hosts.connection(host).stopped_for(STOPPED) {
                "stopped"
            } else if hosts.connection(host).abandons_export() {
                "old-copy"
            } else if typing || hosts.runs_current(host) {
                return None;
            } else if crowded {
                "no-slot"
            } else if held.iter().all(|hold| exhausted(*hold, now)) {
                held.iter().flatten().next()?.refused.reason()
            } else {
                return None;
            };
            Some((held.len(), host, reason))
        })
        .min();
    due.is_some_and(|(_, host, reason)| hosts.take_over(host, kernel, reason))
}

/// Whether the terminal's own Host has refused to export it for [`PATIENCE`] for a reason that
/// ending the Host overcomes. A failure in the new Host is none: a recovery would meet it again.
fn exhausted(hold: Option<&Hold>, now: Instant) -> bool {
    hold.is_some_and(|hold| {
        hold.step == "quiesce"
            && hold.refused != Refused::Passing("input-pending")
            && now.duration_since(hold.since) >= PATIENCE
    })
}
