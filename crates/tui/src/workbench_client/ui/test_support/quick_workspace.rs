//! Clients with no Workspace, and the client half of the scenario in which Create Tab there
//! launches one: a host's tests run that over their own composition.

use super::super::control_steps::ClientControl;
use super::super::{
    ClientAction, CommandMailbox, ControllerMode, DisplayPhase, FrameIdentity, Geometry,
    MutationResult, QueuedCommand, RefreshDecision, UiReply, WorkbenchClientUi, WorkerEvent,
};
use super::workspace_setup::{finish_preparation, launched, place};
use super::{ComposedClient, canonical_snapshot, snapshot, workspace_close};
use crate::time::TestClock;
use crate::workbench_client::mailbox::test_support::BlockOn;
use orchbee_workbench_protocol::Snapshot;
use std::sync::Arc;

pub(in crate::workbench_client::ui) fn no_workspace()
-> (WorkbenchClientUi, Arc<CommandMailbox>, TestClock, Snapshot) {
    let mut snapshot = snapshot(0, 1);
    snapshot.navigation.workspaces.clear();
    snapshot.navigation.workspace_order.clear();
    snapshot.terminal_contexts.clear();
    let result = empty_ui(snapshot);
    assert!(result.0.view().no_current_workspace());
    assert_eq!(result.0.view().context_count(), 0);
    assert!(result.0.view().tab_create_target().is_none());
    result
}

pub(in crate::workbench_client::ui) fn empty_ui(
    snapshot: Snapshot,
) -> (WorkbenchClientUi, Arc<CommandMailbox>, TestClock, Snapshot) {
    let clock = crate::time::TestClock::new(Arc::new(std::sync::atomic::AtomicU64::new(0)));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let mut ui = WorkbenchClientUi::new(Arc::clone(&mailbox), clock.clock());
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::Bootstrap {
                selection: None,
                cache: crate::workbench_projection::project_native_context_tabs(
                    &snapshot,
                    &crate::workbench_projection::preferred_workspace_location(&snapshot).unwrap(),
                )
                .unwrap(),
            },
            super::super::super::mailbox::EventDeadline::Startup(
                clock.now() + crate::workbench_state::OPERATION_TOTAL,
            ),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    mailbox.take_deposited_reply(&wait).unwrap().unwrap();
    (ui, mailbox, clock, snapshot)
}

pub(in crate::workbench_client::ui) fn rendered_rows(buffer: &ratatui::buffer::Buffer) -> String {
    rendered_area(buffer, buffer.area)
}

