//! The copies of one terminal that moves left in the adopted Hosts
//! (`proposals/platform/host-handover.md`, A terminal in two Hosts). A move keeps the creation id,
//! so the copies pair by it: the copy that runs owns the terminal, or, when none runs, the quiesced
//! one it was leaving, whose move is undone. Every other copy ends: one another Host took over is
//! dropped, an import never claimed is discarded. A binding that names another copy than the owner
//! is rebound to it, which the Server does as for a move turn.
//!
//! A terminal that another Host took over by its old copy's account, while no adopted Host runs it,
//! has only that copy left: the claim came too late for the Host that made it, that Host ended, or
//! the program did. A binding of it keeps the copy, whose Host takes the terminal back and then runs
//! it, or reports its end. Without a binding nobody can reach the terminal, so the copy goes. What
//! the adoption cannot settle is noted on its Host's connection for the move turns.

use std::{
    collections::BTreeMap,
    error::Error,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptHostFailure, AdoptMovedBinding, HostTerminalIdentity,
    MAXIMUM_ADOPT_HOST_MOVED,
};
use orchbee_local_ipc::LocalStream as UnixStream;
use orchbee_terminal_protocol::{
    DiscardOutcome, DiscardTarget, HandoverControl, HandoverProcess, HandoverState, TerminalId,
};

use super::Found;
use crate::{
    host_adoption as host,
    host_connection::{Import, LeftCopy, Standing},
    session_keeper::Refused,
    terminal_authorization::InventoryTerminal,
    terminal_operations::old_copies::{self, Answer, OldCopy, Side, Undone},
};

/// Each drop, discard, or resume, within the adoption's own deadline.
const STEP_BUDGET: Duration = Duration::from_secs(3);

/// A copy in one of the adopted Hosts: the index of its Host in the adoption, and the copy.
type HostCopy = (usize, InventoryTerminal);

/// Asks the Host at an index of the adoption one request.
type Ask<'a> = dyn FnMut(usize, &HandoverControl) -> Result<Answer, host::Failed> + 'a;

/// What the import takes after the pairing.
pub(super) struct Paired {
    /// The bindings, each naming its owner.
    pub(super) bindings: Vec<AdoptBinding>,
    /// Those that named another copy, with the identity they name now.
    pub(super) moved: Vec<AdoptMovedBinding>,
    /// The copies that ended.
    ended: Vec<HostTerminalIdentity>,
    /// What the move turns have yet to settle, each with the index of its Host.
    left: Vec<(usize, LeftCopy)>,
    /// The Hosts told to detach the Session's Keeper, which are to attach it again.
    detached: Vec<usize>,
}

/// Pairs the copies the inventories of `found` hold of each terminal, ends every copy but the
/// owner, and takes out of those inventories each copy that ended or whose terminal another Host
/// took over. `keeper` is the Session's Keeper, when this Worker adopted it. A lost Host exchange
/// fails the adoption, and so does an answer that shows a claim the inventory did not: the next
/// attempt reads the settled states.
pub(super) fn pair(
    found: &mut [Found],
    bindings: &[AdoptBinding],
    keeper: Option<HandoverProcess>,
    server: &UnixStream,
    deadline: Instant,
) -> Result<Paired, host::Failed> {
    let inventories: Vec<_> = found
        .iter()
        .map(|found| found.inventory.as_slice())
        .collect();
    let paired = settle(&inventories, bindings, keeper, &mut |index, control| {
        if deadline.saturating_duration_since(Instant::now()) < STEP_BUDGET {
            return Ok(Err(Refused::Passing("no-room")));
        }
        old_copies::ask(&found[index].host, server, STEP_BUDGET, control).map_err(|error| {
            host::Failed {
                failure: AdoptHostFailure::HostUnreachable,
                restarts: 0,
                error,
            }
        })
    })?;
    for (index, copy) in &paired.left {
        found[*index].host.leave_copy(*copy);
    }
    for index in &paired.detached {
        found[*index].attached = false;
    }
    let gone: Vec<_> = paired.ended.iter().copied().chain(paired.left()).collect();
    for found in found {
        found
            .inventory
            .retain(|terminal| !gone.contains(&terminal.identity));
    }
    Ok(paired)
}

