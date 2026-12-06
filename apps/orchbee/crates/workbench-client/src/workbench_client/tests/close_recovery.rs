use super::*;
mod close_membership;
use crate::workbench_client::ui::test_support::tab_close;
use orchbee_workbench_protocol::{
    CloseOperationOutcome, CloseOperationResult, CloseOperationTarget, WorkbenchCommand,
    WorkbenchTabCloseAttemptGeneration, WorkbenchTabCloseBlockedReason,
    WorkbenchTabCloseReadOutcome, WorkbenchTabCloseReadResult, WorkbenchTabCloseStatus,
};

fn receive_close_after_frame(stream: &mut UnixStream) -> io::Result<WorkbenchCommand> {
    loop {
        let mut magic = [0; 4];
        stream.read_exact(&mut magic)?;
        let mut reader = io::Cursor::new(magic).chain(&mut *stream);
        if magic == *b"OBWP" {
            let request = read_workbench_request(&mut reader).map_err(io::Error::other)?;
            if let WorkbenchRequest::PublicationRead(intent) = request {
                // Publication probes may interleave with ordinary polls on the ready session.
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
            let WorkbenchRequest::Command(command) = request else {
                return Err(io::Error::other("expected original Close"));
            };
            assert!(matches!(command.action, WorkbenchAction::TabClose { .. }));
            return Ok(command);
        }
        let ClientMessage::TerminalViewer(poll) =
            read_client_message(&mut reader).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("expected ordinary Poll"));
        };
        assert_eq!(
            poll.action(),
            &TerminalViewerAction::Poll {
                attachment_id: binding_viewer_id()?,
            }
        );
        write_server_message(
            stream,
            &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                poll.request_id().clone(),
                TerminalViewerOutcome::Empty {},
            )),
        )
        .map_err(io::Error::other)?;
    }
}

#[test]
fn recovery_rejects_foreign_target_without_adopting_its_operation() -> TestResult {
    let geometry = fixture_geometry()?;
    let (wire_sender, wire_receiver) = mpsc::sync_channel(1);
    let server = FakeServer::start_connections(2, move |index, stream| {
        let mut stream = UnixStream::new(stream);
        if index == 0 {
            serve_native_controlling_frame(&mut stream, geometry)?;
            accept_native_frame_feedback(&mut stream)?;
            wire_sender
                .send(receive_close_after_frame(&mut stream)?.request_id)
                .map_err(io::Error::other)?;
            return Ok(());
        }
        admit(&mut stream)?;
        let WorkbenchRequest::TabCloseRead(request) =
            read_workbench_request(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other(
                "recovery must read only the retained target",
            ));
        };
        assert_eq!(request.session_id.as_str(), SESSION_ID);
        assert_eq!(request.tab_id.as_str(), ID);
        write_workbench_response(
            &mut stream,
            &WorkbenchResponse::TabCloseRead(WorkbenchTabCloseReadResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                outcome: WorkbenchTabCloseReadOutcome::Available {
                    close_request_id: orchbee_workbench_protocol::WorkbenchRequestId::parse(
                        CREATED_TAB_ID,
                    )
                    .unwrap(),
                    terminal_context_id: request.terminal_context_id,
                    tab_id: WorkbenchTabId::parse(CREATED_TAB_ID).unwrap(),
                    attempt_generation: WorkbenchTabCloseAttemptGeneration::new(1).unwrap(),
                    status: WorkbenchTabCloseStatus::CleanupBlocked {
                        reason: WorkbenchTabCloseBlockedReason::HostRefused,
                        resumable: true,
                    },
                },
            }),
        )
        .map_err(io::Error::other)?;
        let mut unexpected = [0; 1];
        assert_eq!(
            stream.read(&mut unexpected)?,
            0,
            "foreign target cannot grant a control stage"
        );
        Ok(())
    })?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server)?, geometry)?;
    tab_close::recovery_rejects_foreign_target_without_adopting_its_operation(
        &mut workbench_client,
        &wire_receiver,
        ID,
    )?;
    server.finish()?;
    Ok(())
}

#[test]
fn early_not_closing_preserves_uncertain_identity_until_explicit_read_resolves_it() -> TestResult {
    let geometry = fixture_geometry()?;
    let mut original = None;
    let (wire_sender, wire_receiver) = mpsc::sync_channel(1);
    let server = FakeServer::start_connections(2, move |index, stream| {
        let mut stream = UnixStream::new(stream);
        if index == 0 {
            serve_native_controlling_frame(&mut stream, geometry)?;
            accept_native_frame_feedback(&mut stream)?;
            let command = receive_close_after_frame(&mut stream)?;
            wire_sender
                .send(command.request_id.clone())
                .map_err(io::Error::other)?;
            original = Some(command);
            return Ok(());
        }
        admit(&mut stream)?;
        for observation in 0..2 {
            let WorkbenchRequest::TabCloseRead(request) =
                read_workbench_request(&mut stream).map_err(io::Error::other)?
            else {
                return Err(io::Error::other("expected only independent status Reads"));
            };
            if observation == 0 {
                wire_sender
                    .send(request.request_id.clone())
                    .map_err(io::Error::other)?;
            }
            let outcome = if observation == 0 {
                WorkbenchTabCloseReadOutcome::NotClosing {}
            } else {
                WorkbenchTabCloseReadOutcome::Available {
                    close_request_id: original.as_ref().unwrap().request_id.clone(),
                    terminal_context_id: request.terminal_context_id,
                    tab_id: request.tab_id,
                    attempt_generation: WorkbenchTabCloseAttemptGeneration::new(1).unwrap(),
                    status: WorkbenchTabCloseStatus::CleanupBlocked {
                        reason: WorkbenchTabCloseBlockedReason::HostRefused,
                        resumable: true,
                    },
                }
            };
            write_workbench_response(
                &mut stream,
                &WorkbenchResponse::TabCloseRead(WorkbenchTabCloseReadResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    outcome,
                }),
            )
            .map_err(io::Error::other)?;
        }
        let mut unexpected = [0; 1];
        assert_eq!(
            stream.read(&mut unexpected)?,
            0,
            "status read never replays the lost mutation"
        );
        Ok(())
    })?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server)?, geometry)?;
    tab_close::early_not_closing_preserves_uncertain_identity_until_explicit_read_resolves_it(
        &mut workbench_client,
        &wire_receiver,
    )?;
    drop(workbench_client);
    server.finish()?;
    Ok(())
}
