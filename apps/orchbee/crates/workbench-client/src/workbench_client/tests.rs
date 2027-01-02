mod close_interaction;
mod close_recovery;
mod close_retirement;
mod rename_interaction;
mod request_scoped_unknown;
mod retired_membership;
mod retirement_redraw;
use super::test_support::*;
use super::ui::test_support::{tab_create, tab_move, workspace_startup};
use super::*;
use crate::client_view::ClientAction;
use crate::local_client::test_support::multiplex_peer::Peer as UnixStream;
use crate::terminal_input::TerminalInputPort;
use crate::{local_client::test_support::server::FakeServer, localization::Locale};
use orchbee_client_server_protocol::{
    ClientMessage, RequestId, ServerMessage, TerminalControlAction, TerminalControlOutcome,
    TerminalControlResult, TerminalViewerAction, TerminalViewerOutcome, TerminalViewerResult,
    read_client_message, write_server_message,
};
use orchbee_workbench_protocol::{
    PanelNode, ProtocolVersion, TerminalId, TerminalPresentationId, WorkbenchAction,
    WorkbenchCommandOutcome, WorkbenchCommandResult, WorkbenchPanelId, WorkbenchPublicationOutcome,
    WorkbenchPublicationResult, WorkbenchRequest, WorkbenchResponse, WorkbenchRevision,
    WorkbenchSnapshotOutcome, WorkbenchSnapshotResult, WorkbenchTabId, WorkbenchTerminalContextId,
    read_workbench_request, write_workbench_response,
};
use std::io::{Read, Write};
use std::thread;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU8, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};

/// Reads the next OBWP request, transparently answering `publication.read` probes with `current`
/// so scripted expectations only observe logical requests.
fn read_workbench_request_absorbing_probes(
    stream: &mut UnixStream,
) -> io::Result<WorkbenchRequest> {
    loop {
        let request = read_workbench_request(&mut *stream).map_err(io::Error::other)?;
        if let WorkbenchRequest::PublicationRead(intent) = request {
            write_workbench_response(
                stream,
                &WorkbenchResponse::Publication(WorkbenchPublicationResult {
                    protocol_version: ProtocolVersion,
                    request_id: intent.request_id,
                    outcome: WorkbenchPublicationOutcome::Current {
                        revision: intent.known_revision,
                    },
                }),
            )
            .map_err(io::Error::other)?;
            continue;
        }
        return Ok(request);
    }
}

/// Answers whichever Workbench read the Client issued: a `snapshot.read` gets the outcome
/// verbatim, while a `publication.read` is served through `publication_outcome_for`.
fn respond_with_read(
    stream: &mut UnixStream,
    outcome: WorkbenchSnapshotOutcome,
) -> io::Result<String> {
    match read_workbench_request(stream).map_err(io::Error::other)? {
        WorkbenchRequest::SnapshotRead(request) => {
            let request_id = request.request_id.as_str().to_owned();
            write_workbench_response(
                stream,
                &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    outcome,
                }),
            )
            .map_err(io::Error::other)?;
            Ok(request_id)
        }
        WorkbenchRequest::PublicationRead(request) => {
            let request_id = request.request_id.as_str().to_owned();
            write_workbench_response(
                stream,
                &WorkbenchResponse::Publication(WorkbenchPublicationResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    outcome: publication_outcome_for(outcome, request.known_revision),
                }),
            )
            .map_err(io::Error::other)?;
            Ok(request_id)
        }
        _ => Err(io::Error::other("expected a Workbench read request")),
    }
}

fn attach_binding(stream: &mut UnixStream) -> io::Result<()> {
    let ClientMessage::TerminalViewer(request) =
        read_client_message(stream).map_err(io::Error::other)?
    else {
        return Err(io::Error::other("expected viewer"));
    };
    assert_eq!(
        request.action(),
        &TerminalViewerAction::AttachBinding {
            session_id: orchbee_client_server_protocol::SessionId::parse(SESSION_ID)
                .map_err(io::Error::other)?,
            worker_id: orchbee_client_server_protocol::WorkerId::parse(WORKER_ID)
                .map_err(io::Error::other)?,
            terminal_id: orchbee_client_server_protocol::TerminalId::parse(TERMINAL_ID)
                .map_err(io::Error::other)?,
        }
    );
    write_server_message(
        stream,
        &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
            request.request_id().clone(),
            binding_attach_outcome()?,
        )),
    )
    .map_err(io::Error::other)
}

