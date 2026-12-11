use super::*;

fn attachment(value: u8) -> OperationId {
    OperationId::from_bytes([value; 16]).unwrap()
}

fn viewer(value: u8) -> MultiplexViewerId {
    MultiplexViewerId::new(u128::from_be_bytes([value; 16])).unwrap()
}

#[test]
fn a_hint_reaches_only_the_owner_and_stops_with_its_route() {
    let routes = Arc::new(ViewerReadyRoutes::default());
    let owner = Arc::new(ConnectionViewerReady::default());
    let other = Arc::new(ConnectionViewerReady::default());
    let signal = Arc::new(SessionChangeSignal::default());
    owner.bind(&signal);
    let observed = signal.wake_revision();
    let route = routes.route(attachment(1), Arc::clone(&owner), ViewerDelivery::Hinted);
    let _other_route = routes.route(attachment(2), Arc::clone(&other), ViewerDelivery::Hinted);

    routes.deliver(attachment(1));
    routes.deliver(attachment(1));
    // An observation viewer has no route; its hints go nowhere.
    routes.deliver(attachment(3));

    assert_ne!(signal.wake_revision(), observed);
    assert_eq!(owner.take(), [viewer(1)]);
    assert!(other.take().is_empty());

    drop(route);
    routes.deliver(attachment(1));
    assert!(owner.take().is_empty());
}

/// A record of `kind` as a Worker pushes it, in whichever encoding its kind takes.
fn record(kind: u16) -> Vec<u8> {
    use orchbee_terminal_protocol::PayloadEncoding;
    [PayloadEncoding::ControlJson, PayloadEncoding::TerminalFrame]
        .into_iter()
        .find_map(|payload_encoding| {
            orchbee_terminal_protocol::encode_transport_envelope(
                &orchbee_terminal_protocol::Envelope {
                    correlation_id: None,
                    host_epoch: None,
                    kind,
                    optional_message: false,
                    payload: b"{}",
                    payload_encoding,
                    protocol: orchbee_terminal_protocol::CURRENT_PROTOCOL_VERSION,
                    role: orchbee_terminal_protocol::MessageRole::Event,
                },
            )
            .ok()
        })
        .unwrap()
}

/// A pushed viewer's mailbox holds the one record outside its Worker until its Client polls, and a
/// failure of the Server's own request for it comes before anything else.
#[test]
fn a_pushed_viewer_holds_one_record_and_answers_a_failure_first() {
    let routes = Arc::new(ViewerReadyRoutes::default());
    let owner = Arc::new(ConnectionViewerReady::default());
    let route = routes.route(attachment(1), Arc::clone(&owner), ViewerDelivery::Pushed);
    let mailbox = Arc::clone(route.pushed().unwrap());
    assert_eq!(mailbox.poll(), PushedPoll::Empty);

    routes.push(attachment(1), record(41));
    assert_eq!(owner.take(), [viewer(1)]);
    assert_eq!(mailbox.poll(), PushedPoll::Record(record(41)));
    assert_eq!(mailbox.poll(), PushedPoll::Empty);

    // A hinted pushed viewer is closed or moved, so its next Poll asks the Worker, once.
    routes.deliver(attachment(1));
    assert_eq!(owner.take(), [viewer(1)]);
    assert_eq!(mailbox.poll(), PushedPoll::Forward);
    assert_eq!(mailbox.poll(), PushedPoll::Empty);
    // A Poll that carried it went unanswered as busy: the Client sends it again by itself.
    mailbox.restore_forward();
    assert!(owner.take().is_empty());
    assert_eq!(mailbox.poll(), PushedPoll::Forward);

    // A pause drops a record of the frame slot, never an event.
    routes.push(attachment(1), record(49));
    mailbox.drop_slot_record();
    assert_eq!(mailbox.poll(), PushedPoll::Empty);
    routes.push(attachment(1), record(53));
    mailbox.drop_slot_record();
    assert_eq!(mailbox.poll(), PushedPoll::Record(record(53)));

    // A second record before the first was polled leaves the viewer's state unknown.
    routes.push(attachment(1), record(41));
    routes.push(attachment(1), record(42));
    mailbox.fail(PushedFailure::HostRejected);
    assert_eq!(mailbox.poll(), PushedPoll::Failed(PushedFailure::Lost));
    assert_eq!(mailbox.take_failure(), None);

    drop(route);
    owner.take();
    routes.push(attachment(1), record(41));
    assert!(owner.take().is_empty());
}
