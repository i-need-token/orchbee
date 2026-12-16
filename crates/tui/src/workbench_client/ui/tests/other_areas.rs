//! Areas of Tabs a Workspace's layout splits: those a maximized one covers, and one this
//! window's own close empties.
use crate::client_actions::ClientAction;
use crate::client_view::{ClientKey, ClientView, PanelDirection};
use crate::workbench_client::mailbox::{MutationResult, QueuedCommand, test_support::BlockOn};
use crate::workbench_state::test_support::{context_id, two_docked_areas};
use orchbee_workbench_protocol::{WorkbenchRevision, WorkbenchSnapshotOutcome};

/// A `Ctrl+b` arrow at the edge of a maximized Area heads for the Area the maximize covers on
/// that side, whose focus restores the layout.
#[test]
fn an_arrow_reaches_the_area_a_maximized_one_covers() {
    let (mut ui, _mailbox, _clock, _elapsed) =
        super::ready::ready_ui_with_snapshot(two_docked_areas());
    let shell = ClientView::new(220);
    ui.observe_layout_focus(&crate::tui_layout::project_shell_areas(
        ratatui::layout::Rect::new(0, 0, 220, 36),
        ui.view().sidebar_surface(shell.sidebar_surface()),
    ));
    let state = ui.state.as_mut().unwrap();
    state.inherit_floating_memory(crate::workbench_state::FloatingMemory::default());
    assert!(state.toggle_area_maximize());
    ui.apply_client_action(ClientAction::MovePanelFocus(PanelDirection::Right));
    assert_eq!(
        ui.state
            .as_ref()
            .unwrap()
            .landing_destination()
            .and_then(|location| location.terminal_context_id()),
        Some(&context_id(30))
    );
}

/// Draws `ui` once, so a close confirmation it asks for presents.
fn present(ui: &mut super::super::WorkbenchClientUi) {
    let mut terminal = ratatui::Terminal::new(ratatui::backend::TestBackend::new(160, 30)).unwrap();
    let mut receipt = None;
    let mut hits = crate::tui_hit_map::HitMapBuilder::new();
    terminal
        .draw(|frame| {
            receipt = Some(crate::tui_render::render_terminal_shell(
                frame,
                &ClientView::new(160),
                crate::localization::Locale::EnUs,
                Some(ui.view()),
                &crate::tui_theme::Theme::terminal_native(),
                &mut hits,
            ));
        })
        .unwrap();
    ui.after_close_draw(receipt.unwrap());
}

