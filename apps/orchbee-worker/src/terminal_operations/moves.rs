//! The Worker's moves of terminals from older Terminal Hosts into its own
//! (`proposals/platform/host-handover.md`, H3 design). While a replacement serves, the Server sends
//! a move turn every 2 seconds; the Worker picks the terminal, runs the move inside the turn in
//! its serialized request loop, so every request the Server writes meanwhile waits for it, rebinds
//! the kernel and the attachments, and answers what moved. A failed move that was undone whole
//! leaves only its terminal where it runs for the rest of the Worker's life, and the others keep
//! moving; one that was not undone, or the [`SAME_FAILURES`]th clean failure in a row for the same
//! step and reason, stops moves for the rest of the Worker's life, and every later turn answers the
//! step and reason it failed for; an older Host left without a terminal drains as P1c's do.

mod attachments;
mod steps;
mod translate;

use std::{
    collections::{BTreeMap, BTreeSet},
    error::Error,
    num::NonZeroU32,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    HostEpoch, HostTerminalId, HostTerminalIdentity, TerminalMoveToken, TerminalMoveTurnOutcome,
};
use orchbee_local_ipc::LocalStream as UnixStream;
use orchbee_terminal_protocol::HandoverProcess;

use super::host_set::HostSet;
use crate::terminal_authorization::AuthorizedHostOperationKernel;
use steps::{Ended, Move, Refused};
pub(super) use translate::{lifecycle_answer, viewer_answer};

/// A terminal is due this long after the Worker last relayed input, a paste, a resize, or a send
/// to it.
const QUIET: Duration = Duration::from_secs(2);
/// A terminal that keeps getting input is due this long after a turn first found it waiting.
const PATIENCE: Duration = Duration::from_secs(600);
/// The turns an old copy whose end keeps being refused is tried for before it is left.
const OLD_COPY_TURNS: u32 = 30;
/// The clean failures in a row, at the same step for the same reason, that stop moves: that many
/// different terminals failing alike points at a cause every terminal meets, such as the new
/// Host's restore, so further moves would only pause more terminals for nothing. Each failure
/// pauses one terminal for at most its move's budget and leaves it running where it ran.
const SAME_FAILURES: u32 = 3;

/// A Host terminal as a map key: its Host's epoch and its id there.
type IdentityKey = [u8; 32];

fn key_of(epoch: HostEpoch, terminal: HostTerminalId) -> IdentityKey {
    let mut key = [0; 32];
    key[..16].copy_from_slice(&epoch.as_bytes());
    key[16..].copy_from_slice(&terminal.as_bytes());
    key
}

fn key(identity: HostTerminalIdentity) -> IdentityKey {
    key_of(identity.host_epoch(), identity.terminal_id())
}

/// The old copy of the last move, which ends once the Server recorded the rebinding: at the next
/// turn.
struct OldCopy {
    identity: HostTerminalIdentity,
    settled: bool,
    turns: u32,
}

/// What the Worker keeps of its moves for its whole life.
#[derive(Default)]
pub(super) struct Moves {
    /// The step a move failed at and its reason, after which no other runs.
    stopped: Option<(&'static str, &'static str)>,
    /// The turns ended: the Server sends no other to this Worker.
    finished: bool,
    /// Host terminals an old Host refused as ineligible, or whose move failed and was undone whole,
    /// which stay where they run.
    skipped: BTreeSet<IdentityKey>,
    /// The step and reason of the last clean failures in a row, and how many there were.
    failures: Option<(&'static str, &'static str, u32)>,
    /// When the Worker last relayed input, a paste, a resize, or a send to a Host terminal.
    relayed: BTreeMap<[u8; 16], Instant>,
    /// When a turn first found a Host terminal waiting.
    waiting: BTreeMap<[u8; 16], Instant>,
    old_copy: Option<OldCopy>,
    /// Each Host terminal that moved and the identity it runs as now, which a request the Server
    /// wrote before it rebound still names.
    aliases: BTreeMap<IdentityKey, HostTerminalIdentity>,
}

impl Moves {
    /// Notes that the Worker relayed input, a paste, a resize, or a send to `terminal`.
    fn note_relayed(&mut self, terminal: HostTerminalId) {
        if !self.finished {
            self.relayed.insert(terminal.as_bytes(), Instant::now());
        }
    }

    /// The identity a Host terminal runs as now, after any move.
    fn translate(&self, identity: HostTerminalIdentity) -> HostTerminalIdentity {
        self.alias(identity.host_epoch(), identity.terminal_id())
            .filter(|to| to.creation_id() == identity.creation_id())
            .unwrap_or(identity)
    }

    /// The identity the Host terminal `terminal` of the Host of `epoch` moved to, if it moved.
    fn alias(&self, epoch: HostEpoch, terminal: HostTerminalId) -> Option<HostTerminalIdentity> {
        self.aliases.get(&key_of(epoch, terminal)).copied()
    }