#[test]
fn native_create_action_renders_before_feedback_and_captures_wire_intent() -> TestResult {
    let geometry = fixture_geometry()?;
    let (ordinary_poll_sent, ordinary_poll_seen) = mpsc::sync_channel(0);
    let (release_ordinary_poll, ordinary_poll_released) = mpsc::sync_channel(0);
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        serve_native_controlling_frame(&mut stream, geometry)?;
        accept_native_frame_feedback(&mut stream)?;

        let ClientMessage::TerminalViewer(poll) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected ordinary Poll"));
        };
        assert_eq!(poll.request_id().as_str(), native_identity(0x107));
        assert_eq!(
            poll.action(),
            &TerminalViewerAction::Poll {
                attachment_id: binding_viewer_id()?,
            }
        );
        ordinary_poll_sent.send(()).map_err(io::Error::other)?;
        ordinary_poll_released.recv().map_err(io::Error::other)?;
        write_server_message(
            &mut stream,
            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                poll.request_id().clone(),
                TerminalViewerOutcome::Empty {},
            )),
        )
        .map_err(io::Error::other)?;

        let WorkbenchRequest::Command(command) =
            read_workbench_request_absorbing_probes(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected tab.create"));
        };
        assert_eq!(command.protocol_version, ProtocolVersion);
        assert_eq!(command.request_id.as_str(), native_identity(0x108));
        assert_eq!(command.session_id.as_str(), SESSION_ID);
        assert_eq!(command.expected_revision, WorkbenchRevision::new(1));
        let WorkbenchAction::TabCreate {
            terminal_context_id,
            label,
            geometry: requested,
            launch: None,
            ..
        } = &command.action
        else {
            return Err(io::Error::other("expected tab.create action"));
        };
        assert_eq!(terminal_context_id.as_str(), ID);
        assert_eq!(label.as_str(), "2");
        assert_eq!(requested.columns(), geometry.columns());
        assert_eq!(requested.rows(), geometry.rows());
        assert_eq!(requested.cell_pixel_width(), geometry.cell_pixel_width());
        assert_eq!(requested.cell_pixel_height(), geometry.cell_pixel_height());
        write_workbench_response(
            &mut stream,
            &WorkbenchResponse::Command(WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: command.request_id,
                outcome: WorkbenchCommandOutcome::Denied {},
            }),
        )
        .map_err(io::Error::other)?;

        loop {
            match read_client_message(&mut stream) {
                Ok(ClientMessage::TerminalViewer(request))
                    if matches!(
                        request.action(),
                        TerminalViewerAction::Poll { attachment_id }
                            if attachment_id == &binding_viewer_id()?
                    ) =>
                {
                    write_server_message(
                        &mut stream,
                        &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                            request.request_id().clone(),
                            TerminalViewerOutcome::Empty {},
                        )),
                    )
                    .map_err(io::Error::other)?;
                }
                Err(_) => return Ok(()),
                Ok(_) => return Err(io::Error::other("unexpected post-Create request")),
            }
        }
    })?;
    let mut client = LocalClient::connect(server.endpoint())?;
    client.set_submission_deadline(Some(Instant::now() + Duration::from_secs(5)));
    let (mut workbench_client, _mailbox) = workbench_client_with_identity(client, geometry)?;
    tab_create::native_create_action_renders_before_feedback_and_captures_wire_intent(
        &mut workbench_client,
        &ordinary_poll_seen,
        &release_ordinary_poll,
    )?;
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