fn settle(
    inventories: &[&[InventoryTerminal]],
    bindings: &[AdoptBinding],
    keeper: Option<HandoverProcess>,
    ask: &mut Ask<'_>,
) -> Result<Paired, host::Failed> {
    let mut copies: BTreeMap<[u8; 16], Vec<HostCopy>> = BTreeMap::new();
    for (index, inventory) in inventories.iter().enumerate() {
        for terminal in *inventory {
            copies
                .entry(terminal.identity.creation_id().as_bytes())
                .or_default()
                .push((index, *terminal));
        }
    }
    let mut named: BTreeMap<[u8; 16], Vec<usize>> = BTreeMap::new();
    for (index, binding) in bindings.iter().enumerate() {
        named
            .entry(binding.identity.creation_id().as_bytes())
            .or_default()
            .push(index);
    }
    let mut paired = Paired {
        bindings: bindings.to_vec(),
        moved: Vec::new(),
        ended: Vec::new(),
        left: Vec::new(),
        detached: Vec::new(),
    };
    for (creation, group) in &copies {
        let binding = match named.get(creation).map(Vec::as_slice) {
            None => None,
            Some([index]) => Some(*index),
            // Two bindings of one creation leave the import to refuse them.
            Some(_) => continue,
        };
        let bound = binding.map(|binding| paired.bindings[binding].identity);
        let owner = owner(group, bound);
        let rebinds = binding
            .zip(owner)
            .filter(|(binding, (_, owner))| paired.bindings[*binding].identity != owner.identity);
        if rebinds.is_some() && paired.moved.len() >= MAXIMUM_ADOPT_HOST_MOVED {
            continue;
        }
        let owned = paired.settle(group, owner, bound.is_some(), keeper, ask)?;
        if let Some((binding, (_, owner))) = rebinds.filter(|_| owned) {
            let binding = &mut paired.bindings[binding];
            binding.identity = owner.identity;
            paired.moved.push(AdoptMovedBinding {
                terminal_id: binding.terminal_id,
                identity: owner.identity,
            });
        }
    }
    Ok(paired)
}

/// The copy that owns the terminal: the one that runs, or, when none does, the one quiesced copy,
/// or, when none is and a binding names the terminal, the copy that its Host gave up as claimed:
/// the one `bound` names, or the only one. Two that run, or no single other one, leave the terminal
/// without an owner.
fn owner(group: &[HostCopy], bound: Option<HostTerminalIdentity>) -> Option<HostCopy> {
    let any = |state| group.iter().any(|(_, copy)| copy.handover == state);
    let one = |state: Option<HandoverState>| {
        let mut matching = group.iter().filter(|(_, copy)| copy.handover == state);
        match (matching.next(), matching.next()) {
            (Some(copy), None) => Some(*copy),
            _ => None,
        }
    };
    let (quiesced, moved) = (Some(HandoverState::Quiesced), Some(HandoverState::Moved));
    if any(None) {
        one(None)
    } else if any(quiesced) {
        one(quiesced)
    } else {
        let bound = bound?;
        group
            .iter()
            .find(|(_, copy)| copy.identity == bound && copy.handover == moved)
            .copied()
            .or_else(|| one(moved))
    }
}

/// What undoing its move made of the copy that owned a terminal.
enum Owner {
    /// Whether it still owns the terminal.
    Settled(bool),
    /// The Keeper counts the terminal as another Host's, though none runs it.
    Unclaimed,
}

