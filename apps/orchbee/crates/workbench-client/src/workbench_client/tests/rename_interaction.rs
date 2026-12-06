use super::*;
use crate::workbench_client::ui::test_support::tab_rename;

#[test]
fn actual_localized_draw_and_exact_token_enter_submit_one_unicode_rename() -> TestResult {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let geometry = fixture_geometry()?;
        let server = RenameServer::start(geometry)?;
        let (mut workbench_client, _) =
            workbench_client_with_identity(native_client(&server.server)?, geometry)?;
        tab_rename::actual_localized_draw_and_exact_token_enter_submit_one_unicode_rename(
            &mut workbench_client,
            &server.record(),
            locale,
        )?;
        server.finish(workbench_client)?;
    }
    Ok(())
}

#[test]
fn input_fault_survives_valid_edits_until_explicit_complete_backspace() -> TestResult {
    let geometry = fixture_geometry()?;
    let server = RenameServer::start(geometry)?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server.server)?, geometry)?;
    tab_rename::input_fault_survives_valid_edits_until_explicit_complete_backspace(
        &mut workbench_client,
        &server.record(),
    )?;
    server.finish(workbench_client)?;
    Ok(())
}

#[test]
fn clipped_draw_suspends_draft_and_cancelled_paste_keeps_its_frame_until_the_boundary() -> TestResult
{
    let geometry = fixture_geometry()?;
    let server = RenameServer::start(geometry)?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server.server)?, geometry)?;
    tab_rename::clipped_draw_suspends_draft_and_cancelled_paste_keeps_its_frame_until_the_boundary(
        &mut workbench_client,
        &server.record(),
    )?;
    server.finish(workbench_client)?;
    Ok(())
}

#[test]
fn maximum_atomic_paste_draws_sanitized_cells_but_submits_trimmed_original_scalars() -> TestResult {
    let geometry = fixture_geometry()?;
    let server = RenameServer::start(geometry)?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server.server)?, geometry)?;
    tab_rename::maximum_atomic_paste_draws_sanitized_cells_but_submits_trimmed_original_scalars(
        &mut workbench_client,
        &server.record(),
    )?;
    server.finish(workbench_client)?;
    Ok(())
}

#[test]
fn actual_rename_outcomes_install_recover_or_retire_without_replay() -> TestResult {
    for response in [
        RenameResponse::Unchanged,
        RenameResponse::Changed,
        RenameResponse::Recover,
        RenameResponse::Removed,
        RenameResponse::Successor,
        RenameResponse::WrongLabel,
        RenameResponse::Unknown,
        RenameResponse::LostSnapshot,
        RenameResponse::TabUnavailable,
    ] {
        let geometry = fixture_geometry()?;
        let server = RenameServer::with_response(geometry, response)?;
        let (mut workbench_client, _) =
            workbench_client_with_identity(native_client(&server.server)?, geometry)?;
        tab_rename::actual_rename_outcomes_install_recover_or_retire_without_replay(
            &mut workbench_client,
            &server.record(),
            response,
        )?;
        server.finish(workbench_client)?;
    }
    Ok(())
}

#[test]
fn renamed_removed_target_successor_finishes_setup_feedback_and_accepts_input() -> TestResult {
    let geometry = fixture_geometry()?;
    let server = RenameServer::with_response(geometry, RenameResponse::SuccessorReady)?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server.server)?, geometry)?;
    tab_rename::renamed_removed_target_successor_finishes_setup_feedback_and_accepts_input(
        &mut workbench_client,
        &server.record(),
    )?;
    server.finish(workbench_client)?;
    Ok(())
}

#[test]
fn actual_navigator_to_rename_entry_dismisses_overlay_and_qualifies_only_the_editor() -> TestResult
{
    let geometry = fixture_geometry()?;
    let server = RenameServer::start(geometry)?;
    let (mut workbench_client, _) =
        workbench_client_with_identity(native_client(&server.server)?, geometry)?;
    tab_rename::actual_navigator_to_rename_entry_dismisses_overlay_and_qualifies_only_the_editor(
        &mut workbench_client,
        &server.record(),
    )?;
    server.finish(workbench_client)?;
    Ok(())
}
