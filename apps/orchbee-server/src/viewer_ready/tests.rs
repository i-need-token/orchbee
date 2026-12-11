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

/// A pushed viewer's mailbox holds the records outside its Worker until its Client can take them,
/// in the order they came, and a failure of the Server's own request for it comes before anything
/// else.
#[test]
fn a_pushed_viewer_hands_over_its_records_in_order_once_its_client_can_take_them() {
    const FREE: ClientProjection = ClientProjection {
        holds_frame: false,
        needs_snapshot: false,
    };
    const HOLDING: ClientProjection = ClientProjection {
        holds_frame: true,
        needs_snapshot: false,
    };
    const RESET: ClientProjection = ClientProjection {
        holds_frame: false,
        needs_snapshot: true,
    };
    let routes = Arc::new(ViewerReadyRoutes::default());
    let owner = Arc::new(ConnectionViewerReady::default());
    let route = routes.route(attachment(1), Arc::clone(&owner), ViewerDelivery::Pushed);
    let mailbox = Arc::clone(route.pushed().unwrap());
    assert_eq!(mailbox.poll(FREE), PushedPoll::Empty);

    // The frame behind one the Client holds waits for that frame's feedback, and so does what came
    // after it; an event ahead of it does not wait.
    routes.push(attachment(1), record(41));
    routes.push(attachment(1), record(53));
    assert_eq!(owner.take(), [viewer(1)]);
    assert_eq!(mailbox.poll(FREE), PushedPoll::Record(record(41)));
    assert_eq!(mailbox.poll(HOLDING), PushedPoll::Record(record(53)));
    routes.push(attachment(1), record(42));
    routes.push(attachment(1), record(53));
    assert_eq!(mailbox.poll(HOLDING), PushedPoll::Empty);
    owner.take();
    mailbox.feedback_taken();
    assert_eq!(owner.take(), [viewer(1)]);
    assert_eq!(mailbox.poll(FREE), PushedPoll::Record(record(42)));
    assert_eq!(mailbox.poll(HOLDING), PushedPoll::Record(record(53)));
    mailbox.feedback_taken();
    assert!(owner.take().is_empty(), "nothing waited for that feedback");

    // Once the Client asks for a snapshot, a delta that went out before it can never apply.
    routes.push(attachment(1), record(42));
    routes.push(attachment(1), record(41));
    assert_eq!(mailbox.poll(RESET), PushedPoll::Record(record(41)));
    routes.push(attachment(1), record(42));
    assert_eq!(mailbox.poll(RESET), PushedPoll::Empty);

    // A hinted pushed viewer is closed or moved, so its next Poll asks the Worker, once, after
    // the records that came before.
    routes.push(attachment(1), record(53));
    routes.deliver(attachment(1));
    assert_eq!(mailbox.poll(FREE), PushedPoll::Record(record(53)));
    assert_eq!(mailbox.poll(FREE), PushedPoll::Forward);
    assert_eq!(mailbox.poll(FREE), PushedPoll::Empty);
    // A Poll that carried it went unanswered as busy: the Client sends it again by itself.
    owner.take();
    mailbox.restore_forward();
    assert!(owner.take().is_empty());
    assert_eq!(mailbox.poll(FREE), PushedPoll::Forward);

    // A pause drops the records of the frame slot, never an event.
    routes.push(attachment(1), record(49));
    routes.push(attachment(1), record(53));
    mailbox.drop_slot_records();
    assert_eq!(mailbox.poll(HOLDING), PushedPoll::Record(record(53)));
    assert_eq!(mailbox.poll(FREE), PushedPoll::Empty);

    // The mailbox takes what the Worker may keep outside, its frames ahead and one record more; a
    // record past that leaves the viewer's state unknown.
    for _ in 0..=PUSHED_FRAMES_AHEAD {
        routes.push(attachment(1), record(42));
    }
    assert_eq!(mailbox.take_failure(), None);
    routes.push(attachment(1), record(53));
    mailbox.fail(PushedFailure::HostRejected);
    assert_eq!(mailbox.poll(FREE), PushedPoll::Failed(PushedFailure::Lost));
    assert_eq!(mailbox.take_failure(), None);

    drop(route);
    owner.take();
    routes.push(attachment(1), record(41));
    assert!(owner.take().is_empty());
}

/// Two records of any size fit what a Worker keeps outside, a large frame ahead and the record
/// holding the viewer's place; everything beside them is frames ahead, within their bytes.
#[test]
fn a_pushed_viewer_holds_frames_ahead_only_within_their_bytes() {
    let routes = Arc::new(ViewerReadyRoutes::default());
    let owner = Arc::new(ConnectionViewerReady::default());
    let route = routes.route(attachment(1), Arc::clone(&owner), ViewerDelivery::Pushed);
    let mailbox = Arc::clone(route.pushed().unwrap());
    let large = 4 * PUSHED_BYTES_AHEAD;
    routes.push(attachment(1), vec![0; large]);
    routes.push(attachment(1), vec![0; PUSHED_BYTES_AHEAD - 1]);
    routes.push(attachment(1), vec![0; large]);
    routes.push(attachment(1), vec![0; 1]);
    assert_eq!(mailbox.take_failure(), None);
    routes.push(attachment(1), vec![0; 1]);
    assert_eq!(mailbox.take_failure(), Some(PushedFailure::Lost));
}
