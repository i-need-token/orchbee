//! The Client's notification subscription over the native Workbench port and a Server's
//! multiplexed stream.

use crate::local_client::{
    LocalClient,
    test_support::{
        multiplex_peer::{admit, read_open, respond},
        server::FakeServer,
    },
};
use orchbee_tui::notifications::subscription::Subscription;
use orchbee_workbench_protocol::{
    Notification, NotificationAction, NotificationOutcome, NotificationResult, NotificationSound,
    ProtocolVersion, SessionId, WorkbenchRequest, WorkbenchResponse, read_workbench_request,
};
use std::{
    io::Cursor,
    sync::mpsc,
    time::{Duration, Instant},
};

#[test]
fn notification_subscription_uses_one_admission_and_cancels_its_stream() {
    let message = Notification::normalize(
        "ready",
        Some("done"),
        orchbee_workbench_protocol::NotificationPosition::BottomRight,
        NotificationSound::None,
    )
    .unwrap();
    let expected = message.clone();
    let (sent, ready) = mpsc::sync_channel(1);
    let (closed, cancelled) = mpsc::sync_channel(1);
    let server = FakeServer::start(move |mut peer| {
        admit(&mut peer, 1)?;
        let accepted = loop {
            let open = read_open(&mut peer)?;
            let WorkbenchRequest::Notification(request) =
                read_workbench_request(&mut Cursor::new(&open.request)).unwrap()
            else {
                panic!()
            };
            let accepting = request.action == NotificationAction::Listen { accepting: true };
            respond(
                &mut peer,
                &open,
                &WorkbenchResponse::Notification(NotificationResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    session_id: request.session_id,
                    outcome: NotificationOutcome::Listening {
                        notification: accepting.then(|| message.clone()),
                    },
                }),
                1,
            )?;
            if accepting {
                break open.id;
            }
        };
        sent.send(()).unwrap();
        loop {
            if let orchbee_workbench_protocol::MultiplexMessage::StreamClose { stream_id, .. } =
                orchbee_workbench_protocol::read_multiplex_message(&mut peer)?
                && stream_id == accepted
            {
                break;
            }
        }
        closed.send(()).unwrap();
        Ok(())
    })
    .unwrap();
    let client = LocalClient::connect(server.endpoint())
        .unwrap()
        .into_multiplexed()
        .unwrap();
    let mut listener = Subscription::spawn(
        crate::workbench_client::test_support::workbench_port(
            client.origin(),
            client.operation_clock(),
        ),
        SessionId::parse(&format!("{:032x}", 2)).unwrap(),
    )
    .unwrap();
    let mut delivered = listener.poll(true);
    ready.recv_timeout(Duration::from_secs(2)).unwrap();
    let deadline = Instant::now() + Duration::from_secs(2);
    while delivered.is_none() {
        delivered = listener.poll(true);
        assert!(Instant::now() < deadline);
        std::thread::yield_now();
    }
    assert_eq!(delivered, Some(expected));
    assert_eq!(listener.poll(true), None);
    listener.close();
    // Closing the carrier may discard a queued cancellation, so observe it first.
    cancelled.recv_timeout(Duration::from_secs(2)).unwrap();
    drop(client);
    server.finish().unwrap();
}
