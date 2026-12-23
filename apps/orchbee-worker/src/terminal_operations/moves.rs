//! The Worker's moves of terminals from older Terminal Hosts into its own
//! (`proposals/platform/host-handover.md`, H3 design). While a replacement serves, the Server sends
//! a move turn every 2 seconds; the Worker picks the terminal, runs the move inside the turn in
//! its serialized request loop, so every request the Server writes meanwhile waits for it, rebinds
//! the kernel and the attachments, and answers what moved. An older Host left without a terminal
//! drains as P1c's do.
//!
//! No refusal is final. A refused move leaves only its terminal where it runs, to be tried again
//! after a growing wait (`held`), while the others keep moving; a program that stopped inside an
//! escape sequence, which an older Host cannot move, has that sequence cancelled (`cancel`); and
//! once nothing on an older Host moves for minutes, or a copy keeps it from moving anything,
//! the Host is ended and its programs are recovered from the Keeper (`take_over`), each with what
//! its journal there tells. Only a terminal the Keeper does not hold, or whose program leaves its
//! input unread, stays there meanwhile, and a turn then answers `Stopped`, so a person learns of it.
//!
//! What a move leaves in its old Host, the copy of a terminal that moved or a terminal whose move
//! could not be undone, stays noted on that Host's connection, where an adoption notes what the
//! Worker before it left. Every turn first tries to settle each. A Host exports one terminal at a
//! time, so while it keeps such a copy its other terminals wait.

mod attachments;
mod cancel;
mod held;
mod steps;
mod take_over;
mod translate;

