use super::*;
use crate::client_context::ClientMemberTarget;
use crate::client_view::{ClientAction, PanelDirection};
use crate::time::TestClock;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{CommandMailbox, EventDeadline, QueuedCommand, WorkerEvent};
use crate::workbench_client::ui::tests::publication_hint::{ready_ui_over, split_snapshot};
use crate::workbench_projection::project_preferred_workspace;
use crate::workbench_state::{ControllerMode, PanelIntent};
use orchbee_client_server_protocol::Geometry;
use orchbee_workbench_protocol::{
    PanelNode, Presentation, PresentationLaunchFailure, Snapshot, WorkbenchDirectoryPath,
};
use std::sync::{Arc, atomic::AtomicU64};

/// `split_snapshot` with its second leaf held by a restore that found its saved directory gone.
fn held_peer_snapshot() -> Snapshot {
    let mut snapshot = split_snapshot(1);
    let PanelNode::Split { children, .. } = &mut snapshot.terminal_contexts[0].tabs[0].root else {
        unreachable!("the split fixture");
    };
    let PanelNode::Panel(found_panel) = &mut children[1].node else {
        unreachable!("the split fixture's second leaf");
    };
    let Some(found_terminal) = found_panel
        .contents
        .iter_mut()
        .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
    else {
        unreachable!("the split fixture's second leaf");
    };
    let primary_presentation = &mut found_terminal.primary_presentation;
    primary_presentation.binding = None;
    primary_presentation.launch_failure =
        Some(Box::new(PresentationLaunchFailure::directory_unavailable(
            WorkbenchDirectoryPath::parse("C:/saved/a").unwrap(),
            false,
        )));
    snapshot
}

/// A Client started on a child terminal of `split_snapshot`'s first Panel, held by a restore that
/// found its saved directory gone, beside that Panel's live main terminal.
fn held_child_ui() -> (
    WorkbenchClientUi,
    Arc<CommandMailbox>,
    TerminalPresentationId,
) {
    let mut snapshot = split_snapshot(1);
    let tab = snapshot.terminal_contexts[0].tabs[0].tab_id.clone();
    let PanelNode::Split { children, .. } = &mut snapshot.terminal_contexts[0].tabs[0].root else {
        unreachable!("the split fixture");
    };
    let PanelNode::Panel(found_panel) = &mut children[0].node else {
        unreachable!("the split fixture's first leaf");
    };
    let Some(found_terminal) = found_panel
        .contents
        .iter_mut()
        .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
    else {
        unreachable!("the split fixture's first leaf");
    };
    let panel_id = &mut found_panel.panel_id;
    let primary_presentation = &mut found_terminal.primary_presentation;
    let child_presentations = &mut found_terminal.child_presentations;
    let child = TerminalPresentationId::parse(&format!("{:032x}", 3_020)).unwrap();
    child_presentations.push(Presentation {
        presentation_id: child.clone(),
        label: "child".into(),
        binding: None,
        launch_failure: Some(Box::new(PresentationLaunchFailure::directory_unavailable(
            WorkbenchDirectoryPath::parse("C:/saved/child").unwrap(),
            false,
        ))),
        ..primary_presentation.clone()
    });
    let selection = ClientMemberTarget {
        tab,
        panel: panel_id.clone(),
        presentation: child.clone(),
    };
    let clock = TestClock::new(Arc::new(AtomicU64::new(0)));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let mut ui = WorkbenchClientUi::new(Arc::clone(&mailbox), clock.clock());
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::Bootstrap {
                selection: Some(selection),
                cache: project_preferred_workspace(&snapshot).unwrap(),
            },
            EventDeadline::Startup(clock.now() + crate::workbench_state::OPERATION_TOTAL),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
    (ui, mailbox, child)
}

/// The next queued Panel command, past every other command.
fn next_panel_close(mailbox: &CommandMailbox) -> (PanelIntent, Option<TerminalPresentationId>) {
    loop {
        let lease = mailbox.try_recv().unwrap().expect("a queued Panel command");
        if let QueuedCommand::Panel(marker) = lease.record() {
            let operation = marker.operation();
            return (operation.intent().clone(), operation.child_close().cloned());
        }
        mailbox.finish_lease(lease).unwrap();
    }
}

