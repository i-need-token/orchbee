use super::{Moves, SAME_FAILURES, key};
use crate::session_keeper::Refused;
use orchbee_capability_node_protocol::{
    HostCreationId, HostEpoch, HostTerminalId, HostTerminalIdentity, TerminalMoveTurnOutcome,
};

fn terminal(index: u8) -> HostTerminalIdentity {
    HostTerminalIdentity::new(
        HostCreationId::from_bytes([index; 16]).unwrap(),
        HostEpoch::from_bytes([1; 16]).unwrap(),
        HostTerminalId::from_bytes([index; 16]).unwrap(),
    )
}

fn stopped(outcome: TerminalMoveTurnOutcome) -> Option<(String, String)> {
    match outcome {
        TerminalMoveTurnOutcome::Stopped { step, reason } => {
            Some((step.as_str().to_owned(), reason.as_str().to_owned()))
        }
        _ => None,
    }
}

/// Production: a quiesce that failed `unrepresentable` stopped every later move, and so did a resume
/// the Keeper left unanswered.
#[test]
fn a_failure_leaves_only_its_terminal_behind() {
    for (step, reason) in [("quiesce", "unrepresentable"), ("resume", "unanswered")] {
        let mut moves = Moves::default();
        let outcome = moves.refused(terminal(1), step, Refused::Failed(reason));
        assert_eq!(stopped(outcome), None);
        assert_eq!(moves.stopped, None);
        assert!(moves.skipped.contains(&key(terminal(1))));
        assert!(!moves.skipped.contains(&key(terminal(2))));
    }
}

#[test]
fn the_same_failure_in_a_row_stops_moves_at_the_bound() {
    let mut moves = Moves::default();
    let failed = Refused::Failed("invalid-record");
    for index in 1..SAME_FAILURES {
        let outcome = moves.refused(terminal(index as u8), "restore", failed);
        assert_eq!(stopped(outcome), None);
    }
    let outcome = moves.refused(terminal(SAME_FAILURES as u8), "restore", failed);
    assert_eq!(
        stopped(outcome),
        Some(("restore".to_owned(), "invalid-record".to_owned()))
    );
}
