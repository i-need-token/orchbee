use super::*;

#[test]
fn poll_failure_retirement_during_geometry_requests_one_redraw() -> TestResult {
    for (refreshing, draw_before_tick) in
        [(false, false), (true, false), (false, true), (true, true)]
    {
        let geometry = fixture_geometry()?;
        let (poll_sender, poll_receiver) = mpsc::sync_channel(1);
        let (release_sender, release_receiver) = mpsc::sync_channel(1);
        let server = FakeServer::start(move |stream| {
            let mut stream = UnixStream::new(stream);
            serve_native_controlling_frame(&mut stream, geometry)?;
            accept_native_frame_feedback(&mut stream)?;
            let ClientMessage::TerminalViewer(poll) =
                read_client_message(&mut stream).map_err(io::Error::other)?
            else {
                return Err(io::Error::other("expected the ready viewer's Poll"));
            };
            assert_eq!(
                poll.action(),
                &TerminalViewerAction::Poll {
                    attachment_id: binding_viewer_id()?,
                }
            );
            poll_sender.send(()).map_err(io::Error::other)?;
            release_receiver
                .recv_timeout(Duration::from_secs(2))
                .map_err(io::Error::other)?;
            write_server_message(
                &mut stream,
                &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                    poll.request_id().clone(),
                    TerminalViewerOutcome::Unavailable {
                        reason: orchbee_client_server_protocol::ViewerUnavailableReason::WorkbenchUnavailable,
                    },
                )),
            )
            .map_err(io::Error::other)?;
            // The refused Poll releases the focus viewer; a release the Server does not prove
            // keeps the retirement boundary.
            let ClientMessage::TerminalViewer(detach) =
                read_client_message(&mut stream).map_err(io::Error::other)?
            else {
                return Err(io::Error::other("expected the releasing Detach"));
            };
            assert!(matches!(
                detach.action(),
                TerminalViewerAction::Detach { .. }
            ));
            write_server_message(
                &mut stream,
                &ServerMessage::TerminalViewerResult(TerminalViewerResult::new(
                    detach.request_id().clone(),
                    TerminalViewerOutcome::Unavailable {
                        reason: orchbee_client_server_protocol::ViewerUnavailableReason::WorkbenchUnavailable,
                    },
                )),
            )
            .map_err(io::Error::other)?;
            let mut unexpected = [0; 1];
            assert_eq!(
                stream.read(&mut unexpected)?,
                0,
                "retirement sends no Refresh or replacement Attach"
            );
            Ok(())
        })?;
        let (mut workbench_client, mailbox) =
            workbench_client_with_identity(native_client(&server)?, geometry)?;
        crate::workbench_client::ui::test_support::retirement_redraw::poll_failure_retirement_during_geometry_requests_one_redraw(
            &mut workbench_client,
            &mailbox,
            geometry,
            refreshing,
            draw_before_tick,
            &poll_receiver,
            &release_sender,
        )?;
        drop(workbench_client);
        server.finish()?;
    }
    Ok(())
}
