use super::{Moves, Refused, SAME_FAILURES, key};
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

/// Production: a quiesce that failed `unrepresentable` and was undone stopped every later move.
#[test]
fn a_failure_undone_whole_leaves_only_its_terminal_behind() {
    let mut moves = Moves::default();
    let outcome = moves.refused(
        terminal(1),
        "quiesce",
        Refused::Failed("unrepresentable"),
        true,
    );
    assert_eq!(stopped(outcome), None);
    assert_eq!(moves.stopped, None);
    assert!(moves.skipped.contains(&key(terminal(1))));
    assert!(!moves.skipped.contains(&key(terminal(2))));
}

#[test]
fn a_failure_not_undone_stops_moves() {
    let mut moves = Moves::default();
    let outcome = moves.refused(terminal(1), "resume", Refused::Failed("unanswered"), false);
    assert_eq!(
        stopped(outcome),
        Some(("resume".to_owned(), "unanswered".to_owned()))
    );
}

#[test]
fn the_same_clean_failure_in_a_row_stops_moves_at_the_bound() {
    let mut moves = Moves::default();
    let failed = Refused::Failed("invalid-record");
    for index in 1..SAME_FAILURES {
        let outcome = moves.refused(terminal(index as u8), "restore", failed, true);
        assert_eq!(stopped(outcome), None);
    }
    let outcome = moves.refused(terminal(SAME_FAILURES as u8), "restore", failed, true);
    assert_eq!(
        stopped(outcome),
        Some(("restore".to_owned(), "invalid-record".to_owned()))
    );
}
