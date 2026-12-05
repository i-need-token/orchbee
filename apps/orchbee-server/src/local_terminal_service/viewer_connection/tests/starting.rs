//! An attach that names a terminal still starting waits for its start.
use super::fixture::{Fixture, client_id};
use super::*;

/// Another Client's change, a move to another machine among them, exposes a terminal before its
/// launch answers. An attach in that window waits and attaches once the launch answers.
#[test]
fn binding_attach_waits_for_a_terminal_still_starting() {
    let fixture = Fixture::new();
    let (starting, action) = fixture.starting();
    let service = Arc::clone(&fixture.service);
    let attach = std::thread::spawn(move || {
        service
            .client_connection()
            .execute(ClientMessage::TerminalViewer(TerminalViewerRequest::new(
                client_id(9100),
                action,
            )))
    });
    std::thread::sleep(std::time::Duration::from_millis(200));
    assert!(!attach.is_finished(), "the attach waits for the start");
    starting.answer(&fixture.service);
    let ServerMessage::TerminalViewerResult(result) = attach.join().unwrap() else {
        panic!("viewer result")
    };
    assert!(matches!(result.into_outcome(), Outcome::Attached { .. }));
}