/// Raw `Ctrl+B >` and `Ctrl+B <` bytes through the real dispatcher: each key sends the menu's Tab
/// configuration for the current Tab and lands what the Server's own rule makes of it, on the
/// viewer it already had. `>` beside a group joins the group in place, which no order-only move
/// expresses; `<` from the first place wraps to the end and leaves the group.
#[test]
fn move_tab_keys_send_the_menu_configuration_and_land_its_result() -> TestResult {
    use orchbee_workbench_protocol::{
        TabConfiguration, TabGroup, TabGroupColor, WorkbenchTabGroupId, WorkbenchTabMoveDirection,
        configure_tabs,
    };
    for (keys, direction, current_grouped) in [
        (b"\x02>".as_slice(), WorkbenchTabMoveDirection::Next, false),
        (b"\x02<".as_slice(), WorkbenchTabMoveDirection::Last, true),
    ] {
        let geometry = fixture_geometry()?;
        let teardown = Arc::new(AtomicBool::new(false));
        let server_teardown = Arc::clone(&teardown);
        let (poll_sent, poll_seen) = mpsc::sync_channel(0);
        let (release_poll, poll_released) = mpsc::sync_channel(0);
        let (input_sent, input_seen) = mpsc::sync_channel(1);
        let server = FakeServer::start(move |stream| {
            let mut stream = UnixStream::primary_lane(stream);
            let WorkbenchSnapshotOutcome::Available { mut snapshot } =
                available_snapshot(Some(binding()))
            else {
                unreachable!()
            };
            let mut second = snapshot.terminal_contexts[0].tabs[0].clone();
            second.tab_id = WorkbenchTabId::parse(CREATED_TAB_ID).map_err(io::Error::other)?;
            second.label = "second".into();
            let PanelNode::Panel(found_panel) = &mut second.root else {
                unreachable!()
            };
            let Some(found_terminal) = found_panel.content.terminal_mut() else {
                unreachable!()
            };
            let panel_id = &mut found_panel.panel_id;
            let primary_presentation = &mut found_terminal.primary_presentation;
            *panel_id = WorkbenchPanelId::parse(CREATED_PANEL_ID).map_err(io::Error::other)?;
            primary_presentation.presentation_id =
                TerminalPresentationId::parse(CREATED_PRESENTATION_ID).map_err(io::Error::other)?;
            primary_presentation.binding.as_mut().unwrap().terminal_id =
                TerminalId::parse(CREATED_TAB_ID).map_err(io::Error::other)?;
            let context = &mut snapshot.terminal_contexts[0];
            context.tabs.push(second);
            let group_id =
                WorkbenchTabGroupId::parse(CREATED_PANEL_ID).map_err(io::Error::other)?;
            context.groups.push(TabGroup {
                group_id: group_id.clone(),
                label: "Group".into(),
                color: TabGroupColor::Blue,
            });
            context.tabs[usize::from(!current_grouped)].group_id = Some(group_id);
            serve_native_controlling_frame_with_snapshot(
                &mut stream,
                geometry,
                WorkbenchSnapshotOutcome::Available {
                    snapshot: snapshot.clone(),
                },
            )?;
            accept_native_frame_feedback(&mut stream)?;
            let ClientMessage::TerminalViewer(poll) =
                read_client_message(&mut stream).map_err(io::Error::other)?
            else {
                return Err(io::Error::other("expected ordinary Poll"));
            };
            assert_eq!(
                poll.action(),
                &TerminalViewerAction::Poll {
                    attachment_id: binding_viewer_id()?,
                }
            );
            poll_sent.send(()).map_err(io::Error::other)?;
            poll_released.recv().map_err(io::Error::other)?;
            write_server_message(
                &mut stream,
                &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                    poll.request_id().clone(),
                    TerminalViewerOutcome::Empty {},
                )),
            )
            .map_err(io::Error::other)?;
            let WorkbenchRequest::Command(command) =
                read_workbench_request_absorbing_probes(&mut stream).map_err(io::Error::other)?
            else {
                return Err(io::Error::other("expected the Tab configuration"));
            };
            assert_eq!(command.expected_revision, WorkbenchRevision::new(1));
            let WorkbenchAction::TabsConfigure {
                terminal_context_id,
                operation,
            } = &command.action
            else {
                return Err(io::Error::other("a Move Tab key must send tabs.configure"));
            };
            assert_eq!(terminal_context_id.as_str(), ID);
            assert_eq!(
                operation,
                &TabConfiguration::MoveTab {
                    tab_id: WorkbenchTabId::parse(ID).map_err(io::Error::other)?,
                    direction,
                    adjacent_group_collapsed: false,
                }
            );
            let configured = configure_tabs(&snapshot.terminal_contexts[0], operation, None)
                .map_err(|reason| io::Error::other(format!("{reason:?}")))?
                .ok_or_else(|| io::Error::other("the key must change the Tabs"))?;
            write_workbench_response(
                &mut stream,
                &WorkbenchResponse::Command(WorkbenchCommandResult {
                    protocol_version: ProtocolVersion,
                    request_id: command.request_id,
                    outcome: WorkbenchCommandOutcome::TabsConfigured {
                        revision: WorkbenchRevision::new(2),
                        group_id: None,
                    },
                }),
            )
            .map_err(io::Error::other)?;
            snapshot.revision = WorkbenchRevision::new(2);
            snapshot.terminal_contexts[0] = configured;
            respond_with_read(
                &mut stream,
                WorkbenchSnapshotOutcome::Available {
                    snapshot: snapshot.clone(),
                },
            )?;
            loop {
                let mut magic = [0; 4];
                if stream.read_exact(&mut magic).is_err() {
                    return Ok(());
                }
                let mut request_reader = std::io::Cursor::new(magic).chain(&mut stream);
                if magic == *b"OBWP" {
                    // Poll-carried publication probes are served from the same latest snapshot.
                    let (request_id, known) = match read_workbench_request(&mut request_reader)
                        .map_err(io::Error::other)?
                    {
                        WorkbenchRequest::SnapshotRead(request) => (request.request_id, None),
                        WorkbenchRequest::PublicationRead(request) => {
                            (request.request_id, Some(request.known_revision))
                        }
                        _ => {
                            return Err(io::Error::other("one key must send one configuration"));
                        }
                    };
                    let outcome = WorkbenchSnapshotOutcome::Available {
                        snapshot: snapshot.clone(),
                    };
                    write_workbench_response(
                        &mut stream,
                        &match known {
                            Some(known) => {
                                WorkbenchResponse::Publication(WorkbenchPublicationResult {
                                    protocol_version: ProtocolVersion,
                                    request_id,
                                    outcome: publication_outcome_for(outcome, known),
                                })
                            }
                            None => WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                                protocol_version: ProtocolVersion,
                                request_id,
                                outcome,
                            }),
                        },
                    )
                    .map_err(io::Error::other)?;
                    continue;
                }
                assert_eq!(magic, *b"OBCS");
                match read_client_message(&mut request_reader) {
                    Ok(ClientMessage::TerminalViewer(request))
                        if matches!(
                            request.action(),
                            TerminalViewerAction::Poll { attachment_id }
                                if attachment_id == &binding_viewer_id()?
                        ) =>
                    {
                        let response = write_server_message(
                            &mut stream,
                            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                                request.request_id().clone(),
                                TerminalViewerOutcome::Empty {},
                            )),
                        );
                        match response {
                            Ok(()) => {}
                            Err(orchbee_client_server_protocol::WriteMessageError::Io(error))
                                if server_teardown.load(Ordering::SeqCst)
                                    && matches!(
                                        error.kind(),
                                        io::ErrorKind::BrokenPipe | io::ErrorKind::ConnectionReset
                                    ) =>
                            {
                                return Ok(());
                            }
                            Err(error) => return Err(io::Error::other(error)),
                        }
                    }
                    Ok(ClientMessage::TerminalControl(request)) => match request.action() {
                        TerminalControlAction::Input {
                            attachment_id,
                            bytes,
                            ..
                        } if attachment_id == &binding_viewer_id()? => {
                            assert_eq!(bytes.as_bytes(), b"still attached");
                            write_server_message(
                                &mut stream,
                                &ServerMessage::TerminalControlResult(TerminalControlResult::new(
                                    request.request_id().clone(),
                                    TerminalControlOutcome::InputAccepted {},
                                )),
                            )
                            .map_err(io::Error::other)?;
                            input_sent.send(()).map_err(io::Error::other)?;
                        }
                        _ => return Err(io::Error::other("unexpected attachment effect")),
                    },
                    Err(_) => return Ok(()),
                    Ok(_) => {
                        return Err(io::Error::other("a Tab move must keep the existing viewer"));
                    }
                }
            }
        })?;
        let (mut workbench_client, _) =
            workbench_client_with_identity(native_client(&server)?, geometry)?;
        tab_move::move_tab_keys_send_the_menu_configuration_and_land_its_result(
            &mut workbench_client,
            keys,
            current_grouped,
            &poll_seen,
            &release_poll,
            &input_seen,
        )?;
        teardown.store(true, Ordering::SeqCst);
        drop(workbench_client);
        server.finish()?;
    }
    Ok(())
}

