//! What the Keeper still holds of programs that ended. A Host releases each terminal and program at
//! its end; one that ended first, or whose link to the Keeper had failed, leaves it there. Such a
//! holding keeps a console open and an update of the Keeper from beginning. An orphan goes at the
//! Keeper's care. What a running Host left keeps the terminal in that Host too, which then never
//! drains, so an older Host in which nothing runs any more is ended.
//!
//! Nothing here ends a program that runs.

use orchbee_capability_node_protocol::HostTerminalIdentity;
use orchbee_local_runtime::{HoldingState, KeeperProcess, KeeperStatus};

use super::{Cared, hang};
use crate::{diagnostic_events, session_keeper::SessionKeeper};

/// Whether the process of a holding ended.
pub(super) fn ended(process: KeeperProcess) -> bool {
    orchbee_local_runtime::process_ended((process.pid, process.created))
}

/// Discards what `keeper` holds of programs that ended with no Host to release them, but for the
/// terminals bound to `hosts`. A failure leaves it to the next sweep.
pub(super) fn sweep(hosts: &[Cared<'_>], keeper: &mut SessionKeeper) {
    let Some(bound) = hosts
        .iter()
        .map(|host| host.bound.as_deref())
        .collect::<Option<Vec<_>>>()
    else {
        return;
    };
    let Ok(status) = keeper.status() else {
        return;
    };
    for holding in stale(&status, &bound.concat(), ended) {
        if let Err(error) = keeper.discard(holding) {
            return diagnostic_events::keeper_failed("discard", error.as_ref());
        }
    }
}

/// The orphans of `status` whose program `ended` and that no terminal of `bound` names.
fn stale(
    status: &KeeperStatus,
    bound: &[HostTerminalIdentity],
    ended: impl Fn(KeeperProcess) -> bool,
) -> Vec<[u8; 16]> {
    let terminals = status
        .holdings
        .iter()
        .filter(|holding| {
            bound
                .iter()
                .all(|terminal| terminal.creation_id().as_bytes() != holding.terminal.creation_id)
        })
        .map(|holding| (holding.state, holding.program, holding.holding));
    let programs = status
        .programs
        .iter()
        .map(|program| (program.state, program.process, program.holding));
    terminals
        .chain(programs)
        .filter(|(state, process, _)| *state == HoldingState::Orphaned && ended(*process))
        .map(|(_, _, holding)| holding)
        .collect()
}

/// Whether nothing runs in the Host `process` any more, which no binding names a terminal of:
/// whatever the Keeper of `status` holds for it ended, and so did every child process of the Host
/// that the Keeper holds for no other.
pub(in crate::terminal_operations) fn runs_nothing(
    process: (u32, u64),
    status: &KeeperStatus,
) -> bool {
    let owned = |owner: KeeperProcess| (owner.pid, owner.created) == process;
    status
        .holdings
        .iter()
        .map(|holding| (holding.owner, holding.program))
        .chain(
            status
                .programs
                .iter()
                .map(|program| (program.owner, program.process)),
        )
        .all(|(owner, program)| !owned(owner) || ended(program))
        && hang::holds_every_program(process, std::iter::empty(), status)
}

#[cfg(test)]
mod tests {
    use orchbee_capability_node_protocol::{HostCreationId, HostEpoch, HostTerminalId};
    use orchbee_local_runtime::{HeldTerminal, Holding, ProgramHolding};

    use super::*;

    const LIVE: u32 = 1;
    const ENDED: u32 = 2;

    fn process(pid: u32) -> KeeperProcess {
        KeeperProcess { pid, created: 1 }
    }

    fn holding(id: u8, state: HoldingState, pid: u32) -> Holding {
        Holding {
            holding: [id; 16],
            owner: process(9),
            state,
            terminal: HeldTerminal {
                creation_id: [id; 16],
                host_epoch: [7; 16],
                terminal_id: [id; 16],
            },
            program: process(pid),
            console: None,
            device: None,
            journal: false,
        }
    }

    fn program(id: u8, state: HoldingState, pid: u32) -> ProgramHolding {
        ProgramHolding {
            holding: [id; 16],
            owner: process(9),
            state,
            process: process(pid),
            program_id: [id; 16],
        }
    }

    /// A program that still runs is somebody's work, whoever may reach it, and a bound terminal's
    /// recovery reads its last output.
    #[test]
    fn only_an_orphan_that_ended_and_no_binding_names_is_discarded() {
        use HoldingState::{Held, Orphaned, Quiesced, Unknown};
        let status = KeeperStatus {
            holdings: vec![
                holding(1, Orphaned, ENDED),
                holding(2, Orphaned, LIVE),
                holding(3, Orphaned, ENDED),
                holding(4, Held, ENDED),
                holding(5, Quiesced, ENDED),
                holding(6, Unknown, ENDED),
            ],
            programs: vec![
                program(11, Orphaned, ENDED),
                program(12, Orphaned, LIVE),
                program(13, Held, ENDED),
            ],
            hosts: Vec::new(),
        };
        let bound = HostTerminalIdentity::new(
            HostCreationId::from_bytes([3; 16]).unwrap(),
            HostEpoch::from_bytes([8; 16]).unwrap(),
            HostTerminalId::from_bytes([8; 16]).unwrap(),
        );
        assert_eq!(
            stale(&status, &[bound], |process| process.pid == ENDED),
            [[1; 16], [11; 16]]
        );
    }
}
