use super::*;
use crate::local_client::{LocalClient, test_support::server::FakeServer};
use orchbee_tui::workbench_client::configuration;
use std::{rc::Rc, sync::mpsc};

#[test]
fn closing_watcher_cancels_only_its_pending_stream() {
    use crate::local_client::test_support::multiplex_peer::{admit, read_open};
    use orchbee_workbench_protocol::{MultiplexMessage, read_multiplex_message};
    let (opened, ready) = mpsc::sync_channel(1);
    let server = FakeServer::start(move |mut stream| {
        admit(&mut stream, 1)?;
        let open = read_open(&mut stream)?;
        opened.send(()).unwrap();
        loop {
            if let MultiplexMessage::StreamClose { stream_id, .. } =
                read_multiplex_message(&mut stream)?
            {
                assert_eq!(stream_id, open.id);
                break;
            }
        }
        Ok(())
    })
    .unwrap();
    let client = LocalClient::connect(server.endpoint())
        .unwrap()
        .into_multiplexed()
        .unwrap();
    configuration::test_support::closing_watcher_cancels_only_its_pending_stream(
        Rc::new(NativeLaneOrigin::new(
            client.origin(),
            client.operation_clock(),
        )),
        crate::local_client::tui_clock(&client.operation_clock()),
        &ready,
    );
    // Keep the carrier alive until the peer observes this stream's cancellation.
    server.finish().unwrap();
    drop(client);
}

mod window_title;