/// Both legal same-tick orders at the taken forward-expiry boundary leave the taken expiry for the
/// worker's retirement. An unsynchronized `assert!(!session.tick())` oracle is not a correctness
/// boundary: `tick() == true` only reports that a UI state change happened — the worker-first
/// order retires inside the same tick — so both orders are driven and judged separately.
#[test]
fn native_ui_leaves_a_taken_forward_expiry_for_worker_retirement() -> TestResult {
    run_taken_forward_expiry(tab_create::taken_forward_expiry_ui_first)?;
    run_taken_forward_expiry(tab_create::taken_forward_expiry_worker_first)
}

/// Serves a native session whose Server denies the one Create, and runs `order`'s client half over
/// it.
fn run_taken_forward_expiry(
    order: impl FnOnce(
        &mut WorkbenchClient,
        &Arc<mailbox::CommandMailbox>,
        &AtomicBool,
        &mpsc::Receiver<()>,
        &mpsc::SyncSender<()>,
        &mpsc::Receiver<()>,
    ) -> TestResult,
) -> TestResult {
    let geometry = fixture_geometry()?;
    let (ordinary_poll_sent, ordinary_poll_seen) = mpsc::sync_channel(0);
    let (release_ordinary_poll, ordinary_poll_released) = mpsc::sync_channel(0);
    let (precommit_sent, precommit_written) = mpsc::sync_channel(0);
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        serve_native_controlling_frame(&mut stream, geometry)?;
        accept_native_frame_feedback(&mut stream)?;

        let ClientMessage::TerminalViewer(poll) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected ordinary Poll"));
        };
        ordinary_poll_sent.send(()).map_err(io::Error::other)?;
        ordinary_poll_released.recv().map_err(io::Error::other)?;
        write_server_message(
            &mut stream,
            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                poll.request_id().clone(),
                TerminalViewerOutcome::Empty {},
            )),
        )
        .map_err(io::Error::other)?;

        let WorkbenchRequest::Command(command) =
            read_workbench_request_absorbing_probes(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected tab.create"));
        };
        assert_eq!(command.request_id.as_str(), native_identity(0x108));
        assert!(matches!(command.action, WorkbenchAction::TabCreate { .. }));
        write_workbench_response(
            &mut stream,
            &WorkbenchResponse::Command(WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: command.request_id,
                outcome: WorkbenchCommandOutcome::Denied {},
            }),
        )
        .map_err(io::Error::other)?;
        precommit_sent.send(()).map_err(io::Error::other)?;
        let mut trailing = Vec::new();
        stream.read_to_end(&mut trailing)?;
        assert!(trailing.is_empty());
        Ok(())
    })?;
    let expired = Arc::new(AtomicBool::new(false));
    let mut client = crate::local_client::test_support::server::connect_with_checkpoint_clock(
        server.endpoint(),
        Arc::clone(&expired),
    )?;
    let clock = client.operation_clock();
    client.set_submission_deadline(Some(
        clock
            .now()
            .checked_add(Duration::from_secs(50))
            .ok_or("startup deadline")?,
    ));
    let (mut workbench_client, mailbox) = workbench_client_with_identity(client, geometry)?;
    order(
        &mut workbench_client,
        &mailbox,
        &expired,
        &ordinary_poll_seen,
        &release_ordinary_poll,
        &precommit_written,
    )?;
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

#[test]
fn native_worker_commit_survives_ui_deadline_retirement_and_join() -> TestResult {
    let geometry = fixture_geometry()?;
    let (ordinary_poll_sent, ordinary_poll_seen) = mpsc::sync_channel(0);
    let (release_ordinary_poll, ordinary_poll_released) = mpsc::sync_channel(0);
    let (commit_sent, commit_written) = mpsc::sync_channel(0);
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        serve_native_controlling_frame(&mut stream, geometry)?;
        accept_native_frame_feedback(&mut stream)?;

        let ClientMessage::TerminalViewer(poll) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected ordinary Poll"));
        };
        ordinary_poll_sent.send(()).map_err(io::Error::other)?;
        ordinary_poll_released.recv().map_err(io::Error::other)?;
        write_server_message(
            &mut stream,
            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                poll.request_id().clone(),
                TerminalViewerOutcome::Empty {},
            )),
        )
        .map_err(io::Error::other)?;

        let WorkbenchRequest::Command(command) =
            read_workbench_request_absorbing_probes(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected tab.create"));
        };
        assert_eq!(command.request_id.as_str(), native_identity(0x108));
        write_workbench_response(
            &mut stream,
            &WorkbenchResponse::Command(WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: command.request_id,
                outcome: WorkbenchCommandOutcome::TabCreatePending {
                    revision: WorkbenchRevision::new(2),
                    terminal_context_id: WorkbenchTerminalContextId::parse(ID)
                        .map_err(io::Error::other)?,
                    tab_id: WorkbenchTabId::parse(CREATED_TAB_ID).map_err(io::Error::other)?,
                    panel_id: WorkbenchPanelId::parse(CREATED_PANEL_ID)
                        .map_err(io::Error::other)?,
                    presentation_id: TerminalPresentationId::parse(CREATED_PRESENTATION_ID)
                        .map_err(io::Error::other)?,
                },
            }),
        )
        .map_err(io::Error::other)?;
        commit_sent.send(()).map_err(io::Error::other)?;
        let mut trailing = Vec::new();
        stream.read_to_end(&mut trailing)?;
        assert!(trailing.is_empty(), "expired commit must not start Detach");
        Ok(())
    })?;
    let clock_phase = Arc::new(AtomicU8::new(0));
    let mut client =
        crate::local_client::test_support::server::connect_with_next_ui_sample_expiry_clock(
            server.endpoint(),
            Arc::clone(&clock_phase),
        )?;
    let clock = client.operation_clock();
    client.set_submission_deadline(Some(
        clock
            .now()
            .checked_add(Duration::from_secs(50))
            .ok_or("startup deadline")?,
    ));
    let (mut workbench_client, mailbox) = workbench_client_with_identity(client, geometry)?;
    tab_create::native_worker_commit_survives_ui_deadline_retirement_and_join(
        &mut workbench_client,
        &mailbox,
        &clock_phase,
        &ordinary_poll_seen,
        &release_ordinary_poll,
        &commit_written,
    )?;
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