pub(in crate::workbench_client::ui) fn rendered_area(
    buffer: &ratatui::buffer::Buffer,
    area: ratatui::layout::Rect,
) -> String {
    (area.y..area.bottom())
        .map(|y| {
            let mut row = String::new();
            let mut x = area.x;
            while x < area.right() {
                let symbol = buffer[(x, y)].symbol();
                row.push_str(symbol);
                x += u16::try_from(crate::terminal_text::display_width(symbol).max(1)).unwrap();
            }
            row
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn after_last_workspace_close() -> (
    WorkbenchClientUi,
    Arc<CommandMailbox>,
    TestClock,
    Snapshot,
    u64,
) {
    use crate::workbench_client::mailbox::EventDeadline;
    use crate::workbench_state::workspace_close::WorkspaceCloseStatus;
    use orchbee_workbench_protocol::{WorkbenchRevision, WorkbenchSnapshotOutcome};

    let (mut ui, mailbox, clock, mut snapshot) = empty_ui(canonical_snapshot(0, 1));
    let removed = snapshot.navigation.workspaces[0].clone();
    let lease = workspace_close::submit(&mut ui, &mailbox);
    let QueuedCommand::Refresh(marker) = lease.record() else {
        panic!("one last-Workspace Close");
    };
    let operation = marker.workspace_close().unwrap().clone();
    assert_eq!(
        mailbox
            .mark_refresh_in_flight(operation.generation)
            .unwrap(),
        MutationResult::Applied
    );
    assert!(
        mailbox
            .retain_workspace_close_result(&operation, workspace_close::receipt(&operation, true))
    );
    snapshot.revision = WorkbenchRevision::new(2);
    snapshot.navigation.workspaces.clear();
    snapshot.navigation.workspace_order.clear();
    snapshot
        .terminal_contexts
        .retain(|context| context.terminal_context_id != removed.terminal_context_id);
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::WorkspaceCloseResult {
                evidence: mailbox.workspace_close_worker_loss().unwrap(),
                outcome: Box::new(WorkbenchSnapshotOutcome::Available {
                    snapshot: snapshot.clone(),
                }),
                request_unknown: false,
            },
            EventDeadline::PlacementOnly(operation.deadlines.forward_cutoff()),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    let Some(UiReply::Refresh(settlement)) = mailbox.take_deposited_reply(&wait).unwrap() else {
        panic!("last-Workspace removal install");
    };
    assert_eq!(
        settlement.decision(),
        &RefreshDecision::SettledWithoutAttachment
    );
    mailbox.finish_lease(lease).unwrap();
    let status = ui.view();
    let status = status.workspace_close_status().unwrap();
    assert_eq!(status.status(), WorkspaceCloseStatus::Closed);
    assert_eq!(status.operation_id(), Some(&operation.request_id));
    assert_eq!(status.workspace_id(), Some(&removed.workspace_id));
    assert!(ui.view().no_current_workspace());
    assert!(ui.state.as_ref().unwrap().desired().is_none());
    assert!(mailbox.try_recv().unwrap().is_none());
    (ui, mailbox, clock, snapshot, operation.generation)
}

/// Create Tab with no Workspace launches one Workspace, and the shell's control tick installs it and
/// enters its exact terminal, unless newer focus intent came first.
pub fn empty_create_tab_shell_tick_installs_and_enters_its_exact_workspace_unless_newer_focus_wins<
    C: ComposedClient,
>(
    compose: impl Fn(WorkbenchClientUi, Option<ClientControl>) -> C,
) {
    use crate::client_view::ClientView;
    use crate::localization::Locale;
    use crate::tui_hit_map::HitMapBuilder;
    use crate::tui_theme::Theme;
    use crate::workbench_projection::ClientContextLocation;
    use crate::workbench_state::workspace_setup::SetupWorkerEvidence;
    use orchbee_client_exchange::workbench::workspace_setup::WorkbenchSetupCommit;
    use ratatui::{Terminal, backend::TestBackend, layout::Rect};

    for width in [80, 120] {
        for retained_close in [false, true] {
            for newer_focus in [false, true] {
                let (ui, mailbox, clock, snapshot, closed_generation) = if retained_close {
                    after_last_workspace_close()
                } else {
                    let (ui, mailbox, clock, snapshot) = no_workspace();
                    (ui, mailbox, clock, snapshot, 0)
                };
                let source = ui.state.as_ref().unwrap().cache().location().clone();
                assert_eq!(source, ClientContextLocation::NoWorkspace);
                let mut workbench_client = compose(ui, None);
                let mut view = ClientView::new(width);
                let transition = view.decide_action(ClientAction::CreateTab);
                let disposition = workbench_client
                    .ui_mut()
                    .apply_client_action(transition.action().unwrap());
                view.commit(transition, disposition);
                finish_preparation(
                    workbench_client.ui_mut(),
                    &mailbox,
                    &clock,
                    &snapshot,
                    false,
                );
                let lease = mailbox.try_recv().unwrap().unwrap();
                let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
                    panic!("one redirected WorkspaceLaunch, never TerminalOpen or Tab Create");
                };
                assert!(marker.0.generation > closed_generation);
                assert_eq!(marker.0.command.expected_revision, snapshot.revision);
                assert_eq!(
                    mailbox.mark_setup_in_flight(&marker.0).unwrap(),
                    MutationResult::Applied
                );
                let (committed, receipt) = launched(&snapshot, &lease);
                let WorkbenchSetupCommit::WorkspaceLaunched(expected) = &receipt else {
                    unreachable!();
                };
                let expected = expected.clone();
                let known = marker.0.known_commit(receipt.clone()).unwrap();
                if newer_focus {
                    let transition = view.decide_action(ClientAction::OpenWorkbenchNavigator);
                    let disposition = workbench_client
                        .ui_mut()
                        .apply_client_action(transition.action().unwrap());
                    view.commit(transition, disposition);
                    assert!(view.navigator_active());
                    // Even a refused action in the empty location is newer focus intent.
                    let transition = view.decide_action(ClientAction::SelectNextContext);
                    let disposition = workbench_client
                        .ui_mut()
                        .apply_client_action(transition.action().unwrap());
                    view.commit(transition, disposition);
                }
                workbench_client.client_control_tick(
                    &mut view,
                    Rect::new(0, 0, width, 24),
                    Locale::EnUs,
                );
                let wait = place(&mailbox, &clock, &lease, receipt, committed.clone());
                workbench_client.ui_mut().tick();
                let Some(UiReply::Refresh(settlement)) =
                    mailbox.take_deposited_reply(&wait).unwrap()
                else {
                    panic!("accepted launch must settle through the real membership install");
                };
                let native = workbench_client.ui_mut();
                let state = native.state.as_mut().unwrap();
                assert_eq!(state.cache().canonical_snapshot(), &committed);
                assert_eq!(committed.navigation.workspaces.len(), 1);
                assert_eq!(committed.terminal_contexts.len(), 1);
                assert_eq!(committed.terminal_contexts[0].tabs.len(), 1);
                assert_eq!(
                    state.cache().location(),
                    &ClientContextLocation::Workspace {
                        workspace_id: expected.workspace_id.clone(),
                        terminal_context_id: expected.terminal_context_id.clone(),
                    },
                    "the first launch replaces the now-invalid NoWorkspace location"
                );
                assert!(matches!(
                    settlement.decision(),
                    RefreshDecision::AttachRecovered(_)
                ));
                let key = state.desired().unwrap().clone();
                assert_eq!(key.anchor().tab_id(), &expected.tab_id);
                assert_eq!(key.panel(), &expected.panel_id);
                assert_eq!(
                    state
                        .selected_presentation(state.cache().tabs()[0].panel(0).unwrap())
                        .unwrap()
                        .presentation_id(),
                    &expected.presentation_id
                );
                assert!(
                    state.attached_key().is_none(),
                    "no inherited Controller grant"
                );
                assert!(
                    state
                        .pane_ref_for(&key)
                        .is_some_and(|pane| state.install_projection(&pane))
                );
                assert!(state.pane_ref_for(&key).is_some_and(|pane| {
                    state.record_setup_configuration(&pane, ControllerMode::ReadOnly, None)
                }));
                assert!(
                    state
                        .pane_ref_for(&key)
                        .is_some_and(|pane| state.stage_drawn_frame(&pane, FrameIdentity::new(1)))
                );
                assert!(state.pane_ref_for(&key).is_some_and(|pane| {
                    state.mark_feedback_accepted(&pane, FrameIdentity::new(1))
                }));
                assert!(
                    state
                        .pane_ref_for(&key)
                        .is_some_and(|pane| state.publish_ready(
                            &pane,
                            FrameIdentity::new(1),
                            ControllerMode::ReadOnly,
                            None
                        ))
                );
                assert!(state.workspace_close_status().is_none());
                assert!(state.retain_setup_worker(SetupWorkerEvidence::Known(known)));
                assert_eq!(view.project_quick_entry_pending(), !newer_focus);
                assert_eq!(view.navigator_active(), newer_focus);
                mailbox.finish_lease(lease).unwrap();
                workbench_client.client_control_tick(
                    &mut view,
                    Rect::new(0, 0, width, 24),
                    Locale::EnUs,
                );
                assert!(!view.project_quick_entry_pending());
                assert_eq!(view.navigator_active(), newer_focus);
                let native = workbench_client.ui_mut();
                assert!(
                    !native.take_project_quick_terminal_entry(),
                    "one terminal entry only"
                );
                assert!(native.state.as_ref().unwrap().invariant_holds());
                assert_eq!(native.view().phase(), DisplayPhase::Ready);
                if !newer_focus {
                    let observed = native.control_observation(false).unwrap().1;
                    let selected = observed.selection.unwrap();
                    assert_eq!(selected.terminal_context_id, expected.terminal_context_id);
                    assert_eq!(selected.tab_id, Some(expected.tab_id.clone()));
                    assert_eq!(selected.panel_id, Some(expected.panel_id.clone()));
                    let mut terminal = Terminal::new(TestBackend::new(width, 24)).unwrap();
                    terminal
                        .draw(|frame| {
                            crate::tui_render::render_terminal_shell(
                                frame,
                                &view,
                                Locale::EnUs,
                                Some(native.view()),
                                &Theme::terminal_native(),
                                &mut HitMapBuilder::new(),
                            );
                        })
                        .unwrap();
                    assert!(
                        !rendered_rows(terminal.backend().buffer())
                            .contains(Locale::EnUs.no_current_workspace())
                    );
                }
                assert!(
                    mailbox.try_recv().unwrap().is_none(),
                    "no replay or automatic extra launch"
                );
            }
        }
    }
}