    /// One move turn of the request read at `readable`. Only a lost Host exchange is an error,
    /// which ends the Worker as any lost exchange does.
    pub(super) fn turn(
        &mut self,
        hosts: &mut HostSet<'_>,
        kernel: &mut AuthorizedHostOperationKernel,
        server: &UnixStream,
        readable: Instant,
    ) -> Result<TerminalMoveTurnOutcome, Box<dyn Error>> {
        self.end_old_copy(hosts, server)?;
        let outcome = self.next(hosts, kernel, server, readable)?;
        // The Server sends no turn after `Done` or `Stopped`, so an old copy still to end keeps them
        // coming.
        Ok(match outcome {
            TerminalMoveTurnOutcome::Done | TerminalMoveTurnOutcome::Stopped { .. }
                if self.old_copy.is_some() =>
            {
                waiting("old-copy")
            }
            TerminalMoveTurnOutcome::Done | TerminalMoveTurnOutcome::Stopped { .. } => {
                self.finished = true;
                self.relayed.clear();
                self.waiting.clear();
                outcome
            }
            outcome => outcome,
        })
    }

    /// Ends the last move's old copy, which this turn says the Server recorded as rebound.
    fn end_old_copy(
        &mut self,
        hosts: &HostSet<'_>,
        server: &UnixStream,
    ) -> Result<(), Box<dyn Error>> {
        let Some(copy) = self.old_copy.as_mut() else {
            return Ok(());
        };
        let epoch = copy.identity.host_epoch().as_bytes();
        let Some(index) = hosts
            .older()
            .into_iter()
            .find(|index| *hosts.connection(*index).host_epoch().as_bytes() == epoch)
        else {
            // Its Host ended, and the copy with it.
            self.old_copy = None;
            return Ok(());
        };
        if attachments::end_old_copy(hosts.connection(index), server, copy.identity, copy.settled)?
        {
            self.old_copy = None;
        } else {
            copy.turns += 1;
            if copy.turns >= OLD_COPY_TURNS {
                self.old_copy = None;
            }
        }
        Ok(())
    }

    fn next(
        &mut self,
        hosts: &mut HostSet<'_>,
        kernel: &mut AuthorizedHostOperationKernel,
        server: &UnixStream,
        readable: Instant,
    ) -> Result<TerminalMoveTurnOutcome, Box<dyn Error>> {
        if let Some((step, reason)) = self.stopped {
            return Ok(stopped(step, reason));
        }
        if !orchbee_local_runtime::moves_live() {
            return Ok(TerminalMoveTurnOutcome::Done);
        }
        let mut candidates = Vec::new();
        for index in hosts.older() {
            let host = hosts.connection(index);
            if !host.handover() {
                continue;
            }
            let epoch = HostEpoch::from_bytes(*host.host_epoch().as_bytes())?;
            candidates.extend(
                kernel
                    .movable_on(epoch)
                    .into_iter()
                    .filter(|(_, identity)| !self.skipped.contains(&key(*identity)))
                    .map(|(terminal, identity)| (index, terminal, identity)),
            );
        }
        if candidates.is_empty() {
            return Ok(TerminalMoveTurnOutcome::Done);
        }
        let now = Instant::now();
        let listed = |terminal: &[u8; 16]| {
            candidates
                .iter()
                .any(|(_, _, identity)| identity.terminal_id().as_bytes() == *terminal)
        };
        self.relayed.retain(|terminal, _| listed(terminal));
        self.waiting.retain(|terminal, _| listed(terminal));
        let due = candidates
            .iter()
            .copied()
            .find(|(_, _, identity)| self.due(identity.terminal_id(), now));
        for (_, _, identity) in &candidates {
            self.waiting
                .entry(identity.terminal_id().as_bytes())
                .or_insert(now);
        }
        let Some((old, terminal, from)) = due else {
            return Ok(waiting("input"));
        };
        // Both Hosts hold their terminals in the Session's Keeper, which no replacement or update
        // is due or under way for.
        if let Some(change) = hosts.keeper_change() {
            return Ok(waiting(change));
        }
        if let Some(reason) = keeper_wait(hosts, old) {
            return Ok(waiting(reason));
        }
        let new = match hosts.own() {
            Some(index) => index,
            None => match hosts.own_or_start(readable) {
                // The Keeper's care has a new Host attach the Keeper between requests.
                Ok(_) => return Ok(waiting("host-start")),
                Err(_) => return Ok(self.stop("host-start", Refused::Failed("other"))),
            },
        };
        if !hosts.connection(new).handover() {
            return Ok(self.stop("import", Refused::Failed("other")));
        }
        if let Some(reason) = keeper_wait(hosts, new) {
            return Ok(waiting(reason));
        }
        let Some(target) = hosts.host_process(new).and_then(|(pid, created)| {
            Some(HandoverProcess {
                pid: NonZeroU32::new(pid)?,
                creation_time: created,
            })
        }) else {
            return Ok(waiting("host-start"));
        };
        let began = Instant::now();
        let ended = Move {
            server,
            old: hosts.connection(old),
            new: hosts.connection(new),
            target,
            from,
        }
        .run()?;
        let moved = match ended {
            Ended::Moved(moved) => moved,
            Ended::Refused {
                step,
                refused,
                undone,
            } => return Ok(self.refused(from, step, refused, undone)),
        };
        let milliseconds = u64::try_from(began.elapsed().as_millis()).unwrap_or(u64::MAX);
        kernel.rebind(terminal, from, moved.to);
        self.failures = None;
        self.aliases.insert(key(from), moved.to);
        self.relayed.remove(&from.terminal_id().as_bytes());
        self.waiting.remove(&from.terminal_id().as_bytes());
        self.old_copy = Some(OldCopy {
            identity: from,
            settled: moved.settled,
            turns: 0,
        });
        crate::diagnostic_events::terminal_moved(
            hosts.slot_index(old),
            hosts.slot_index(new),
            moved.record_bytes,
            moved.settled,
            milliseconds,
        );
        attachments::transfer(
            hosts.connection(old),
            hosts.connection(new),
            server,
            from.terminal_id(),
            moved.to.terminal_id(),
        )?;
        Ok(TerminalMoveTurnOutcome::Moved {
            terminal_id: terminal,
            from,
            to: moved.to,
        })
    }