#[test]
fn semantic_create_retirement_finishes_before_the_tick_returns() -> TestResult {
    let geometry = fixture_geometry()?;
    let (ordinary_poll_sent, ordinary_poll_seen) = mpsc::sync_channel(0);
    let (release_ordinary_poll, ordinary_poll_released) = mpsc::sync_channel(0);
    let (snapshot_sent, snapshot_written) = mpsc::sync_channel(0);
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        serve_native_controlling_frame(&mut stream, geometry)?;
        accept_native_frame_feedback(&mut stream)?;

        let ClientMessage::TerminalViewer(poll) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected ordinary Poll"));
        };
        ordinary_poll_sent.send(()).map_err(io::Error::other)?;
        ordinary_poll_released.recv().map_err(io::Error::other)?;
        write_server_message(
            &mut stream,
            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                poll.request_id().clone(),
                TerminalViewerOutcome::Empty {},
            )),
        )
        .map_err(io::Error::other)?;

        let WorkbenchRequest::Command(command) =
            read_workbench_request_absorbing_probes(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected tab.create"));
        };
        write_workbench_response(
            &mut stream,
            &WorkbenchResponse::Command(WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: command.request_id,
                outcome: WorkbenchCommandOutcome::TabCreatePending {
                    revision: WorkbenchRevision::new(2),
                    terminal_context_id: WorkbenchTerminalContextId::parse(ID)
                        .map_err(io::Error::other)?,
                    tab_id: WorkbenchTabId::parse(CREATED_TAB_ID).map_err(io::Error::other)?,
                    panel_id: WorkbenchPanelId::parse(CREATED_PANEL_ID)
                        .map_err(io::Error::other)?,
                    presentation_id: TerminalPresentationId::parse(CREATED_PRESENTATION_ID)
                        .map_err(io::Error::other)?,
                },
            }),
        )
        .map_err(io::Error::other)?;

        respond_with_read(&mut stream, available_snapshot(Some(binding())))?;
        snapshot_sent.send(()).map_err(io::Error::other)?;
        let mut trailing = Vec::new();
        stream.read_to_end(&mut trailing)?;
        assert!(trailing.is_empty());
        Ok(())
    })?;
    let (mut workbench_client, mailbox) =
        workbench_client_with_identity(native_client(&server)?, geometry)?;
    tab_create::semantic_create_retirement_finishes_before_the_tick_returns(
        &mut workbench_client,
        &mailbox,
        geometry,
        &ordinary_poll_seen,
        &release_ordinary_poll,
        &snapshot_written,
    )?;
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

#[test]
fn closed_action_admission_preserves_a_worker_pending_commit() -> TestResult {
    let geometry = fixture_geometry()?;
    let (ordinary_poll_sent, ordinary_poll_seen) = mpsc::sync_channel(0);
    let (release_ordinary_poll, ordinary_poll_released) = mpsc::sync_channel(0);
    let (commit_sent, commit_written) = mpsc::sync_channel(0);
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        serve_native_controlling_frame(&mut stream, geometry)?;
        accept_native_frame_feedback(&mut stream)?;

        let ClientMessage::TerminalViewer(poll) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected ordinary Poll"));
        };
        ordinary_poll_sent.send(()).map_err(io::Error::other)?;
        ordinary_poll_released.recv().map_err(io::Error::other)?;
        write_server_message(
            &mut stream,
            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                poll.request_id().clone(),
                TerminalViewerOutcome::Empty {},
            )),
        )
        .map_err(io::Error::other)?;

        let WorkbenchRequest::Command(command) =
            read_workbench_request_absorbing_probes(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected tab.create"));
        };
        write_workbench_response(
            &mut stream,
            &WorkbenchResponse::Command(WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: command.request_id,
                outcome: WorkbenchCommandOutcome::TabCreatePending {
                    revision: WorkbenchRevision::new(2),
                    terminal_context_id: WorkbenchTerminalContextId::parse(ID)
                        .map_err(io::Error::other)?,
                    tab_id: WorkbenchTabId::parse(CREATED_TAB_ID).map_err(io::Error::other)?,
                    panel_id: WorkbenchPanelId::parse(CREATED_PANEL_ID)
                        .map_err(io::Error::other)?,
                    presentation_id: TerminalPresentationId::parse(CREATED_PRESENTATION_ID)
                        .map_err(io::Error::other)?,
                },
            }),
        )
        .map_err(io::Error::other)?;
        commit_sent.send(()).map_err(io::Error::other)?;
        let mut trailing = Vec::new();
        stream.read_to_end(&mut trailing)?;
        assert!(
            trailing.is_empty(),
            "closed admission must not start Detach"
        );
        Ok(())
    })?;
    let (mut workbench_client, mailbox) =
        workbench_client_with_identity(native_client(&server)?, geometry)?;
    tab_create::closed_action_admission_preserves_a_worker_pending_commit(
        &mut workbench_client,
        &mailbox,
        &ordinary_poll_seen,
        &release_ordinary_poll,
        &commit_written,
    )?;
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

