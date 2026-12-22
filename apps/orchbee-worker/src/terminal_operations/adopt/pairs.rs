//! The copies of one terminal that moves left in the adopted Hosts
//! (`proposals/platform/host-handover.md`, A terminal in two Hosts). A move keeps the creation id,
//! so the copies pair by it: the copy that runs owns the terminal, or, when none runs, the quiesced
//! one it was leaving, whose move is undone. Every other copy ends: one another Host took over is
//! dropped, an import never claimed is discarded. A binding that names another copy than the owner
//! is rebound to it, which the Server does as for a move turn.
//!
//! A terminal another Host took over while no copy of it is left there ended there, or that Host
//! did: its old copy owns nothing, so a binding of it is missing, as for any terminal that ended
//! while no Worker watched. What the adoption cannot settle is noted on its Host's connection for
//! the move turns.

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
    DiscardOutcome, DiscardTarget, HandoverControl, HandoverState, TerminalId,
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
}

/// Pairs the copies the inventories of `found` hold of each terminal, ends every copy but the
/// owner, and takes out of those inventories each copy that ended or whose terminal another Host
/// took over. A lost Host exchange fails the adoption, and so does an answer that shows a claim the
/// inventory did not: the next attempt reads the settled states.
pub(super) fn pair(
    found: &mut [Found],
    bindings: &[AdoptBinding],
    server: &UnixStream,
    deadline: Instant,
) -> Result<Paired, host::Failed> {
    let inventories: Vec<_> = found
        .iter()
        .map(|found| found.inventory.as_slice())
        .collect();
    let paired = settle(&inventories, bindings, &mut |index, control| {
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
    };
    for (creation, group) in &copies {
        let binding = match named.get(creation).map(Vec::as_slice) {
            None => None,
            Some([index]) => Some(*index),
            // Two bindings of one creation leave the import to refuse them.
            Some(_) => continue,
        };
        let owner = owner(group);
        let rebinds = binding
            .zip(owner)
            .filter(|(binding, (_, owner))| paired.bindings[*binding].identity != owner.identity);
        if rebinds.is_some() && paired.moved.len() >= MAXIMUM_ADOPT_HOST_MOVED {
            continue;
        }
        let owned = paired.settle(group, owner, ask)?;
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

/// The copy that owns the terminal: the one that runs, or, when none does, the one quiesced copy.
/// Two that run, or none that runs and no single quiesced one, leave the terminal without one.
fn owner(group: &[HostCopy]) -> Option<HostCopy> {
    let one = |state: Option<HandoverState>| {
        let mut matching = group.iter().filter(|(_, copy)| copy.handover == state);
        match (matching.next(), matching.next()) {
            (Some(copy), None) => Some(*copy),
            _ => None,
        }
    };
    if group.iter().any(|(_, copy)| copy.handover.is_none()) {
        one(None)
    } else {
        one(Some(HandoverState::Quiesced))
    }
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

    /// Ends every copy in `group` but `owner`, whose own move is undone when it is quiesced.
    /// Returns whether `owner` still owns the terminal then.
    fn settle(
        &mut self,
        group: &[HostCopy],
        owner: Option<HostCopy>,
        ask: &mut Ask<'_>,
    ) -> Result<bool, host::Failed> {
        let restored = |(_, copy): &&HostCopy| copy.handover == Some(HandoverState::Restored);
        let owned = match owner {
            Some(owner) if owner.1.handover == Some(HandoverState::Quiesced) => {
                self.undo(owner, group.iter().find(restored), ask)?
            }
            Some(_) => {
                for (index, import) in group.iter().filter(restored) {
                    self.discard(*index, import.identity, ask)?;
                }
                true
            }
            // Copies that all moved away tell that no adopted Host runs the terminal; any others
            // are left to the import.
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

    /// Undoes the move that left `owner` quiesced and may have left `import`. One that cannot be
    /// undone yet stays the owner, for the move turns to undo. Returns whether it is the owner.
    fn undo(
        &mut self,
        (index, owner): HostCopy,
        import: Option<&HostCopy>,
        ask: &mut Ask<'_>,
    ) -> Result<bool, host::Failed> {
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
        let mut leave = |standing| {
            self.left
                .push((index, LeftCopy::new(owner.identity, standing)));
        };
        match (undone, import.zip(target)) {
            // No adopted Host holds the terminal that was claimed.
            (Undone::Claimed(_), None) => {
                leave(Standing::Moved { settled: false });
                return Ok(false);
            }
            (Undone::Claimed(_), Some(_)) => {
                return Err(unsettled("a quiesced terminal was claimed elsewhere"));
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
                return Ok(true);
            }
            (Undone::Refused { .. }, _) => leave(Standing::Stopped { imported: None }),
            (Undone::Whole, _) => {}
        }
        self.ended.extend(import.map(|(_, import)| import.identity));
        Ok(true)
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