    fn due(&self, terminal: HostTerminalId, now: Instant) -> bool {
        let terminal = terminal.as_bytes();
        self.relayed
            .get(&terminal)
            .is_none_or(|last| now.duration_since(*last) >= QUIET)
            || self
                .waiting
                .get(&terminal)
                .is_some_and(|first| now.duration_since(*first) >= PATIENCE)
    }

    /// The answer of a turn whose move of the Host terminal `from` `step` refused: one that may
    /// pass later waits; an ineligible terminal, or one whose failed move was undone whole, stays
    /// where it runs while the others keep moving, unless it is the [`SAME_FAILURES`]th clean
    /// failure in a row at the same step for the same reason; a failure not undone stops moves.
    fn refused(
        &mut self,
        from: HostTerminalIdentity,
        step: &'static str,
        refused: Refused,
        undone: bool,
    ) -> TerminalMoveTurnOutcome {
        let reason = refused.reason();
        match refused {
            Refused::Passing(_) => return waiting("passing"),
            Refused::Ineligible(_) => {}
            Refused::Failed(_) if !undone => return self.stop(step, refused),
            Refused::Failed(_) => {
                let count = match self.failures {
                    Some((last_step, last_reason, count))
                        if last_step == step && last_reason == reason =>
                    {
                        count + 1
                    }
                    _ => 1,
                };
                if count >= SAME_FAILURES {
                    return self.stop(step, refused);
                }
                self.failures = Some((step, reason, count));
            }
        }
        self.skipped.insert(key(from));
        crate::diagnostic_events::terminal_move_failed(step, refused.class(), reason, false);
        waiting("skipped")
    }

    /// Stops moves for the rest of the Worker's life after `step` failed.
    fn stop(&mut self, step: &'static str, refused: Refused) -> TerminalMoveTurnOutcome {
        self.stopped = Some((step, refused.reason()));
        crate::diagnostic_events::terminal_move_failed(
            step,
            refused.class(),
            refused.reason(),
            true,
        );
        stopped(step, refused.reason())
    }
}

/// What moves wait for at the Host at `index`: it does not hold its terminals in the Session's
/// Keeper, or it reports that Keeper lost or unresponsive.
fn keeper_wait(hosts: &HostSet<'_>, index: usize) -> Option<&'static str> {
    if !hosts.keeper_attached(index) {
        Some("keeper-unattached")
    } else if hosts.connection(index).keeper_troubled() {
        Some("keeper-troubled")
    } else {
        None
    }
}

/// The answer of a turn that waits for `reason`; a token outside the wire's grammar reads `other`.
fn waiting(reason: &'static str) -> TerminalMoveTurnOutcome {
    match TerminalMoveToken::new(reason).or_else(|_| TerminalMoveToken::new("other")) {
        Ok(reason) => TerminalMoveTurnOutcome::Waiting { reason },
        // `other` is within the grammar.
        Err(_) => TerminalMoveTurnOutcome::Done,
    }
}

/// The answer of a turn after a move failed at `step` for `reason`; a token outside the wire's
/// grammar reads `other`.
fn stopped(step: &'static str, reason: &'static str) -> TerminalMoveTurnOutcome {
    let token = |value| TerminalMoveToken::new(value).or_else(|_| TerminalMoveToken::new("other"));
    match (token(step), token(reason)) {
        (Ok(step), Ok(reason)) => TerminalMoveTurnOutcome::Stopped { step, reason },
        _ => TerminalMoveTurnOutcome::Done,
    }
}

#[cfg(test)]
mod tests;
