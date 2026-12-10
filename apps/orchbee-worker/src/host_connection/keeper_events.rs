//! The Keeper events a Host sends a Worker session that negotiated `keeper`: `KeeperLost` and
//! `KeeperUnresponsive`, each naming the Keeper it reports, and `TerminalUnheld`. A report counts
//! only for the Keeper it names, so a Host's report about a Keeper the Worker already ended or
//! retires never counts against the Keeper that replaced it.

use orchbee_terminal_protocol::{MessageRole, ProtocolError, decode_keeper_event};

const KEEPER_LOST: u16 = 92;
const TERMINAL_UNHELD: u16 = 94;

/// A Keeper's process ID and creation time, as a Keeper event and the Worker's Keeper name it.
pub(crate) type KeeperIdentity = (u32, u64);

/// The Keeper events a Host sent since the Worker last took them.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct KeeperEvents {
    lost: Reports,
    unresponsive: Reports,
    /// A terminal runs unheld (`TerminalUnheld`).
    pub(crate) unheld: bool,
}

/// The Keepers one kind of report named, the latest last. Between two takes a Host names at most
/// the current Keeper, the one it replaced, and on Windows one still retiring.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
struct Reports([Option<KeeperIdentity>; 3]);

impl Reports {
    fn add(&mut self, keeper: KeeperIdentity) {
        if !self.names(keeper) {
            self.0 = [self.0[1], self.0[2], Some(keeper)];
        }
    }

    fn names(&self, keeper: KeeperIdentity) -> bool {
        self.0.contains(&Some(keeper))
    }
}

impl KeeperEvents {
    /// Whether an event of `kind` is a Keeper event.
    pub(crate) fn covers(kind: u16) -> bool {
        (KEEPER_LOST..=TERMINAL_UNHELD).contains(&kind)
    }

    /// Records the Keeper event of `kind` with `payload`; an error leaves these events unchanged.
    pub(crate) fn record(&mut self, kind: u16, payload: &[u8]) -> Result<(), ProtocolError> {
        if kind == TERMINAL_UNHELD {
            self.unheld = true;
            return Ok(());
        }
        let keeper = decode_keeper_event(kind, MessageRole::Event, payload)?;
        let keeper = (keeper.pid.get(), keeper.creation_time);
        if kind == KEEPER_LOST {
            self.lost.add(keeper);
        } else {
            self.unresponsive.add(keeper);
        }
        Ok(())
    }

    /// Whether the Host reported `keeper` lost: its process ended.
    pub(crate) fn lost(&self, keeper: KeeperIdentity) -> bool {
        self.lost.names(keeper)
    }

    /// Whether the Host reported `keeper` unresponsive: it missed a deadline.
    pub(crate) fn unresponsive(&self, keeper: KeeperIdentity) -> bool {
        self.unresponsive.names(keeper)
    }
}

#[cfg(test)]
mod tests;