/// The placeholder's Close closes the terminal it holds: a held child terminal closes alone, at once
/// unless the Server finds it running, leaving the Panel and its main terminal; a held main terminal
/// closes with its Panel.
#[test]
fn the_placeholder_close_closes_a_held_child_alone_and_a_held_main_terminal_with_its_panel() {
    let (mut ui, mailbox, child) = held_child_ui();
    ui.idle_close = true;
    let state = ui.state.as_ref().unwrap();
    assert_eq!(state.focused_member().unwrap().presentation, child);
    assert_eq!(
        state.phase_kind(),
        ClientPhaseKind::SelectedWithoutAttachment
    );
    let panel = state.cache().tabs()[0].panel(0).unwrap();
    assert!(
        ui.view()
            .held_restore(panel)
            .is_some_and(|held| held.actions.contains(&HeldRestoreAction::Close))
    );

    // Tab twice reaches Close, after Retry and Start in home folder; Enter activates it.
    assert_eq!(ui.held_restore_key(b"\t\t\r"), Some(true));
    assert!(ui.view().panel_close_confirmation().is_none());
    assert_eq!(
        next_panel_close(&mailbox),
        (PanelIntent::CloseIfIdle, Some(child)),
        "the child closes alone"
    );

    let (mut ui, _mailbox, _clock, _elapsed) =
        ready_ui_over(&held_peer_snapshot(), ControllerMode::ReadOnly);
    let held = ui.state.as_ref().unwrap().cache().tabs()[0]
        .panel(1)
        .unwrap()
        .panel_id()
        .clone();
    ui.apply_client_action(ClientAction::FocusPanel(held));
    assert_eq!(ui.held_restore_key(b"\t\t\r"), Some(true));
    let state = ui.state.as_ref().unwrap();
    assert!(
        state
            .view()
            .panel_close_confirmation()
            .is_some_and(|confirmation| confirmation.child().is_none()),
        "the main terminal closes with its Panel"
    );
}

/// Focus reaches a held Panel from its live split sibling by panel identity (a pointer press or
/// `panel focus`) and by direction (`Ctrl+B` and an arrow key). Either way the held Panel is
/// selected without attaching: the Client stays connected, the sibling keeps its viewer, the
/// placeholder shows with keyboard focus and takes the keys, and focus returns to the sibling.
#[test]
fn a_held_panel_focused_from_its_live_sibling_keeps_the_client_and_shows_its_placeholder() {
    let routes: [fn(&WorkbenchPanelId) -> ClientAction; 2] = [
        |held| ClientAction::FocusPanel(held.clone()),
        |_| ClientAction::MovePanelFocus(PanelDirection::Right),
    ];
    for route in routes {
        let (mut ui, mailbox, _clock, _elapsed) =
            ready_ui_over(&held_peer_snapshot(), ControllerMode::ReadOnly);
        let state = ui.state.as_ref().unwrap();
        let live = state.focus_panel_id().unwrap().clone();
        let live_ref = state.focus_pane_ref().unwrap();
        let held = state.cache().tabs()[0].panel(1).unwrap().panel_id().clone();

        ui.apply_client_action(route(&held));

        assert_eq!(mailbox.is_closed(), None, "the Client stays connected");
        assert!(ui.retirement_failure.is_none());
        let state = ui.state.as_ref().unwrap();
        assert_eq!(state.focus_panel_id(), Some(&held));
        assert_eq!(
            state.phase_kind(),
            ClientPhaseKind::SelectedWithoutAttachment
        );
        assert!(
            state.pane_attached(&live_ref),
            "the sibling keeps its viewer"
        );
        assert!(state.invariant_holds());
        let placeholder = |ui: &WorkbenchClientUi| {
            let panel = ui.state.as_ref().unwrap().cache().tabs()[0]
                .panel(1)
                .unwrap();
            ui.view().held_restore(panel).and_then(|held| held.focused)
        };
        let before = placeholder(&ui).expect("the focused placeholder shows");
        assert_eq!(ui.held_restore_key(b"\t"), Some(true));
        assert_ne!(
            placeholder(&ui),
            Some(before),
            "the placeholder takes the keys"
        );

        ui.apply_client_action(ClientAction::FocusPanel(live.clone()));
        assert_eq!(mailbox.is_closed(), None);
        let state = ui.state.as_ref().unwrap();
        assert_eq!(state.focus_panel_id(), Some(&live));
        assert_eq!(state.focus_pane_ref(), Some(live_ref));
        assert_eq!(state.phase_kind(), ClientPhaseKind::Ready);
    }
}