#[test]
fn drop_interrupts_an_inflight_exchange_and_joins_its_owner() -> TestResult {
    let geometry = fixture_geometry()?;
    let (sent, received) = mpsc::sync_channel(1);
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        serve_native_controlling_frame(&mut stream, geometry)?;
        stream.answer_probes();
        accept_native_frame_feedback(&mut stream)?;
        let ClientMessage::TerminalViewer(poll) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected ordinary Poll"));
        };
        assert!(matches!(poll.action(), TerminalViewerAction::Poll { .. }));
        sent.send(()).map_err(io::Error::other)?;
        let mut bytes = Vec::new();
        stream.read_to_end(&mut bytes)?;
        assert!(bytes.is_empty());
        Ok(())
    })?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server)?, geometry)?;
    assert!(spin_with_draw(
        &mut workbench_client,
        |workbench_client| workbench_client.status() == TerminalStatus::Controlling
    ));
    received.recv_timeout(Duration::from_secs(1))?;
    let start = Instant::now();
    drop(workbench_client);
    assert!(start.elapsed() < Duration::from_secs(1));
    server.finish()?;
    Ok(())
}
#[test]
fn lost_input_result_retires_without_replaying_the_effect() -> TestResult {
    let geometry = fixture_geometry()?;
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        serve_native_controlling_frame(&mut stream, geometry)?;
        stream.answer_probes();
        accept_native_frame_feedback(&mut stream)?;
        loop {
            match read_client_message(&mut stream).map_err(io::Error::other)? {
                ClientMessage::TerminalViewer(request) => write_server_message(
                    &mut stream,
                    &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                        request.request_id().clone(),
                        TerminalViewerOutcome::Empty {},
                    )),
                )
                .map_err(io::Error::other)?,
                ClientMessage::TerminalControl(request) => {
                    assert!(
                        matches!(request.action(), TerminalControlAction::Input { attachment_id, bytes, .. }
                        if attachment_id == &binding_viewer_id()? && bytes.as_bytes() == b"do-once")
                    );
                    // Dropping the peer loses this admitted Input's reply.
                    return Ok(());
                }
                _ => return Err(io::Error::other("unexpected request")),
            }
        }
    })?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server)?, geometry)?;
    assert!(spin_with_draw(
        &mut workbench_client,
        |workbench_client| workbench_client.status() == TerminalStatus::Controlling
    ));
    workbench_client.forward(b"do-once").map_err(|_| "input")?;
    spin(&mut workbench_client, |workbench_client| {
        workbench_client.status() == TerminalStatus::OutcomeUnknown
    });
    assert!(workbench_client.forward(b"do-once").is_err());
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

#[test]
fn workspace_startup_attaches_only_the_snapshot_binding() -> TestResult {
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        admit(&mut stream)?;
        let snapshot_request =
            respond_with_snapshot(&mut stream, available_snapshot(Some(binding())))?;
        stream.answer_probes();
        let ClientMessage::TerminalViewer(request) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected AttachBinding"));
        };
        assert_eq!(
            request.action(),
            &TerminalViewerAction::AttachBinding {
                session_id: orchbee_client_server_protocol::SessionId::parse(SESSION_ID)
                    .map_err(io::Error::other)?,
                worker_id: orchbee_client_server_protocol::WorkerId::parse(WORKER_ID)
                    .map_err(io::Error::other)?,
                terminal_id: orchbee_client_server_protocol::TerminalId::parse(TERMINAL_ID)
                    .map_err(io::Error::other)?,
            }
        );
        assert_ne!(request.request_id().as_str(), snapshot_request);
        write_server_message(
            &mut stream,
            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                request.request_id().clone(),
                TerminalViewerOutcome::Rejected {
                    reason:
                        orchbee_client_server_protocol::ViewerRejectedReason::TerminalUnavailable,
                },
            )),
        )
        .map_err(io::Error::other)?;
        let mut rest = Vec::new();
        stream.read_to_end(&mut rest)?;
        assert!(rest.is_empty(), "startup must not create a terminal");
        Ok(())
    })?;
    let mut workbench_client = super::start(native_client(&server)?, geometry()?)?;
    spin(&mut workbench_client, |workbench_client| {
        workbench_client.status() == TerminalStatus::Unavailable
    });
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

#[derive(Clone, Copy)]
enum SnapshotFailure {
    Denied,
    Unavailable,
    UnsupportedShape,
    WrongKind,
}

