//! What moves left in this Host: the old copies of terminals another Host runs, and a terminal
//! whose move neither committed nor was undone. The move turns settle each, a Keeper's retirement
//! asks which of them this Host can no longer settle, and all of them go with the connection. It
//! asks the Host nothing itself.

use std::time::{Duration, Instant};

use orchbee_capability_node_protocol::{HostEpoch, HostTerminalIdentity};
use orchbee_terminal_protocol::DiscardTarget;

use super::HostBrokerConnection;

/// The turns a copy that keeps being refused is tried for before it is left, a minute of turns that
/// follow each other. Turns while the Session's Keeper changes do not count, since that change may
/// settle the copy.
const TURNS: u32 = 30;

/// One terminal a move left in this Host.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct LeftCopy {
    pub(crate) identity: HostTerminalIdentity,
    pub(crate) standing: Standing,
    /// The turns that found it unsettled.
    turns: u32,
    /// The refusal last recorded for it, so one that repeats is recorded once.
    refused: Option<(&'static str, &'static str)>,
    /// When it was left.
    since: Instant,
}

/// Whose terminal a left copy is.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Standing {
    /// Another Host runs it: this Host drops a running copy, and disposes of one that had settled
    /// when it moved.
    Moved { settled: bool },
    /// Another Host took it over and has released it since, so the Keeper that holds this copy's
    /// mark forgot the claim. A Host that reads such an answer as none keeps the copy, and refuses
    /// a drop, for as long as that Keeper answers it.
    Stranded,
    /// Its move failed and a step of undoing it was refused, so this Host keeps it stopped until a
    /// later one passes. `imported` names what the new Host may still hold of it.
    Stopped { imported: Option<Import> },
}

/// What the Host of `host` may hold of a terminal whose move into it did not commit.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct Import {
    pub(crate) host: HostEpoch,
    pub(crate) target: DiscardTarget,
}

impl LeftCopy {
    pub(crate) fn new(identity: HostTerminalIdentity, standing: Standing) -> Self {
        Self {
            identity,
            standing,
            turns: 0,
            refused: None,
            since: Instant::now(),
        }
    }

    /// Whether a later turn may still settle it.
    const fn may_settle(&self) -> bool {
        self.turns < TURNS
    }

    /// Whether it keeps this Host from quiescing another terminal: a Host exports one at a time,
    /// and the export of a running terminal ends only with its copy.
    const fn holds_export(&self) -> bool {
        !matches!(self.standing, Standing::Moved { settled: true })
    }

    /// Whether another Host took its terminal over.
    pub(crate) const fn moved(&self) -> bool {
        !matches!(self.standing, Standing::Stopped { .. })
    }
}

impl HostBrokerConnection {
    /// Notes `copy`, in place of what an earlier move left of the same terminal.
    pub(crate) fn leave_copy(&self, copy: LeftCopy) {
        let mut left = self.left_copies.borrow_mut();
        left.retain(|other| other.identity != copy.identity);
        left.push(copy);
    }

    /// What moves left in this Host, oldest first.
    pub(crate) fn left_copies(&self) -> Vec<LeftCopy> {
        self.left_copies.borrow().clone()
    }

    /// Forgets the copy `identity`, which this Host settled.
    pub(crate) fn settle_copy(&self, identity: HostTerminalIdentity) {
        self.left_copies
            .borrow_mut()
            .retain(|copy| copy.identity != identity);
    }

    /// Notes that the copy `identity`, which now is of `standing`, was not settled, since its
    /// `refusal`, a step and a reason, or for lack of room; it counts as a turn when `counts` says
    /// so. Returns whether the refusal is another than the last, so the caller records it.
    pub(crate) fn note_unsettled(
        &self,
        identity: HostTerminalIdentity,
        standing: Standing,
        refusal: Option<(&'static str, &'static str)>,
        counts: bool,
    ) -> bool {
        let mut left = self.left_copies.borrow_mut();
        let Some(copy) = left.iter_mut().find(|copy| copy.identity == identity) else {
            return false;
        };
        copy.standing = standing;
        if counts {
            copy.turns += 1;
        }
        refusal.is_some() && std::mem::replace(&mut copy.refused, refusal) != refusal
    }

    /// Whether a later turn may still settle something a move left here.
    pub(crate) fn may_settle_copies(&self) -> bool {
        self.left_copies.borrow().iter().any(LeftCopy::may_settle)
    }

    /// Whether what a move left here keeps this Host from quiescing another terminal.
    pub(crate) fn holds_export(&self) -> bool {
        self.left_copies.borrow().iter().any(LeftCopy::holds_export)
    }

    /// Whether what a move left here keeps this Host from quiescing another terminal for good: no
    /// later turn is expected to settle it.
    pub(crate) fn abandons_export(&self) -> bool {
        self.left_copies
            .borrow()
            .iter()
            .any(|copy| copy.holds_export() && !copy.may_settle())
    }

    /// Whether a move that could not be undone has kept a terminal of this Host stopped for `bound`.
    pub(crate) fn stopped_for(&self, bound: Duration) -> bool {
        self.left_copies
            .borrow()
            .iter()
            .any(|copy| !copy.moved() && copy.since.elapsed() >= bound)
    }

    /// Whether this Host keeps a copy whose claim the Keeper that holds its mark forgot, so it
    /// never detaches that Keeper. Only a Windows update ends the Keeper before it.
    #[cfg(windows)]
    pub(crate) fn holds_stranded_copy(&self) -> bool {
        self.left_copies
            .borrow()
            .iter()
            .any(|copy| copy.standing == Standing::Stranded)
    }
}
