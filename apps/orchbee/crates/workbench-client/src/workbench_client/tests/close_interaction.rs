use super::*;
use crate::workbench_client::ui::test_support::close_prompt;
use std::sync::atomic::AtomicUsize;

#[test]
fn actual_close_prompt_fits_a_sanitized_maximum_length_unicode_target() -> TestResult {
    let label = format!("{}\x1b\n", "界".repeat(510));
    let geometry = fixture_geometry()?;
    let WorkbenchSnapshotOutcome::Available { mut snapshot } = available_snapshot(Some(binding()))
    else {
        unreachable!()
    };
    snapshot.terminal_contexts[0].tabs[0].label = label.clone();
    let (poll_sent, poll_seen) = mpsc::sync_channel(0);
    let server = FakeServer::start(move |stream| {
        let mut stream = UnixStream::new(stream);
        serve_native_controlling_frame_with_snapshot(
            &mut stream,
            geometry,
            WorkbenchSnapshotOutcome::Available { snapshot },
        )?;
        accept_native_frame_feedback(&mut stream)?;
        let _poll = read_client_message(&mut stream).map_err(io::Error::other)?;
        poll_sent.send(()).map_err(io::Error::other)?;
        let mut trailing = Vec::new();
        stream.read_to_end(&mut trailing)?;
        assert!(trailing.is_empty());
        Ok(())
    })?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server)?, geometry)?;
    close_prompt::actual_close_prompt_fits_a_sanitized_maximum_length_unicode_target(
        &mut workbench_client,
        &poll_seen,
        &label,
    )?;
    drop(workbench_client);
    server.finish()?;
    Ok(())
}

#[test]
fn narrow_localized_close_keeps_complete_rows_and_tokens_through_suspend_cancel_and_enter()
-> TestResult {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let geometry = fixture_geometry()?;
        let commands = Arc::new(AtomicUsize::new(0));
        let input_bytes = Arc::new(AtomicUsize::new(0));
        let server =
            interactive_close_server(geometry, Arc::clone(&commands), Arc::clone(&input_bytes))?;
        let (mut workbench_client, _) =
            workbench_client_with_identity(native_client(&server.server)?, geometry)?;
        close_prompt::narrow_localized_close_keeps_complete_rows_and_tokens_through_suspend_cancel_and_enter(
            &mut workbench_client,
            locale,
            &commands,
            &input_bytes,
        )?;
        server.finish(workbench_client)?;
    }
    Ok(())
}

#[test]
fn raw_close_packet_requires_actual_localized_draw_and_emits_one_command() -> TestResult {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let geometry = fixture_geometry()?;
        let commands = Arc::new(AtomicUsize::new(0));
        let input_bytes = Arc::new(AtomicUsize::new(0));
        let server =
            interactive_close_server(geometry, Arc::clone(&commands), Arc::clone(&input_bytes))?;
        let (mut workbench_client, _) =
            workbench_client_with_identity(native_client(&server.server)?, geometry)?;
        close_prompt::raw_close_packet_requires_actual_localized_draw_and_emits_one_command(
            &mut workbench_client,
            locale,
            &commands,
            &input_bytes,
        )?;
        server.finish(workbench_client)?;
    }
    Ok(())
}

#[test]
fn nondecision_packets_swallowed_and_unpresentable_redraw_suspends_prompt() -> TestResult {
    let geometry = fixture_geometry()?;
    let commands = Arc::new(AtomicUsize::new(0));
    let input_bytes = Arc::new(AtomicUsize::new(0));
    let server =
        interactive_close_server(geometry, Arc::clone(&commands), Arc::clone(&input_bytes))?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server.server)?, geometry)?;
    close_prompt::nondecision_packets_swallowed_and_unpresentable_redraw_suspends_prompt(
        &mut workbench_client,
        &commands,
        &input_bytes,
    )?;
    server.finish(workbench_client)?;
    Ok(())
}
