use super::super::*;
use super::*;
use crate::local_client::test_support::server::{FakeServer, adjustable_operation_clock};
use orchbee_client_server_protocol::{
    ClientMessage, ControllerId, HostTerminalId, ServerMessage, TerminalControlResult,
    TerminalViewerResult, ViewerId, read_client_message, write_server_message,
};
use orchbee_local_client_protocol::{LocalClientMessage, read_message, write_message};
use orchbee_tui::independent_popup::test_support::{self, TestResult, id};
use orchbee_workbench_protocol::{
    PluginFailure, PluginResult, WorkbenchRequest, WorkbenchResponse, read_workbench_request,
    write_workbench_response,
};
use std::io::{self, Read};
use std::{
    rc::Rc,
    sync::{atomic::AtomicU64, mpsc},
};

const FRAME: &[u8] =
    include_bytes!("../../../../../../../schemas/terminal/v1/fixtures/ghostty-surface.bin");
/// The native run over one Client Connection origin, on a clock that only the Server's half moves.
struct Native(LocalClientOrigin, Arc<AtomicU64>);
impl PopupOrigin for Native {
    fn popup_run(&self, launch: PopupLaunch) -> io::Result<Box<dyn PopupRun>> {
        let clock = adjustable_operation_clock(Arc::clone(&self.1));
        Ok(Box::new(Run::spawn(self.0.clone(), clock, launch)?))
    }
}
fn admit(stream: &mut LocalStream) -> io::Result<()> {
    crate::local_client::test_support::handshake::answer_offer(stream)?;
    assert!(matches!(
        read_message(stream).map_err(io::Error::other)?,
        LocalClientMessage::ClientHello
    ));
    write_message(
        stream,
        &LocalClientMessage::ClientAccepted {
            generation: NonZeroU64::MIN,
        },
    )
    .map_err(io::Error::other)
}
fn plugin_reply(
    stream: &mut LocalStream,
    request: PluginRequest,
    outcome: PluginOutcome,
) -> io::Result<()> {
    write_workbench_response(
        stream,
        &WorkbenchResponse::Plugin(PluginResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome,
        }),
    )
    .map_err(io::Error::other)
}
#[test]
fn popup_lane_projects_inputs_resizes_and_waits_for_known_disposal() -> TestResult {
    let frame = orchbee_terminal_protocol::decode_terminal_text_frame(FRAME)?;
    let route = orchbee_terminal_protocol::inspect_terminal_frame_route(FRAME)?;
    let geometry = Geometry::new(
        frame.geometry.columns,
        frame.geometry.rows,
        frame.geometry.cell_pixel_width,
        frame.geometry.cell_pixel_height,
    )?;
    let (sent, received) = mpsc::channel();
    let server = FakeServer::start_connections(2, move |index, mut stream| {
        admit(&mut stream)?;
        if index == 0 {
            return Ok(());
        }
        let WorkbenchRequest::Plugin(request) =
            read_workbench_request(&mut stream).map_err(io::Error::other)?
        else {
            panic!("popup open")
        };
        assert!(
            matches!(&request.action, PluginAction::PopupOpen { popup_id, geometry: g, .. }
            if popup_id.as_str() == id(10) && g.columns() == geometry.columns() && g.rows() == geometry.rows())
        );
        plugin_reply(
            &mut stream,
            request,
            PluginOutcome::PopupOpened {
                popup_id: WorkbenchRequestId::parse(&id(10)).unwrap(),
                title: "Trusted dashboard".into(),
            },
        )?;
        let mut current = geometry;
        let mut first = true;
        let mut sequence = 1u64;
        let mut inputs = Vec::new();
        loop {
            let message = read_client_message(&mut stream).map_err(io::Error::other)?;
            let response = match message {
                ClientMessage::TerminalViewer(request) => {
                    let outcome = match request.action() {
                        TerminalViewerAction::Attach {
                            terminal_create_request_id,
                        } => {
                            assert_eq!(terminal_create_request_id.as_str(), id(10));
                            TerminalViewerOutcome::Attached {
                                creation_id: orchbee_client_server_protocol::HostCreationId::parse(
                                    &"c".repeat(32),
                                )
                                .unwrap(),
                                attachment_id: ViewerId::parse(&route.attachment_id.to_text())
                                    .unwrap(),
                                host_epoch: orchbee_client_server_protocol::HostEpoch::parse(
                                    &route.host_epoch.to_text(),
                                )
                                .unwrap(),
                                host_terminal_id: HostTerminalId::parse(&id(30)).unwrap(),
                            }
                        }
                        TerminalViewerAction::Poll { .. } if first => {
                            first = false;
                            let mut frame = FRAME.to_vec();
                            frame[48..56].copy_from_slice(&sequence.to_le_bytes());
                            frame[56..64].copy_from_slice(&u64::MAX.to_le_bytes());
                            frame[64..72].copy_from_slice(&sequence.to_le_bytes());
                            frame[136..138]
                                .copy_from_slice(&current.cell_pixel_width().to_le_bytes());
                            frame[138..140]
                                .copy_from_slice(&current.cell_pixel_height().to_le_bytes());
                            let bytes = orchbee_terminal_protocol::encode_transport_envelope(
                                &orchbee_terminal_protocol::Envelope {
                                    protocol: orchbee_terminal_protocol::CURRENT_PROTOCOL_VERSION,
                                    role: orchbee_terminal_protocol::MessageRole::Event,
                                    kind: 41,
                                    payload_encoding:
                                        orchbee_terminal_protocol::PayloadEncoding::TerminalFrame,
                                    host_epoch: Some(route.host_epoch),
                                    correlation_id: None,
                                    optional_message: false,
                                    payload: &frame,
                                },
                            )
                            .map_err(io::Error::other)?;
                            TerminalViewerOutcome::Record(bytes)
                        }
                        TerminalViewerAction::Poll { .. } => TerminalViewerOutcome::Empty {},
                        TerminalViewerAction::FrameApplied { .. } => {
                            TerminalViewerOutcome::FeedbackAccepted {}
                        }
                        TerminalViewerAction::Detach { .. } => {
                            assert_eq!(
                                inputs,
                                [
                                    b"\x1b".to_vec(),
                                    b"\x02q".to_vec(),
                                    b"hello\nworld".to_vec()
                                ]
                            );
                            let response =
                                ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                                    request.request_id().clone(),
                                    TerminalViewerOutcome::Detached {},
                                ));
                            write_server_message(&mut stream, &response)
                                .map_err(io::Error::other)?;
                            break;
                        }
                        other => panic!("unexpected popup viewer: {other:?}"),
                    };
                    ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                        request.request_id().clone(),
                        outcome,
                    ))
                }
                ClientMessage::TerminalControl(request) => {
                    let outcome = match request.action() {
                        TerminalControlAction::Acquire { .. } => TerminalControlOutcome::Acquired {
                            controller_id: ControllerId::parse(&id(20)).unwrap(),
                        },
                        TerminalControlAction::Input { bytes, .. } => {
                            inputs.push(bytes.as_bytes().to_vec());
                            TerminalControlOutcome::InputAccepted {}
                        }
                        TerminalControlAction::Paste { content, .. } => {
                            inputs.push(content.as_bytes().to_vec());
                            sent.send(current).unwrap();
                            TerminalControlOutcome::Pasted {
                                accepted_bytes:
                                    orchbee_client_server_protocol::PasteAcceptedBytes::new(
                                        u32::try_from(content.as_bytes().len()).unwrap(),
                                    )
                                    .unwrap(),
                            }
                        }
                        TerminalControlAction::Resize { geometry, .. } => {
                            current = *geometry;
                            first = true;
                            sequence += 1;
                            sent.send(current).unwrap();
                            TerminalControlOutcome::Resized { geometry: current }
                        }
                        other => panic!("unexpected popup control: {other:?}"),
                    };
                    ServerMessage::TerminalControlResult(TerminalControlResult::new(
                        request.request_id().clone(),
                        outcome,
                    ))
                }
                other => panic!("canonical creation is forbidden in popup lane: {other:?}"),
            };
            write_server_message(&mut stream, &response).map_err(io::Error::other)?;
        }
        let WorkbenchRequest::Plugin(request) =
            read_workbench_request(&mut stream).map_err(io::Error::other)?
        else {
            panic!("popup close")
        };
        assert!(matches!(request.action, PluginAction::PopupClose { .. }));
        plugin_reply(
            &mut stream,
            request,
            PluginOutcome::PopupClosing {
                popup_id: WorkbenchRequestId::parse(&id(10)).unwrap(),
            },
        )?;
        for done in [false, true] {
            let WorkbenchRequest::Plugin(request) =
                read_workbench_request(&mut stream).map_err(io::Error::other)?
            else {
                panic!("popup close observation")
            };
            assert!(matches!(request.action, PluginAction::PopupRead { .. }));
            plugin_reply(
                &mut stream,
                request,
                if done {
                    PluginOutcome::PopupClosed {
                        popup_id: WorkbenchRequestId::parse(&id(10)).unwrap(),
                    }
                } else {
                    PluginOutcome::PopupState {
                        popup_id: WorkbenchRequestId::parse(&id(10)).unwrap(),
                        settled: true,
                    }
                },
            )?;
        }
        assert_eq!(stream.read(&mut [0; 1])?, 0);
        Ok(())
    })?;
    let client = LocalClient::connect(server.endpoint())?;
    let origin = client.origin();
    drop(client);
    test_support::popup_lane_projects_inputs_resizes_and_waits_for_known_disposal(
        Rc::new(Native(origin, Arc::default())),
        geometry,
        &received,
    )?;
    server.finish()?;
    Ok(())
}

