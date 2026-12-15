//! When typing stops: the terminal last typed into moved elsewhere, and not when it closed or
//! started again in a fresh Presentation.
use super::TypingHold;
use crate::workbench_state::test_support::{presentation_id, snapshot};
use orchbee_workbench_protocol::{Snapshot, TerminalPresentationId};

/// The main terminal of Tab `index` in `session`.
fn terminal_of(session: &Snapshot, index: usize) -> TerminalPresentationId {
    session.terminal_contexts[0].tabs[index].root.panels()[0]
        .presentations()
        .next()
        .unwrap()
        .presentation_id
        .clone()
}

fn typed_into(terminal: &TerminalPresentationId) -> TypingHold {
    TypingHold {
        typed_into: Some(terminal.clone()),
        held: false,
    }
}

#[test]
fn typing_stops_once_the_terminal_typed_into_moved_elsewhere() {
    let session = snapshot(2, 1, None);
    let typed = terminal_of(&session, 0);
    let shown_next = terminal_of(&session, 1);
    let mut hold = typed_into(&typed);
    assert!(!hold.observe(Some(&typed), &session), "it still shows");
    assert!(!hold.held);
    // The Session still lays it out, in another Tab, while the focused Panel shows another.
    assert!(hold.observe(Some(&shown_next), &session));
    assert!(hold.held, "keys reach neither it nor what shows now");
    assert!(
        !hold.observe(Some(&typed), &session),
        "only the person's act resumes typing"
    );
    assert!(hold.held);
}

#[test]
fn a_terminal_closed_or_started_again_stops_no_typing() {
    let session = snapshot(2, 1, None);
    let shown_next = terminal_of(&session, 1);
    let mut hold = typed_into(&presentation_id(9_000));
    assert!(!hold.observe(Some(&shown_next), &session));
    assert!(!hold.held);
    assert!(
        !hold.observe(None, &session),
        "it follows what shows next from then on"
    );
}
