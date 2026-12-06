//! The client half of the scenarios in which a change's outcome stays unknown: a host's tests run
//! it over their own composition while their fake Server loses the reply to the one change and
//! records the commands and terminal input it receives.

use super::super::DrawReceipt;
use super::{ComposedClient, TestResult, spin, spin_with_draw};
use crate::{
    client_view::{ClientAction, ClientView},
    localization::{Locale, TerminalStatus, WorkbenchClientNotice},
    terminal_input::{RenameAction, SetupAction, SurfaceAction, SurfaceInput},
    tui_hit_map::HitMapBuilder,
    tui_render::render_terminal_shell,
    tui_theme::Theme,
    workbench_client::input::RenameEdit,
    workbench_state::{
        workspace_close::WorkspaceCloseStatus,
        workspace_setup::{LocationLabelStatus, SetupEdit, SetupStatus},
    },
};
use orchbee_workbench_protocol::{WorkbenchAction, WorkbenchWorkspaceId};
use ratatui::{Terminal, backend::TestBackend};
use std::sync::Mutex;

fn draw_workbench(
    workbench_client: &mut impl ComposedClient,
    view: &ClientView,
) -> Result<String, Box<dyn std::error::Error>> {
    let mut terminal = Terminal::new(TestBackend::new(120, 32))?;
    let mut receipt = DrawReceipt::default();
    let mut hits = HitMapBuilder::new();
    terminal.draw(|frame| {
        receipt = render_terminal_shell(
            frame,
            view,
            Locale::EnUs,
            Some(workbench_client.ui().view()),
            &Theme::terminal_native(),
            &mut hits,
        );
    })?;
    workbench_client.after_close_draw(receipt);
    Ok(terminal
        .backend()
        .buffer()
        .content
        .chunks(120)
        .map(|row| {
            let mut line: String = row.iter().map(|cell| cell.symbol()).collect();
            line.push('\n');
            line
        })
        .collect())
}

fn spin_controlling_settled(workbench_client: &mut impl ComposedClient) {
    assert!(spin_with_draw(workbench_client, |client| {
        client.ui().status() == TerminalStatus::Controlling
            && client.ui().view().refresh_status().is_none()
    }));
}

/// The unknown change was the only command, and the first input after it reached the terminal
/// as typed.
fn assert_only_command_and_input(
    workbench_client: &mut impl ComposedClient,
    commands: &Mutex<Vec<WorkbenchAction>>,
    inputs: &Mutex<Vec<u8>>,
    typed: &[u8],
) {
    spin(workbench_client, |_| !inputs.lock().unwrap().is_empty());
    assert_eq!(*inputs.lock().unwrap(), typed);
    assert_eq!(commands.lock().unwrap().len(), 1);
}

/// The Server loses the reply to the Tab rename it records in `commands`, and records the
/// terminal input it receives in `inputs`.
pub(in crate::workbench_client) fn tab_rename_unknown_persists_until_keypress_without_replay(
    workbench_client: &mut impl ComposedClient,
    commands: &Mutex<Vec<WorkbenchAction>>,
    inputs: &Mutex<Vec<u8>>,
) -> TestResult {
    spin_controlling_settled(workbench_client);
    let view = ClientView::new(120);
    let disposition = workbench_client.apply_client_action(ClientAction::RequestRenameTab.into());
    draw_workbench(workbench_client, &view)?;
    let token = workbench_client
        .ui_mut()
        .rename_input_context()
        .unwrap_or_else(|| panic!("expected rename context after {disposition:?}"))
        .token();
    assert!(workbench_client.surface_input(SurfaceInput::Rename {
        token,
        edit: RenameEdit::Completeness(true),
    }));
    assert!(workbench_client.surface_input(SurfaceInput::Rename {
        token,
        edit: RenameEdit::Append("Renamed"),
    }));
    workbench_client.surface_action(SurfaceAction::Rename(RenameAction::Submit(token)));

    assert!(spin_with_draw(workbench_client, |client| {
        client.ui().view().notice() == Some(WorkbenchClientNotice::ChangeOutcomeUnknown)
    }));
    assert_eq!(workbench_client.ui().status(), TerminalStatus::Controlling);
    assert!(workbench_client.connected());

    // Notice persists across frames and ticks until a keypress arrives.
    draw_workbench(workbench_client, &view)?;
    workbench_client.tick();
    assert_eq!(
        workbench_client.ui().view().notice(),
        Some(WorkbenchClientNotice::ChangeOutcomeUnknown)
    );

    assert!(workbench_client.forward(b"k").is_ok());
    assert!(workbench_client.ui().view().notice().is_none());
    assert_only_command_and_input(workbench_client, commands, inputs, b"k");
    Ok(())
}