#[test]
fn popup_shutdown_interrupts_open_without_replay_and_known_refusal_allows_retry() -> TestResult {
    for refuse in [false, true] {
        let (sent, received) = mpsc::channel();
        let server = FakeServer::start_connections(2, move |index, mut stream| {
            admit(&mut stream)?;
            if index == 0 {
                return Ok(());
            }
            let WorkbenchRequest::Plugin(request) =
                read_workbench_request(&mut stream).map_err(io::Error::other)?
            else {
                panic!("popup open")
            };
            assert!(matches!(request.action, PluginAction::PopupOpen { .. }));
            sent.send(()).unwrap();
            if refuse {
                plugin_reply(
                    &mut stream,
                    request,
                    PluginOutcome::Failed {
                        reason: PluginFailure::Disabled,
                    },
                )?;
            }
            assert_eq!(stream.read(&mut [0; 1])?, 0);
            Ok(())
        })?;
        let client = LocalClient::connect(server.endpoint())?;
        let origin = client.origin();
        drop(client);
        test_support::popup_shutdown_interrupts_open_without_replay_and_known_refusal_allows_retry(
            Rc::new(Native(origin, Arc::default())),
            &received,
            refuse,
        )?;
        server.finish()?;
    }
    Ok(())
}

/// The Server looks at one terminal at a time for its whole Session, so it answers some reads of a
/// popup's state as busy or unfinished. Such an answer says nothing about the popup.
#[test]
fn a_state_read_the_server_cannot_make_ends_neither_the_popup_nor_its_close() -> TestResult {
    let elapsed = Arc::new(AtomicU64::new(0));
    let seconds = Arc::clone(&elapsed);
    let (sent, received) = mpsc::channel();
    let server = FakeServer::start_connections(2, move |index, mut stream| {
        admit(&mut stream)?;
        if index == 0 {
            return Ok(());
        }
        let popup_id = WorkbenchRequestId::parse(&id(10)).unwrap();
        let answer = |stream: &mut LocalStream, outcome| {
            let WorkbenchRequest::Plugin(request) =
                read_workbench_request(stream).map_err(io::Error::other)?
            else {
                panic!("popup request")
            };
            let action = request.action.clone();
            plugin_reply(stream, request, outcome).map(|()| action)
        };
        let opened = PluginOutcome::PopupOpened {
            popup_id: popup_id.clone(),
            title: "Dashboard".into(),
        };
        assert!(matches!(
            answer(&mut stream, opened)?,
            PluginAction::PopupOpen { .. }
        ));
        let mut unread = vec![
            PluginFailure::PhysicalUnknown,
            PluginFailure::Unavailable,
            PluginFailure::Busy,
        ];
        let mut attached = true;
        while attached {
            let mut refused = None;
            let response = match read_client_message(&mut stream).map_err(io::Error::other)? {
                ClientMessage::TerminalControl(request) => {
                    ServerMessage::TerminalControlResult(TerminalControlResult::new(
                        request.request_id().clone(),
                        TerminalControlOutcome::Acquired {
                            controller_id: ControllerId::parse(&id(20)).unwrap(),
                        },
                    ))
                }
                ClientMessage::TerminalViewer(request) => {
                    let outcome = match request.action() {
                        TerminalViewerAction::Attach { .. } => TerminalViewerOutcome::Attached {
                            creation_id: orchbee_client_server_protocol::HostCreationId::parse(
                                &id(21),
                            )
                            .unwrap(),
                            attachment_id: ViewerId::parse(&id(22)).unwrap(),
                            host_epoch: orchbee_client_server_protocol::HostEpoch::parse(&id(23))
                                .unwrap(),
                            host_terminal_id: HostTerminalId::parse(&id(24)).unwrap(),
                        },
                        TerminalViewerAction::Poll { .. } => {
                            refused = unread.pop();
                            if refused.is_some() {
                                // A second passes, so the run reads the popup's state next.
                                seconds.fetch_add(1000, Ordering::AcqRel);
                            } else {
                                let _closing = sent.send(());
                            }
                            TerminalViewerOutcome::Empty {}
                        }
                        TerminalViewerAction::Detach { .. } => {
                            attached = false;
                            TerminalViewerOutcome::Detached {}
                        }
                        other => panic!("unexpected popup viewer: {other:?}"),
                    };
                    ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                        request.request_id().clone(),
                        outcome,
                    ))
                }
                other => panic!("unexpected popup message: {other:?}"),
            };
            write_server_message(&mut stream, &response).map_err(io::Error::other)?;
            if let Some(reason) = refused {
                assert!(matches!(
                    answer(&mut stream, PluginOutcome::Failed { reason })?,
                    PluginAction::PopupRead { .. }
                ));
            }
        }
        let closing = PluginOutcome::PopupClosing {
            popup_id: popup_id.clone(),
        };
        assert!(matches!(
            answer(&mut stream, closing)?,
            PluginAction::PopupClose { .. }
        ));
        let reason = PluginFailure::Busy;
        for outcome in [
            PluginOutcome::Failed { reason },
            PluginOutcome::PopupClosed { popup_id },
        ] {
            assert!(matches!(
                answer(&mut stream, outcome)?,
                PluginAction::PopupRead { .. }
            ));
        }
        assert_eq!(stream.read(&mut [0; 1])?, 0);
        Ok(())
    })?;
    let client = LocalClient::connect(server.endpoint())?;
    let origin = client.origin();
    drop(client);
    test_support::popup_outlasts_state_reads_the_server_cannot_make(
        Rc::new(Native(origin, elapsed)),
        &received,
    )?;
    server.finish()?;
    Ok(())
}
