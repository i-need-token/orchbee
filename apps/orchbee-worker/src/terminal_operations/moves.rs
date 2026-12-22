//! The Worker's moves of terminals from older Terminal Hosts into its own
//! (`proposals/platform/host-handover.md`, H3 design). While a replacement serves, the Server sends
//! a move turn every 2 seconds; the Worker picks the terminal, runs the move inside the turn in
//! its serialized request loop, so every request the Server writes meanwhile waits for it, rebinds
//! the kernel and the attachments, and answers what moved. A failed move leaves only its terminal
//! where it runs for the rest of the Worker's life, and the others keep moving; the
//! [`SAME_FAILURES`]th failure in a row for the same step and reason stops moves for the rest of
//! the Worker's life, and every later turn answers the step and reason it failed for; an older Host
//! left without a terminal drains as P1c's do.
//!
//! What a move leaves in its old Host, the copy of a terminal that moved or a terminal whose move
//! could not be undone, stays noted on that Host's connection, where an adoption notes what the
//! Worker before it left. Every turn first tries to settle each. A Host exports one terminal at a
//! time, so while it keeps such a copy its other terminals wait, and once no turn can settle the
//! copy they stay, like the terminals no move can take.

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
    HostEpoch, HostTerminalId, HostTerminalIdentity, TerminalId, TerminalMoveToken,
    TerminalMoveTurnOutcome,
};
use orchbee_local_ipc::LocalStream as UnixStream;
use orchbee_terminal_protocol::HandoverProcess;

use super::{
    host_set::HostSet,
    old_copies::{self, OldCopy, Side, Undone, contradiction},
};
use crate::{
    host_connection::{HostBrokerConnection, Import, LeftCopy, Standing},
    session_keeper::Refused,
    terminal_authorization::AuthorizedHostOperationKernel,
};
use steps::{Ended, KEEPER_BUDGET, Move, moved_to};
pub(super) use translate::{lifecycle_answer, viewer_answer};

/// A terminal is due this long after the Worker last relayed input, a paste, a resize, or a send
/// to it.
const QUIET: Duration = Duration::from_secs(2);
/// A terminal that keeps getting input is due this long after a turn first found it waiting.
const PATIENCE: Duration = Duration::from_secs(600);
/// The failures in a row, at the same step for the same reason, that stop moves: that many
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

/// A move that committed: the two Hosts, as the set numbers them, the product terminal, and the
/// Host terminal it was and is now.
#[derive(Clone, Copy)]
struct Commit {
    old: usize,
    new: usize,
    terminal: TerminalId,
    from: HostTerminalIdentity,
    to: HostTerminalIdentity,
    settled: bool,
}