use std::{
    collections::BTreeMap,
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
use held::{Common, Held, Hold};
use steps::{Ended, KEEPER_BUDGET, Move, moved_to};
pub(super) use translate::{lifecycle_answer, viewer_answer};

/// A terminal is due this long after the Worker last relayed input, a paste, a resize, or a send
/// to it.
const QUIET: Duration = Duration::from_secs(2);
/// A terminal that keeps getting input is due this long after a turn first found it waiting, and
/// one that keeps being refused counts as unable to move this long after its first refusal.
const PATIENCE: Duration = Duration::from_secs(600);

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

/// A terminal an older Host runs that may move: that Host's index in the set, the product terminal,
/// and the Host terminal it is.
#[derive(Clone, Copy)]
struct Candidate {
    host: usize,
    terminal: TerminalId,
    from: HostTerminalIdentity,
}

/// What the Worker keeps of its moves for its whole life.
#[derive(Default)]
pub(super) struct Moves {
    /// The turns ended: the Server sends no other to this Worker.
    finished: bool,
    /// The terminals whose last move was refused, and when each is tried again.
    held: Held,
    /// The same failure on one terminal after another, which holds back every move.
    common: Option<Common>,
    /// What no terminal causes that keeps every move waiting, and since when.
    blocked: Option<(&'static str, Instant)>,
    /// When the Worker last relayed input, a paste, a resize, or a send to a Host terminal.
    relayed: BTreeMap<[u8; 16], Instant>,
    /// When it last relayed one to any terminal.
    last_relayed: Option<Instant>,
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
            let now = Instant::now();
            self.relayed.insert(terminal.as_bytes(), now);
            self.last_relayed = Some(now);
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
        // The Server sends no turn after `Done`, so what earlier moves left keeps them coming while a
        // turn may still settle it.
        Ok(match outcome {
            TerminalMoveTurnOutcome::Done
                if hosts
                    .serving()
                    .into_iter()
                    .any(HostBrokerConnection::may_settle_copies) =>
            {
                waiting("old-copy")
            }
            TerminalMoveTurnOutcome::Done => {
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
        hosts: &mut HostSet<'_>,
        kernel: &mut AuthorizedHostOperationKernel,
        server: &UnixStream,
    ) -> Result<Option<TerminalMoveTurnOutcome>, Box<dyn Error>> {
        // A change of the Session's Keeper may settle a copy, so no turn counts against one then.
        let counts = hosts.keeper_change().is_none();
        for index in hosts.serving_indexes() {
            for copy in hosts.connection(index).left_copies() {
                if let Standing::Stopped { imported } = copy.standing {
                    if let Some(late) =
                        settle_stopped(hosts, kernel, server, (index, copy, imported), counts)?
                    {
                        let (from, to) = (hosts.slot_index(late.old), hosts.slot_index(late.new));
                        crate::diagnostic_events::terminal_moved(from, to, 0, false, 0);
                        return self.commit(hosts, kernel, server, late).map(Some);
                    }
                    continue;
                }
                let host = hosts.connection(index);
                if let Some(ended) = attachments::end_old_copy(host, server, copy)? {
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
        if !orchbee_local_runtime::moves_live() {
            return Ok(TerminalMoveTurnOutcome::Done);
        }
        let candidates = candidates(hosts, kernel)?;
        if candidates.is_empty() {
            return Ok(TerminalMoveTurnOutcome::Done);
        }
        let now = Instant::now();
        self.follow(hosts, &candidates, now);
        if take_over::run(self, hosts, kernel, &candidates, now) {
            // The Host's end closes its connection, which ends this Worker as a crash of that Host
            // would; its replacement recovers the programs.
            return Ok(waiting("take-over"));
        }
        // Both Hosts hold their terminals in the Session's Keeper, which no replacement or update
        // is due or under way for.
        if let Some(change) = hosts.keeper_change() {
            return Ok(self.blocked(change, now));
        }
        if let Some(hold) = self.common.as_ref().and_then(|common| common.held(now)) {
            return Ok(unmoved(hold, now));
        }
        let Some(Candidate {
            host: old,
            terminal,
            from,
        }) = self.pick(hosts, &candidates, now)
        else {
            return Ok(self.none_due(&candidates, now));
        };
        if let Some(reason) = keeper_wait(hosts, old) {
            return Ok(self.blocked(reason, now));
        }
        let Some(new) = hosts.own() else {
            // The Keeper's care has a Host that starts here attach the Keeper between requests; one
            // that does not start is tried again after a wait.
            let _ = hosts.own_or_start(readable);
            return Ok(self.blocked("host-start", now));
        };
        if !hosts.connection(new).handover() {
            return Ok(stopped("import", "other"));
        }
        if let Some(reason) = keeper_wait(hosts, new) {
            return Ok(self.blocked(reason, now));
        }
        let Some(target) = hosts.host_process(new).and_then(|(pid, created)| {
            Some(HandoverProcess {
                pid: NonZeroU32::new(pid)?,
                creation_time: created,
            })
        }) else {
            return Ok(self.blocked("host-start", now));
        };
        self.blocked = None;
        if self.held.get(&key(from)).is_some_and(cancel::due) {
            hosts.cancel_output(from);
        }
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
            Ended::Refused { step, refused } => {
                if refused == Refused::NO_KEEPER {
                    hosts.keeper_link_failed(if step == "quiesce" { old } else { new });
                }
                return Ok(self.refused(&candidates, from, step, refused));
            }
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
                return Ok(self.refused(&candidates, from, step, refused));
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
        self.common = None;
        self.held.settle(&key(from));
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

    /// Keeps what the last turns learned of the terminals in `candidates` alone, and notes since when
    /// each waits and which of them wait behind what a move left in their Host.
    fn follow(&mut self, hosts: &HostSet<'_>, candidates: &[Candidate], now: Instant) {
        let listed = |terminal: &[u8; 16]| {
            candidates
                .iter()
                .any(|candidate| candidate.from.terminal_id().as_bytes() == *terminal)
        };
        self.relayed.retain(|terminal, _| listed(terminal));
        self.waiting.retain(|terminal, _| listed(terminal));
        self.held.retain(|terminal| {
            candidates
                .iter()
                .any(|candidate| key(candidate.from) == *terminal)
        });
        for candidate in candidates {
            self.waiting
                .entry(candidate.from.terminal_id().as_bytes())
                .or_insert(now);
            if hosts.connection(candidate.host).holds_export() {
                self.held.note_behind(key(candidate.from), now);
            }
        }
    }

    /// The terminal this turn moves: the first due one no move was refused for, or the refused one
    /// whose next try has been due longest. A Host that keeps the copy of an earlier move exports no
    /// other terminal, and one that does not hold its terminals in the Keeper lets the others pass.
    fn pick(
        &self,
        hosts: &HostSet<'_>,
        candidates: &[Candidate],
        now: Instant,
    ) -> Option<Candidate> {
        let mut ready: Vec<_> = candidates
            .iter()
            .copied()
            .filter(|candidate| {
                !hosts.connection(candidate.host).holds_export()
                    && self.due(candidate.from.terminal_id(), now)
            })
            .collect();
        ready.sort_by_key(|candidate| keeper_wait(hosts, candidate.host).is_some());
        let refused = |candidate: &Candidate| {
            self.held
                .get(&key(candidate.from))
                .filter(|hold| hold.refusals > 0)
        };
        ready
            .iter()
            .copied()
            .find(|candidate| refused(candidate).is_none())
            .or_else(|| {
                ready
                    .into_iter()
                    .filter_map(|candidate| Some((refused(&candidate)?.next, candidate)))
                    .filter(|(next, _)| self.due_again(*next, now))
                    .min_by_key(|(next, _)| *next)
                    .map(|(_, candidate)| candidate)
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

    /// Whether a refused move whose next try is due at `next` is tried now: such a try makes every
    /// terminal's requests wait for the Worker, so it also waits while a person types in any of
    /// them, though not for long.
    fn due_again(&self, next: Instant, now: Instant) -> bool {
        now >= next
            && (self
                .last_relayed
                .is_none_or(|last| now.duration_since(last) >= QUIET)
                || now.duration_since(next) >= PATIENCE)
    }

    /// The answer of a turn for which none of `candidates` is due: one is in use, or the one whose
    /// refusals began last waits for its next try.
    fn none_due(&self, candidates: &[Candidate], now: Instant) -> TerminalMoveTurnOutcome {
        let mut last: Option<&Hold> = None;
        for candidate in candidates {
            let Some(hold) = self.held.get(&key(candidate.from)) else {
                return waiting("input");
            };
            if last.is_none_or(|last| hold.since > last.since) {
                last = Some(hold);
            }
        }
        last.map_or(TerminalMoveTurnOutcome::Done, |hold| unmoved(hold, now))
    }

    /// The answer of a turn that moves nothing for `reason`, which no terminal causes: once it has
    /// lasted for [`PATIENCE`], a person learns of it. Later turns go on.
    fn blocked(&mut self, reason: &'static str, now: Instant) -> TerminalMoveTurnOutcome {
        let since = match self.blocked {
            Some((same, since)) if same == reason => since,
            _ => now,
        };
        self.blocked = Some((reason, since));
        if now.duration_since(since) >= PATIENCE {
            stopped(reason, "other")
        } else {
            waiting(reason)
        }
    }

    /// The answer of a turn whose move of the Host terminal `from`, one of `candidates`, `step`
    /// refused, which holds back that terminal until its next try.
    fn refused(
        &mut self,
        candidates: &[Candidate],
        from: HostTerminalIdentity,
        step: &'static str,
        refused: Refused,
    ) -> TerminalMoveTurnOutcome {
        let now = Instant::now();
        if self.held.note(key(from), step, refused, now) {
            crate::diagnostic_events::terminal_move_failed(step, refused.class(), refused.reason());
        }
        if matches!(refused, Refused::Failed(_)) {
            Common::note(&mut self.common, key(from), step, refused, now);
        }
        // Another try that failed changes nothing for a person who learned of the last ones.
        match self.none_due(candidates, now) {
            stopped @ TerminalMoveTurnOutcome::Stopped { .. } => stopped,
            _ => waiting(refused.reason()),
        }
    }
}

/// The terminals the older Hosts run that may move.
fn candidates(
    hosts: &HostSet<'_>,
    kernel: &AuthorizedHostOperationKernel,
) -> Result<Vec<Candidate>, Box<dyn Error>> {
    let mut candidates = Vec::new();
    for host in hosts.older() {
        let connection = hosts.connection(host);
        if !connection.handover() {
            continue;
        }
        let epoch = HostEpoch::from_bytes(*connection.host_epoch().as_bytes())?;
        candidates.extend(
            kernel
                .movable_on(epoch)
                .into_iter()
                .map(|(terminal, from)| Candidate {
                    host,
                    terminal,
                    from,
                }),
        );
    }
    Ok(candidates)
}

/// Undoes again a move that neither committed nor was undone, whose copy the Host numbered `index`
/// keeps stopped while the new Host, unless it ended, may hold `imported` of it, and has that Host
/// take back a terminal that both gave up. Returns the commit when the new Host proves to have
/// claimed the terminal after all.
fn settle_stopped(
    hosts: &mut HostSet<'_>,
    kernel: &AuthorizedHostOperationKernel,
    server: &UnixStream,
    (index, copy, imported): (usize, LeftCopy, Option<Import>),
    counts: bool,
) -> Result<Option<Commit>, Box<dyn Error>> {
    let old = hosts.connection(index);
    let from = copy.identity;
    let terminal =
        orchbee_terminal_protocol::TerminalId::from_bytes(from.terminal_id().as_bytes())?;
    let new = imported.and_then(|import| hosts.serving_epoch(import.host));
    let undone = old_copies::undo(
        terminal,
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
        Undone::Unclaimed if kernel.bound_to(from).is_none() => {
            old.leave_copy(LeftCopy::new(from, Standing::Moved { settled: false }));
        }
        Undone::Unclaimed => {
            let taken = match hosts.keeper_process() {
                Some(keeper) => {
                    hosts.keeper_detached(index);
                    let old = hosts.connection(index);
                    old_copies::take_back(terminal, keeper, &mut |control| {
                        old_copies::ask(old, server, KEEPER_BUDGET, control)
                    })?
                }
                None => Err(("detach", Refused::CLAIMED_LATE)),
            };
            let old = hosts.connection(index);
            // Nothing is left on the new Host, whatever this came to.
            let standing = Standing::Stopped { imported: None };
            match taken {
                Ok(()) => {
                    old.settle_copy(from);
                    crate::diagnostic_events::terminal_taken_back(hosts.slot_index(index));
                }
                Err(refused) => note_refused(old, copy, standing, refused, counts),
            }
        }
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
        crate::diagnostic_events::terminal_move_failed(step, refused.class(), refused.reason());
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

/// The answer of a turn that `hold` keeps from moving a terminal: it waits, and once the refusals
/// have lasted for [`PATIENCE`], it answers their step and reason, so a person learns of it. Later
/// turns go on.
fn unmoved(hold: &Hold, now: Instant) -> TerminalMoveTurnOutcome {
    if now.duration_since(hold.since) >= PATIENCE {
        stopped(hold.step, hold.refused.reason())
    } else {
        waiting(hold.refused.reason())
    }
}

/// The answer of a turn that can move no terminal left, since `step` refused one for `reason`; a
/// token outside the wire's grammar reads `other`.
fn stopped(step: &'static str, reason: &'static str) -> TerminalMoveTurnOutcome {
    let token = |value| TerminalMoveToken::new(value).or_else(|_| TerminalMoveToken::new("other"));
    match (token(step), token(reason)) {
        (Ok(step), Ok(reason)) => TerminalMoveTurnOutcome::Stopped { step, reason },
        _ => TerminalMoveTurnOutcome::Done,
    }
}

#[cfg(test)]
mod tests;