/// Closing the only Tab of an Area beside another: once the Server accepts the close the Area
/// leaves the layout and the keys head for the Area beside it, and the Session taking the Area
/// away with its Tab, which the close's last reads find, retires nothing.
#[test]
fn an_area_its_own_close_empties_leaves_and_the_keys_go_beside_it() {
    use crate::workbench_state::CloseResult;
    use orchbee_client_exchange::workbench::WorkbenchTabCloseAccepted;
    use orchbee_workbench_protocol::{
        WorkbenchTabCloseAttemptGeneration, WorkbenchTabCloseReadOutcome, WorkbenchTabCloseStatus,
    };
    let mut source = two_docked_areas();
    source.terminal_contexts[0].tabs.truncate(1);
    let (mut ui, mailbox, clock, snapshot) = super::super::test_support::ready_snapshot(source);
    ui.idle_close = false;
    let closing = snapshot.terminal_contexts[0].terminal_context_id.clone();
    let tab = snapshot.terminal_contexts[0].tabs[0].tab_id.clone();
    assert!(ui.request_close_set(std::slice::from_ref(&tab)).is_some());
    present(&mut ui);
    ui.capture_confirmation_key(ClientKey::Enter);
    let lease = mailbox.try_recv().unwrap().unwrap();
    let QueuedCommand::Close(marker) = lease.record() else {
        panic!("the close")
    };
    let close = marker.operation().clone();
    assert_eq!(
        mailbox.mark_close_in_flight(&close).unwrap(),
        MutationResult::Applied
    );
    let target = close.key().target();
    let wait = mailbox
        .publish_close_result_before(
            close.clone(),
            CloseResult::Accepted(WorkbenchTabCloseAccepted {
                close_request_id: close.key().request_id().clone(),
                terminal_context_id: target.terminal_context_id().clone(),
                tab_id: target.tab_id().clone(),
                accepted_revision: close.selection().base_revision(),
            }),
            close.deadline(),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
    mailbox.finish_lease(lease).unwrap();
    let state = ui.state.as_ref().unwrap();
    assert!(
        !state
            .shown_docked_tree()
            .unwrap()
            .areas()
            .contains(&&closing),
        "the emptied Area leaves the layout once its close is accepted"
    );

    // The Session takes the Area away with its Tab; the close's read finds it closed there.
    let mut pruned = snapshot.clone();
    pruned.revision = WorkbenchRevision::new(3);
    pruned
        .terminal_contexts
        .retain(|context| context.terminal_context_id != closing);
    let workspace = &mut pruned.navigation.workspaces[0];
    workspace.layout = None;
    workspace.terminal_context_id = context_id(30);
    let mut selected = false;
    while let Some(lease) = mailbox.try_recv().unwrap() {
        match lease.record() {
            QueuedCommand::Close(marker) => {
                let read = marker.operation().clone();
                mailbox.mark_close_in_flight(&read).unwrap();
                let wait = mailbox
                    .publish_close_result_before(
                        read.clone(),
                        CloseResult::Read(WorkbenchTabCloseReadOutcome::Available {
                            close_request_id: close.key().request_id().clone(),
                            terminal_context_id: read.key().target().terminal_context_id().clone(),
                            tab_id: read.key().target().tab_id().clone(),
                            attempt_generation: WorkbenchTabCloseAttemptGeneration::new(1).unwrap(),
                            status: WorkbenchTabCloseStatus::Closed {
                                revision: pruned.revision,
                            },
                        }),
                        read.deadline(),
                        &clock,
                    )
                    .block_on()
                    .unwrap();
                ui.tick();
                let _ = mailbox.take_deposited_reply(&wait);
            }
            QueuedCommand::ReconcileClose(marker) => {
                let marker = marker.clone();
                mailbox
                    .mark_close_reconciliation_in_flight(&marker)
                    .unwrap();
                let wait = mailbox
                    .publish_close_reconciliation_before(
                        marker.clone(),
                        WorkbenchSnapshotOutcome::Available {
                            snapshot: pruned.clone(),
                        },
                        marker.deadline(),
                        &clock,
                    )
                    .block_on()
                    .unwrap();
                ui.tick();
                let _ = mailbox.take_deposited_reply(&wait);
            }
            QueuedCommand::Refresh(marker) => {
                assert_eq!(
                    ui.state
                        .as_ref()
                        .unwrap()
                        .landing_destination()
                        .and_then(|location| location.terminal_context_id()),
                    Some(&context_id(30)),
                    "the keys head for the Area beside the one that left"
                );
                selected = true;
                mailbox.mark_refresh_in_flight(marker.generation()).unwrap();
                let wait = mailbox
                    .publish_refresh_result_before(
                        marker.generation(),
                        WorkbenchSnapshotOutcome::Available {
                            snapshot: pruned.clone(),
                        },
                        marker.deadline(),
                        &clock,
                    )
                    .block_on()
                    .unwrap();
                ui.tick();
                let _ = mailbox.take_deposited_reply(&wait);
            }
            _ => {}
        }
        mailbox.finish_lease(lease).unwrap();
        ui.tick();
        assert_eq!(ui.retirement_failure, None);
        if selected {
            break;
        }
    }
    assert!(selected, "the keys left the emptied Area");
}

/// At Compact the hidden sidebar's controls lead the shell's Tab row: the Areas the layout folds
/// still lead the Tab row that starts after them, by name.
#[test]
fn folded_areas_keep_their_names_beside_the_hidden_sidebars_controls() {
    let (ui, _mailbox, _clock, _elapsed) = super::ready::ready_ui_with_snapshot(two_docked_areas());
    let mut view = ClientView::new(80);
    view.machines.available = true;
    let mut terminal = ratatui::Terminal::new(ratatui::backend::TestBackend::new(80, 30)).unwrap();
    let mut hits = crate::tui_hit_map::HitMapBuilder::new();
    terminal
        .draw(|frame| {
            crate::tui_render::render_terminal_shell(
                frame,
                &view,
                crate::localization::Locale::EnUs,
                Some(ui.view()),
                &crate::tui_theme::Theme::terminal_native(),
                &mut hits,
            );
        })
        .unwrap();
    let buffer = terminal.backend().buffer();
    let row: String = (0..80).map(|x| buffer[(x, 0)].symbol()).collect();
    let toggle = row
        .find("[»]")
        .expect("the hidden sidebar's control leads the row");
    let name = row.find('‹').expect("the folded Area's name shows");
    assert!(toggle < name, "{row:?}");
}