/// What the Worker keeps of its moves for its whole life.
#[derive(Default)]
pub(super) struct Moves {
    /// The step a move failed at and its reason, after which no other runs.
    stopped: Option<(&'static str, &'static str)>,
    /// The turns ended: the Server sends no other to this Worker.
    finished: bool,
    /// Host terminals an old Host refused as ineligible, or whose move failed, which stay where they
    /// run.
    skipped: BTreeSet<IdentityKey>,
    /// The step and reason of the last failures in a row, and how many there were.
    failures: Option<(&'static str, &'static str, u32)>,
    /// When the Worker last relayed input, a paste, a resize, or a send to a Host terminal.
    relayed: BTreeMap<[u8; 16], Instant>,
    /// When a turn first found a Host terminal waiting.
    waiting: BTreeMap<[u8; 16], Instant>,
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
        let outcome = match self.settle_left(hosts, kernel, server)? {
            Some(moved) => moved,
            None => self.next(hosts, kernel, server, readable)?,
        };
        // The Server sends no turn after `Done` or `Stopped`, so what earlier moves left keeps them
        // coming while a turn may still settle it.
        Ok(match outcome {
            TerminalMoveTurnOutcome::Done | TerminalMoveTurnOutcome::Stopped { .. }
                if hosts
                    .serving()
                    .into_iter()
                    .any(HostBrokerConnection::may_settle_copies) =>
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

    /// Tries to settle what earlier moves left in each Host, first of all the old copy of the last
    /// one, whose rebinding this turn says the Server recorded. Returns the answer of a move that
    /// proves committed only now.
    fn settle_left(
        &mut self,
        hosts: &HostSet<'_>,
        kernel: &mut AuthorizedHostOperationKernel,
        server: &UnixStream,
    ) -> Result<Option<TerminalMoveTurnOutcome>, Box<dyn Error>> {
        // A change of the Session's Keeper may settle a copy, so no turn counts against one then.
        let counts = hosts.keeper_change().is_none();
        for index in hosts.serving_indexes() {
            let host = hosts.connection(index);
            for copy in host.left_copies() {
                if let Standing::Stopped { imported } = copy.standing {
                    if let Some(late) =
                        settle_stopped(hosts, kernel, server, (index, copy, imported), counts)?
                    {
                        let (from, to) = (hosts.slot_index(late.old), hosts.slot_index(late.new));
                        crate::diagnostic_events::terminal_moved(from, to, 0, false, 0);
                        return self.commit(hosts, kernel, server, late).map(Some);
                    }
                } else if let Some(ended) = attachments::end_old_copy(host, server, copy)? {
                    note_old_copy(host, copy, ended, counts)?;
                } else {
                    let _ = host.note_unsettled(copy.identity, copy.standing, None, counts);
                }
            }
        }
        Ok(None)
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
        // A Host that keeps the copy of an earlier move exports no other terminal.
        let exports = |index: usize| !hosts.connection(index).holds_export();
        if !candidates.iter().any(|(index, _, _)| exports(*index)) {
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
            .find(|(index, _, identity)| exports(*index) && self.due(identity.terminal_id(), now));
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
            Ended::Refused { step, refused } => return Ok(self.refused(from, step, refused)),
            Ended::Unsettled {
                step,
                refused,
                imported,
            } => {
                let host = HostEpoch::from_bytes(*hosts.connection(new).host_epoch().as_bytes())?;
                let imported = imported.map(|target| Import { host, target });
                hosts
                    .connection(old)
                    .leave_copy(LeftCopy::new(from, Standing::Stopped { imported }));
                return Ok(self.refused(from, step, refused));
            }
        };
        let milliseconds = u64::try_from(began.elapsed().as_millis()).unwrap_or(u64::MAX);
        crate::diagnostic_events::terminal_moved(
            hosts.slot_index(old),
            hosts.slot_index(new),
            moved.record_bytes,
            moved.settled,
            milliseconds,
        );
        let commit = Commit {
            old,
            new,
            terminal,
            from,
            to: moved.to,
            settled: moved.settled,
        };
        self.commit(hosts, kernel, server, commit)
    }

    /// Rebinds the terminal of a move that committed, moves its attachments, and answers the move.
    /// Its old Host learns of the claim before anything else, and keeps its copy until the next
    /// turn, which the Server sends once it recorded the rebinding, so its record always names a
    /// copy that a Host still holds.
    fn commit(
        &mut self,
        hosts: &HostSet<'_>,
        kernel: &mut AuthorizedHostOperationKernel,
        server: &UnixStream,
        moved: Commit,
    ) -> Result<TerminalMoveTurnOutcome, Box<dyn Error>> {
        let Commit {
            terminal,
            from,
            to,
            settled,
            ..
        } = moved;
        let old = hosts.connection(moved.old);
        let copy = LeftCopy::new(from, Standing::Moved { settled });
        old.leave_copy(copy);
        if !settled {
            note_old_copy(
                old,
                copy,
                attachments::show_claim(old, server, from)?,
                false,
            )?;
        }
        kernel.rebind(terminal, from, to);
        self.failures = None;
        self.aliases.insert(key(from), to);
        self.relayed.remove(&from.terminal_id().as_bytes());
        self.waiting.remove(&from.terminal_id().as_bytes());
        attachments::transfer(
            old,
            hosts.connection(moved.new),
            server,
            from.terminal_id(),
            to.terminal_id(),
        )?;
        Ok(TerminalMoveTurnOutcome::Moved {
            terminal_id: terminal,
            from,
            to,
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
    /// pass later waits; an ineligible terminal, or one whose move failed, stays where it runs
    /// while the others keep moving, unless it is the [`SAME_FAILURES`]th failure in a row at the
    /// same step for the same reason.
    fn refused(
        &mut self,
        from: HostTerminalIdentity,
        step: &'static str,
        refused: Refused,
    ) -> TerminalMoveTurnOutcome {
        let reason = refused.reason();
        match refused {
            Refused::Passing(_) => return waiting("passing"),
            Refused::Ineligible(_) => {}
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

/// Undoes again a move that neither committed nor was undone, whose copy the Host numbered `index`
/// keeps stopped while the new Host, unless it ended, may hold `imported` of it. Returns the commit
/// when the new Host proves to have claimed the terminal after all.
fn settle_stopped(
    hosts: &HostSet<'_>,
    kernel: &AuthorizedHostOperationKernel,
    server: &UnixStream,
    (index, copy, imported): (usize, LeftCopy, Option<Import>),
    counts: bool,
) -> Result<Option<Commit>, Box<dyn Error>> {
    let old = hosts.connection(index);
    let from = copy.identity;
    let new = imported.and_then(|import| hosts.serving_epoch(import.host));
    let undone = old_copies::undo(
        orchbee_terminal_protocol::TerminalId::from_bytes(from.terminal_id().as_bytes())?,
        imported
            .filter(|_| new.is_some())
            .map(|import| import.target),
        &mut |side, control| {
            let host = match (side, new) {
                (Side::New, Some(new)) => hosts.connection(new),
                _ => old,
            };
            old_copies::ask(host, server, KEEPER_BUDGET, control)
        },
    )?;
    match undone {
        Undone::Whole => old.settle_copy(from),
        Undone::Claimed(to) => match (kernel.bound_to(from), to, new) {
            (Some(terminal), Some(to), Some(new)) => {
                return Ok(Some(Commit {
                    old: index,
                    new,
                    terminal,
                    from,
                    to: moved_to(from, hosts.connection(new), to)?,
                    settled: false,
                }));
            }
            // The Host that runs it is not one this Worker holds, so its binding names a terminal
            // that is gone, which the next adoption reports.
            (Some(_), _, _) => return Err(contradiction()),
            (None, _, _) => old.leave_copy(LeftCopy::new(from, Standing::Moved { settled: false })),
        },
        Undone::Refused {
            step: "resume",
            refused: Refused::Failed("missing-resource"),
        } => old.settle_copy(from),
        Undone::Refused { step, refused } => {
            note_refused(old, copy, copy.standing, (step, refused), counts);
        }
    }
    Ok(None)
}

/// Acts on what `host` made of ending `copy`, the old copy of a terminal another Host runs. A turn
/// that left it counts against it when `counts` says so.
fn note_old_copy(
    host: &HostBrokerConnection,
    copy: LeftCopy,
    ended: OldCopy,
    counts: bool,
) -> Result<(), Box<dyn Error>> {
    match ended {
        OldCopy::Gone => {
            host.settle_copy(copy.identity);
            host.forget_moved(copy.identity);
            host.note_quarantined_disposed(copy.identity.terminal_id());
        }
        OldCopy::Moved => {}
        OldCopy::Reads => return Err(contradiction()),
        OldCopy::Left {
            step,
            refused,
            stranded,
        } => {
            let standing = if stranded {
                Standing::Stranded
            } else {
                copy.standing
            };
            note_refused(host, copy, standing, (step, refused), counts);
        }
    }
    Ok(())
}

/// Notes a turn that left `copy` in `host` as `standing`, and records its refusal once for each
/// step and reason in a row.
fn note_refused(
    host: &HostBrokerConnection,
    copy: LeftCopy,
    standing: Standing,
    (step, refused): (&'static str, Refused),
    counts: bool,
) {
    let refusal = Some((step, refused.reason()));
    if host.note_unsettled(copy.identity, standing, refusal, counts) {
        crate::diagnostic_events::terminal_move_failed(
            step,
            refused.class(),
            refused.reason(),
            false,
        );
    }
}

/// What moves wait for at the Host at `index`: it does not hold its terminals in the Session's
/// Keeper, or it reports that Keeper lost or unresponsive.
fn keeper_wait(hosts: &HostSet<'_>, index: usize) -> Option<&'static str> {
    if !hosts.keeper_attached(index) {
        Some("keeper-unattached")
    } else if hosts.keeper_troubled(index) {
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