impl Paired {
    /// The copies of terminals another Host took over that are not gone yet, which no binding
    /// names.
    pub(super) fn left(&self) -> impl Iterator<Item = HostTerminalIdentity> + '_ {
        self.left
            .iter()
            .filter(|(_, copy)| copy.moved())
            .map(|(_, copy)| copy.identity)
    }

    /// Ends every copy in `group` but `owner`, whose own move is undone when it does not run.
    /// Returns whether `owner` still owns the terminal then.
    fn settle(
        &mut self,
        group: &[HostCopy],
        owner: Option<HostCopy>,
        bound: bool,
        keeper: Option<HandoverProcess>,
        ask: &mut Ask<'_>,
    ) -> Result<bool, host::Failed> {
        let restored = |(_, copy): &&HostCopy| copy.handover == Some(HandoverState::Restored);
        let owned = match owner {
            Some(owner) if owner.1.handover.is_some() => {
                match self.undo(owner, group.iter().find(restored), ask)? {
                    Owner::Settled(owns) => owns,
                    Owner::Unclaimed if bound => {
                        self.take_back(owner, keeper, ask)?;
                        true
                    }
                    Owner::Unclaimed => {
                        self.leave(owner, Standing::Moved { settled: false });
                        false
                    }
                }
            }
            Some(_) => {
                for (index, import) in group.iter().filter(restored) {
                    self.discard(*index, import.identity, ask)?;
                }
                true
            }
            // Nobody can reach a terminal whose copies all moved away and that no binding names; any
            // others are left to the import.
            None if group
                .iter()
                .all(|(_, copy)| copy.handover == Some(HandoverState::Moved)) =>
            {
                false
            }
            None => return Ok(false),
        };
        for (index, copy) in group {
            if matches!(
                copy.handover,
                Some(HandoverState::Quiesced | HandoverState::Moved)
            ) && owner.is_none_or(|(_, owner)| copy.identity != owner.identity)
            {
                self.end(*index, copy.identity, ask)?;
            }
        }
        Ok(owned)
    }

    fn leave(&mut self, (index, copy): HostCopy, standing: Standing) {
        self.left
            .push((index, LeftCopy::new(copy.identity, standing)));
    }

    /// Has the Host of `owner` take back its terminal, which no Host runs though the Keeper counts
    /// it as claimed. What that Host refuses, or cannot do before this Worker answers for `keeper`,
    /// is left to the move turns.
    fn take_back(
        &mut self,
        owner: HostCopy,
        keeper: Option<HandoverProcess>,
        ask: &mut Ask<'_>,
    ) -> Result<(), host::Failed> {
        let index = owner.0;
        let taken = match keeper {
            Some(keeper) => {
                self.detached.push(index);
                old_copies::take_back(terminal(owner.1.identity)?, keeper, &mut |control| {
                    ask(index, control)
                })?
                .is_ok()
            }
            None => false,
        };
        if !taken {
            self.leave(owner, Standing::Stopped { imported: None });
        }
        Ok(())
    }

    /// Undoes the move that left `owner` stopped and may have left `import`. One that cannot be
    /// undone yet stays the owner, for the move turns to undo.
    fn undo(
        &mut self,
        (index, owner): HostCopy,
        import: Option<&HostCopy>,
        ask: &mut Ask<'_>,
    ) -> Result<Owner, host::Failed> {
        let target = import
            .map(|(_, import)| terminal(import.identity).map(DiscardTarget::Terminal))
            .transpose()?;
        let undone = old_copies::undo(terminal(owner.identity)?, target, &mut |side, control| {
            let host = match (side, import) {
                (Side::New, Some((new, _))) => *new,
                _ => index,
            };
            ask(host, control)
        })?;
        let mut leave = |standing| self.leave((index, owner), standing);
        match (undone, import.zip(target)) {
            // The Host that claimed the terminal has released it since, so it ended there.
            (Undone::Claimed(_), None) => {
                leave(Standing::Moved { settled: false });
                return Ok(Owner::Settled(false));
            }
            (Undone::Claimed(_), Some(_)) => {
                return Err(unsettled("a stopped terminal was claimed elsewhere"));
            }
            (
                Undone::Refused {
                    step: "discard", ..
                },
                Some(((_, import), target)),
            ) => {
                let host = import.identity.host_epoch();
                leave(Standing::Stopped {
                    imported: Some(Import { host, target }),
                });
                return Ok(Owner::Settled(true));
            }
            (Undone::Refused { .. }, _) => leave(Standing::Stopped { imported: None }),
            (Undone::Whole | Undone::Unclaimed, _) => {}
        }
        self.ended.extend(import.map(|(_, import)| import.identity));
        Ok(if undone == Undone::Unclaimed {
            Owner::Unclaimed
        } else {
            Owner::Settled(true)
        })
    }

    /// Ends the copy in the Host at `index` of a terminal another Host took over.
    fn end(
        &mut self,
        index: usize,
        copy: HostTerminalIdentity,
        ask: &mut Ask<'_>,
    ) -> Result<(), host::Failed> {
        let ended = old_copies::end(terminal(copy)?, false, &mut |control| ask(index, control))?;
        let standing = match ended {
            OldCopy::Gone => {
                self.ended.push(copy);
                return Ok(());
            }
            OldCopy::Reads => {
                return Err(unsettled(
                    "a copy a move left resumed beside the running one",
                ));
            }
            OldCopy::Left { stranded: true, .. } => Standing::Stranded,
            OldCopy::Moved | OldCopy::Left { .. } => Standing::Moved { settled: false },
        };
        self.left.push((index, LeftCopy::new(copy, standing)));
        Ok(())
    }

    /// Discards an import never claimed; one that is not gone then ends at its own deadline.
    fn discard(
        &mut self,
        index: usize,
        import: HostTerminalIdentity,
        ask: &mut Ask<'_>,
    ) -> Result<(), host::Failed> {
        let target = DiscardTarget::Terminal(terminal(import)?);
        match old_copies::discard(target, &mut |control| ask(index, control))? {
            Ok(DiscardOutcome::Discarded) => self.ended.push(import),
            Ok(DiscardOutcome::Claimed) => {
                return Err(unsettled("an import was claimed during the adoption"));
            }
            Err(_) => {}
        }
        Ok(())
    }
}

fn terminal(identity: HostTerminalIdentity) -> Result<TerminalId, host::Failed> {
    TerminalId::from_bytes(identity.terminal_id().as_bytes()).map_err(|error| host::Failed {
        failure: AdoptHostFailure::InventoryFailed,
        restarts: 0,
        error: Box::new(error) as Box<dyn Error>,
    })
}

fn unsettled(error: &'static str) -> host::Failed {
    host::Failed {
        failure: AdoptHostFailure::InventoryFailed,
        restarts: 0,
        error: error.into(),
    }
}

#[cfg(test)]
mod tests;
