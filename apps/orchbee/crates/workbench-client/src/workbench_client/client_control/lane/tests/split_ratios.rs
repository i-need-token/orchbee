use super::*;
use orchbee_workbench_protocol::*;

#[test]
fn pending_mutation_does_not_block_a_view_update_on_the_same_carrier() {
    use crate::local_client::test_support::multiplex_peer::{admit, read_open, respond};
    let (started, mutation) = mpsc::sync_channel(1);
    let (updated, update) = mpsc::sync_channel(1);
    let server = FakeServer::start(move |mut stream| {
        admit(&mut stream, 1)?;
        let mut pending_mutation = false;
        let mut initial_view_revision = None;
        loop {
            let open = match read_open(&mut stream) {
                Ok(open) => open,
                // The lane closes without reading what it no longer needs, such as the last view's
                // answer; Linux reports such a close as a reset rather than end of file.
                Err(error)
                    if matches!(
                        error.kind(),
                        io::ErrorKind::UnexpectedEof | io::ErrorKind::ConnectionReset
                    ) =>
                {
                    return Ok(());
                }
                Err(error) => return Err(error),
            };
            match read_workbench_request(&mut io::Cursor::new(&open.request)).unwrap() {
                WorkbenchRequest::SnapshotRead(_) => {
                    assert_eq!(
                        open.mode,
                        orchbee_workbench_protocol::StreamMode::Invalidations
                    );
                }
                WorkbenchRequest::Command(command) => {
                    assert!(matches!(
                        command.action,
                        WorkbenchAction::SplitRatioSet { .. }
                    ));
                    pending_mutation = true;
                    started.send(()).unwrap();
                }
                WorkbenchRequest::ClientView(request) => {
                    let ClientViewAction::Synchronize {
                        heartbeat,
                        view_revision,
                        view,
                        ..
                    } = request.action
                    else {
                        panic!()
                    };
                    let initial_revision =
                        *initial_view_revision.get_or_insert(view_revision.value());
                    respond(
                        &mut stream,
                        &open,
                        &WorkbenchResponse::ClientView(WorkbenchClientViewResult {
                            protocol_version: ProtocolVersion,
                            request_id: request.request_id,
                            session_id: request.session_id,
                            outcome: ClientViewOutcome::Synchronized {
                                control: None,
                                client: Box::new(ClientViewRecord {
                                    client_id: WorkbenchClientId::parse(&format!("{:032x}", 1))
                                        .unwrap(),
                                    heartbeat,
                                    view_revision,
                                    view: *view,
                                    availability: ClientViewAvailability::Current,
                                    client_kind: None,
                                    unsaved_contents: None,
                                }),
                            },
                        }),
                        1,
                    )?;
                    if pending_mutation
                        && view_revision.value() == initial_revision.checked_add(1).unwrap()
                    {
                        updated.try_send(()).ok();
                    }
                }
                _ => panic!("only control and mutation streams"),
            }
        }
    })
    .unwrap();
    let client = LocalClient::connect(server.endpoint())
        .unwrap()
        .into_multiplexed()
        .unwrap();
    let outcome = test_support::pending_mutation_does_not_block_a_view_update_on_the_same_carrier(
        &NativeLaneOrigin::new(client.origin(), client.operation_clock()),
        &mutation,
        &update,
    );
    drop(client);
    if let Err(missing) = outcome {
        panic!("{missing}; peer: {:?}", server.finish());
    }
    server.finish().unwrap();
}