#[test]
fn workspace_snapshot_failures_are_unavailable_without_an_attachment_fallback() -> TestResult {
    for failure in [
        SnapshotFailure::Denied,
        SnapshotFailure::Unavailable,
        SnapshotFailure::UnsupportedShape,
        SnapshotFailure::WrongKind,
    ] {
        let server = FakeServer::start(move |stream| {
            let mut stream = UnixStream::primary_lane(stream);
            admit(&mut stream)?;
            match failure {
                SnapshotFailure::Denied => {
                    respond_with_snapshot(&mut stream, WorkbenchSnapshotOutcome::Denied {})?;
                }
                SnapshotFailure::Unavailable => {
                    respond_with_snapshot(
                        &mut stream,
                        WorkbenchSnapshotOutcome::Unavailable {
                            reason: orchbee_workbench_protocol::WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                        },
                    )?;
                }
                SnapshotFailure::UnsupportedShape => {
                    respond_with_snapshot(&mut stream, available_snapshot(None))?;
                }
                SnapshotFailure::WrongKind => {
                    let WorkbenchRequest::SnapshotRead(request) =
                        read_workbench_request(&mut stream).map_err(io::Error::other)?
                    else {
                        return Err(io::Error::other("expected SnapshotRead"));
                    };
                    write_workbench_response(
                        &mut stream,
                        &WorkbenchResponse::Command(WorkbenchCommandResult {
                            protocol_version: ProtocolVersion,
                            request_id: request.request_id,
                            outcome: WorkbenchCommandOutcome::Denied {},
                        }),
                    )
                    .map_err(io::Error::other)?;
                }
            }
            // A publication probe may still race the drop; only attachment traffic fails.
            stream.answer_probes();
            let mut rest = Vec::new();
            // Dropping the client with an unread probe reply can reset the socket on Linux.
            // Check every byte received before either form of close.
            if let Err(error) = stream.read_to_end(&mut rest)
                && error.kind() != io::ErrorKind::ConnectionReset
            {
                return Err(error);
            }
            assert!(
                rest.is_empty(),
                "snapshot failure must not attach by any selector: {}",
                String::from_utf8_lossy(&rest)
            );
            Ok(())
        })?;
        let mut workbench_client = super::start(native_client(&server)?, geometry()?)?;
        spin(&mut workbench_client, |workbench_client| {
            workbench_client.status() == TerminalStatus::Unavailable
        });
        drop(workbench_client);
        server.finish()?;
    }
    Ok(())
}

#[test]
fn workspace_geometry_changes_require_a_separate_controller_grant() -> TestResult {
    for controlling in [false, true] {
        let (resized, observed_resize) = mpsc::sync_channel(1);
        let initial_geometry = fixture_geometry()?;
        let changed_geometry = Geometry::new(
            initial_geometry.columns().checked_add(1).ok_or("columns")?,
            initial_geometry.rows(),
            initial_geometry.cell_pixel_width(),
            initial_geometry.cell_pixel_height(),
        )?;
        let server = FakeServer::start(move |stream| {
            let mut stream = UnixStream::primary_lane(stream);
            admit(&mut stream)?;
            respond_with_snapshot(&mut stream, available_snapshot(Some(binding())))?;
            stream.answer_probes();
            attach_binding(&mut stream)?;
            let geometry = initial_geometry;
            if controlling {
                acquire(&mut stream, &binding_viewer_id()?)?;
                let ClientMessage::TerminalControl(request) =
                    read_client_message(&mut stream).map_err(io::Error::other)?
                else {
                    return Err(io::Error::other("expected separate controller Resize"));
                };
                assert!(
                    matches!(request.action(), TerminalControlAction::Resize { attachment_id, geometry: actual, sequence, .. } if attachment_id == &binding_viewer_id()? && *actual == geometry && sequence.get() == 1)
                );
                write_server_message(
                    &mut stream,
                    &ServerMessage::TerminalControlResult(TerminalControlResult::new(
                        request.request_id().clone(),
                        TerminalControlOutcome::Resized { geometry },
                    )),
                )
                .map_err(io::Error::other)?;
            } else {
                let ClientMessage::TerminalControl(request) =
                    read_client_message(&mut stream).map_err(io::Error::other)?
                else {
                    return Err(io::Error::other("expected Acquire"));
                };
                assert_eq!(
                    request.action(),
                    &TerminalControlAction::Acquire {
                        attachment_id: binding_viewer_id()?,
                    }
                );
                write_server_message(&mut stream, &ServerMessage::TerminalControlResult(TerminalControlResult::new(request.request_id().clone(), TerminalControlOutcome::Rejected { reason: orchbee_client_server_protocol::ControlRejectedReason::ControllerBusy }))).map_err(io::Error::other)?;
            }
            let ClientMessage::TerminalViewer(request) =
                read_client_message(&mut stream).map_err(io::Error::other)?
            else {
                return Err(io::Error::other("expected first Poll"));
            };
            assert_eq!(
                request.action(),
                &TerminalViewerAction::Poll {
                    attachment_id: binding_viewer_id()?,
                }
            );
            write_server_message(
                &mut stream,
                &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                    request.request_id().clone(),
                    TerminalViewerOutcome::Record(
                        full_frame_record(1, 1, initial_geometry)
                            .map_err(|error| io::Error::other(error.to_string()))?,
                    ),
                )),
            )
            .map_err(io::Error::other)?;
            let ClientMessage::TerminalViewer(request) =
                read_client_message(&mut stream).map_err(io::Error::other)?
            else {
                return Err(io::Error::other("expected FrameApplied"));
            };
            assert!(matches!(
                request.action(),
                TerminalViewerAction::FrameApplied { .. }
            ));
            write_server_message(
                &mut stream,
                &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                    request.request_id().clone(),
                    TerminalViewerOutcome::FeedbackAccepted {},
                )),
            )
            .map_err(io::Error::other)?;
            let mut saw_changed_resize = false;
            loop {
                match read_client_message(&mut stream) {
                    Ok(ClientMessage::TerminalViewer(request))
                        if matches!(
                            request.action(),
                            TerminalViewerAction::Poll { attachment_id }
                                if attachment_id == &binding_viewer_id()?
                        ) =>
                    {
                        let _written = write_server_message(
                            &mut stream,
                            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                                request.request_id().clone(),
                                TerminalViewerOutcome::Empty {},
                            )),
                        );
                    }
                    Ok(ClientMessage::TerminalControl(request)) if controlling => {
                        assert!(matches!(
                            request.action(),
                            TerminalControlAction::Resize {
                                attachment_id,
                                geometry,
                                sequence,
                                ..
                            } if attachment_id == &binding_viewer_id()?
                                && *geometry == changed_geometry
                                && sequence.get() == 2
                        ));
                        write_server_message(
                            &mut stream,
                            &ServerMessage::TerminalControlResult(TerminalControlResult::new(
                                request.request_id().clone(),
                                TerminalControlOutcome::Resized {
                                    geometry: changed_geometry,
                                },
                            )),
                        )
                        .map_err(io::Error::other)?;
                        saw_changed_resize = true;
                        resized.send(()).map_err(io::Error::other)?;
                    }
                    Err(_) => {
                        assert_eq!(saw_changed_resize, controlling);
                        return Ok(());
                    }
                    Ok(_) => {
                        return Err(io::Error::other(
                            "unexpected Resize or other effect without controller authority",
                        ));
                    }
                }
            }
        })?;
        let mut workbench_client = super::start(native_client(&server)?, initial_geometry)?;
        let settled =
            workspace_startup::workspace_geometry_changes_require_a_separate_controller_grant(
                &mut workbench_client,
                controlling,
                changed_geometry,
                &observed_resize,
            );
        drop(workbench_client);
        let finished = server.finish();
        settled.map_err(|error| format!("{error}, server={finished:?}"))?;
        finished?;
    }
    Ok(())
}