/// The Server loses the reply to the Workspace rename that the setup editor submits, recording
/// as in the Tab rename scenario.
pub(in crate::workbench_client) fn workspace_rename_unknown_persists_until_keypress_without_replay(
    workbench_client: &mut impl ComposedClient,
    commands: &Mutex<Vec<WorkbenchAction>>,
    inputs: &Mutex<Vec<u8>>,
) -> TestResult {
    spin_controlling_settled(workbench_client);
    let view = ClientView::new(120);
    workbench_client.apply_client_action(ClientAction::RequestWorkspaceRename.into());
    let has_draft_before = workbench_client.ui().view().setup_draft().is_some();
    draw_workbench(workbench_client, &view)?;
    let token = workbench_client
        .ui()
        .view()
        .setup_input_context()
        .unwrap_or_else(|| {
            let view = workbench_client.ui().view();
            panic!(
                "expected setup context: before={has_draft_before} after={} status={:?} phase={:?}",
                view.setup_draft().is_some(),
                view.setup_status(),
                view.phase()
            );
        })
        .token();
    assert!(workbench_client.surface_input(SurfaceInput::Setup {
        token,
        edit: SetupEdit::Completeness(true),
    }));
    assert!(workbench_client.surface_input(SurfaceInput::Setup {
        token,
        edit: SetupEdit::Append("_v2"),
    }));
    workbench_client.surface_action(SurfaceAction::Setup(SetupAction::Submit(token)));

    assert!(spin_with_draw(workbench_client, |client| {
        matches!(
            client.ui().view().setup_status(),
            Some(SetupStatus::LocationLabel {
                status: LocationLabelStatus::OutcomeUnknown,
                ..
            })
        )
    }));
    assert_eq!(workbench_client.ui().status(), TerminalStatus::Controlling);
    assert!(workbench_client.connected());

    draw_workbench(workbench_client, &view)?;
    workbench_client.tick();
    assert!(workbench_client.ui().view().setup_status().is_some());

    assert!(workbench_client.forward(b"w").is_ok());
    assert!(workbench_client.ui().view().setup_status().is_none());
    assert_only_command_and_input(workbench_client, commands, inputs, b"w");
    Ok(())
}

/// The Server loses the reply to the Tab close, recording as in the Tab rename scenario.
pub(in crate::workbench_client) fn tab_close_unknown_keeps_tab_interactive_until_keypress(
    workbench_client: &mut impl ComposedClient,
    commands: &Mutex<Vec<WorkbenchAction>>,
    inputs: &Mutex<Vec<u8>>,
) -> TestResult {
    spin_controlling_settled(workbench_client);
    let view = ClientView::new(120);
    workbench_client.apply_client_action(ClientAction::RequestCloseTab.into());
    draw_workbench(workbench_client, &view)?;
    workbench_client.apply_client_action(ClientAction::ConfirmClose.into());

    assert!(spin_with_draw(workbench_client, |client| {
        client.ui().view().announced_close_status().is_some()
    }));
    assert_eq!(workbench_client.ui().status(), TerminalStatus::Controlling);
    assert!(workbench_client.connected());

    draw_workbench(workbench_client, &view)?;
    workbench_client.tick();
    assert!(
        workbench_client
            .ui()
            .view()
            .announced_close_status()
            .is_some()
    );

    // Shown Tab stays interactive after ambiguous Close, and keypress clears notice.
    assert!(workbench_client.forward(b"t").is_ok());
    assert!(
        workbench_client
            .ui()
            .view()
            .announced_close_status()
            .is_none()
    );
    assert_only_command_and_input(workbench_client, commands, inputs, b"t");
    Ok(())
}

/// The Server loses the reply to closing `workspace`, recording as in the Tab rename scenario.
pub(in crate::workbench_client) fn workspace_close_unknown_keeps_tab_interactive_until_keypress(
    workbench_client: &mut impl ComposedClient,
    workspace: WorkbenchWorkspaceId,
    commands: &Mutex<Vec<WorkbenchAction>>,
    inputs: &Mutex<Vec<u8>>,
) -> TestResult {
    spin_controlling_settled(workbench_client);
    let view = ClientView::new(120);
    workbench_client.apply_client_action(ClientAction::RequestWorkspaceCloseAt(workspace).into());

    assert!(spin_with_draw(workbench_client, |client| {
        client
            .ui()
            .view()
            .workspace_close_status()
            .is_some_and(|status| status.status() == WorkspaceCloseStatus::Unknown)
    }));
    assert_eq!(workbench_client.ui().status(), TerminalStatus::Controlling);
    assert!(workbench_client.connected());

    draw_workbench(workbench_client, &view)?;
    workbench_client.tick();
    assert!(
        workbench_client
            .ui()
            .view()
            .workspace_close_status()
            .is_some()
    );

    assert!(workbench_client.forward(b"z").is_ok());
    assert!(
        workbench_client
            .ui()
            .view()
            .workspace_close_status()
            .is_none()
    );
    assert_only_command_and_input(workbench_client, commands, inputs, b"z");
    Ok(())
}
