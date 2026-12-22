use std::time::{Duration, Instant};

use orchbee_capability_node_protocol::{
    HostCreationId, HostEpoch, HostTerminalId, HostTerminalIdentity,
};

use super::{Moves, PATIENCE, key};
use crate::session_keeper::Refused;

fn terminal(index: u8) -> HostTerminalIdentity {
    HostTerminalIdentity::new(
        HostCreationId::from_bytes([index; 16]).unwrap(),
        HostEpoch::from_bytes([1; 16]).unwrap(),
        HostTerminalId::from_bytes([index; 16]).unwrap(),
    )
}

/// Production: a terminal whose program had stopped inside an escape sequence was never moved, and
/// every terminal behind it stayed on the old version too.
#[test]
fn a_refused_terminal_is_tried_again_for_as_long_as_it_waits_and_holds_back_no_other() {
    for refused in [
        Refused::Passing("mid-sequence"),
        Refused::Ineligible("system-console"),
        Refused::Failed("unanswered"),
    ] {
        let mut moves = Moves::default();
        for _ in 0..100 {
            moves.refused(&[], terminal(1), "quiesce", refused);
        }
        let hold = moves.held.get(&key(terminal(1))).unwrap();
        assert!(hold.next > Instant::now());
        assert!(hold.next <= Instant::now() + Duration::from_secs(60 * 60));
        assert!(moves.held.get(&key(terminal(2))).is_none());
        assert!(
            moves
                .common
                .as_ref()
                .is_none_or(|common| common.held(Instant::now()).is_none())
        );
    }
}

/// A cause every terminal meets, such as a restore the new Host fails, must not pause them all over
/// and over.
#[test]
fn a_failure_every_terminal_meets_makes_every_move_wait_but_not_for_good() {
    let mut moves = Moves::default();
    for index in 1..=3 {
        moves.refused(
            &[],
            terminal(index),
            "restore",
            Refused::Failed("no-memory"),
        );
    }
    let common = moves.common.as_ref().unwrap();
    assert!(common.held(Instant::now()).is_some());
    assert!(common.held(Instant::now() + PATIENCE * 6).is_none());
}