#[test]
fn workspace_snapshot_does_not_complete_or_reset_the_startup_deadline() -> TestResult {
    let (sent, received) = mpsc::sync_channel(1);
    let (release, released) = mpsc::sync_channel(1);
    let expired = Arc::new(AtomicBool::new(false));
    let client_expired = expired.clone();
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::primary_lane(stream);
        admit(&mut stream)?;
        respond_with_snapshot(&mut stream, available_snapshot(Some(binding())))?;
        stream.answer_probes();
        attach_binding(&mut stream)?;
        let ClientMessage::TerminalControl(request) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected Acquire"));
        };
        write_server_message(
            &mut stream,
            &ServerMessage::TerminalControlResult(TerminalControlResult::new(
                request.request_id().clone(),
                TerminalControlOutcome::Rejected {
                    reason: orchbee_client_server_protocol::ControlRejectedReason::ControllerBusy,
                },
            )),
        )
        .map_err(io::Error::other)?;
        let ClientMessage::TerminalViewer(request) =
            read_client_message(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected first Poll"));
        };
        assert_eq!(
            request.action(),
            &TerminalViewerAction::Poll {
                attachment_id: binding_viewer_id()?,
            }
        );
        sent.send(()).map_err(io::Error::other)?;
        released.recv().map_err(io::Error::other)?;
        stream.write_all(&[0])?;
        let mut bytes = Vec::new();
        stream.read_to_end(&mut bytes)?;
        assert!(
            bytes.is_empty(),
            "no feedback or retry without a first frame"
        );
        Ok(())
    })?;
    let mut client = crate::local_client::test_support::server::connect_with_checkpoint_clock(
        server.endpoint(),
        client_expired,
    )?;
    client.set_submission_deadline(Some(Instant::now() + Duration::from_secs(10)));
    let mut workbench_client = super::start(client, geometry()?)?;
    workspace_startup::workspace_snapshot_does_not_complete_or_reset_the_startup_deadline(
        &mut workbench_client,
        &received,
        &expired,
        &release,
    )?;
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

#[test]
fn decoded_local_input_reaches_pending_focus_before_terminal_routing() {
    super::ui::control_steps::test_support::decoded_local_input_reaches_pending_focus_before_terminal_routing(composed);
}

#[test]
fn a_viewer_with_stale_host_focus_claims_the_size_from_raw_focus_click_or_key() {
    super::ui::test_support::control_takeover::a_viewer_with_stale_host_focus_claims_the_size_from_raw_focus_click_or_key(composed);
}

#[test]
fn empty_create_tab_shell_tick_installs_and_enters_its_exact_workspace_unless_newer_focus_wins() {
    super::ui::test_support::quick_workspace::empty_create_tab_shell_tick_installs_and_enters_its_exact_workspace_unless_newer_focus_wins(composed);
}

#[test]
fn shell_control_tick_lands_all_launch_entries_unless_newer_focus_revokes_them() {
    super::ui::test_support::workspace_setup::shell_control_tick_lands_all_launch_entries_unless_newer_focus_revokes_them(composed);
}

#[test]
fn the_keyboard_goes_to_a_new_projects_only_row_and_to_the_terminal_of_an_entered_workspace() {
    super::ui::test_support::workspace_setup::the_keyboard_goes_to_a_new_projects_only_row_and_to_the_terminal_of_an_entered_workspace(composed);
}
