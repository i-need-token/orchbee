use super::*;
use crate::client_view::ClientAction;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{
    CommandLease, EventDeadline, MutationResult, QueuedCommand, UiReply, WorkerEvent,
};
use crate::workbench_client::ui::tests::publication_hint::{
    attach_split_peer, ready_split_ui, ready_split_ui_with_mode, ready_ui_over, split_snapshot,
    split_survivor_snapshot, starting_split_ui,
};
use crate::workbench_state::{
    ClientPhaseKind, ControllerMode, OPERATION_TOTAL, PaneFault, PaneRef, RefreshDecision,
};
use orchbee_client_server_protocol::ControllerId;
use orchbee_workbench_protocol::WorkbenchSnapshotOutcome;
use std::sync::atomic::Ordering;

fn ids(seed: u8) -> (WorkbenchTabId, WorkbenchPanelId) {
    let hex = format!("{seed:032x}");
    (
        WorkbenchTabId::parse(&hex).unwrap(),
        WorkbenchPanelId::parse(&hex).unwrap(),
    )
}

#[test]
fn attempts_for_one_pane_are_spaced_out_and_bounded_per_window() {
    let (tab, panel) = ids(1);
    let lost = Some((&tab, &panel));
    let mut recovery = ViewerRecovery::default();
    let opened = Instant::now();
    let mut lost_at = opened;
    for pause in PAUSES {
        assert!(!recovery.due(lost, lost_at));
        assert!(!recovery.due(lost, lost_at + pause - Duration::from_millis(1)));
        assert!(recovery.due(lost, lost_at + pause));
        recovery.admitted();
        // The attempt lands, and the viewer is lost again a second later.
        assert!(!recovery.due(None, lost_at + pause));
        lost_at += pause + Duration::from_secs(1);
    }
    assert!(!recovery.due(lost, lost_at));
    assert!(!recovery.due(lost, opened + WINDOW - Duration::from_millis(1)));

    // The window the first loss opened has closed: a fresh budget, after the first pause.
    let reopened = opened + WINDOW;
    assert!(!recovery.due(lost, reopened));
    assert!(recovery.due(lost, reopened + PAUSES[0]));
    // Local work holding the switch slot defers that attempt without spending it.
    let blocked = reopened + PAUSES[0];
    recovery.blocked(blocked);
    assert!(!recovery.due(lost, blocked + BLOCKED_RETRY - Duration::from_millis(1)));
    assert!(recovery.due(lost, blocked + BLOCKED_RETRY));
    recovery.admitted();
    let lost_again = blocked + BLOCKED_RETRY + Duration::from_secs(1);
    assert!(!recovery.due(lost, lost_again));
    assert!(!recovery.due(lost, lost_again + PAUSES[1] - Duration::from_millis(1)));
    assert!(recovery.due(lost, lost_again + PAUSES[1]));

    // Another pane's loss opens its own budget.
    let (tab, other) = ids(2);
    assert!(!recovery.due(Some((&tab, &other)), lost_again));
    assert!(recovery.due(Some((&tab, &other)), lost_again + PAUSES[0]));
}

/// Leases the queued commands, finishing sibling Polls as the executor finishes a stale one,
/// and answers the first Switch.
fn queued_switch(mailbox: &CommandMailbox) -> Option<CommandLease> {
    while let Some(lease) = mailbox.try_recv().unwrap() {
        match lease.record() {
            QueuedCommand::Poll(_) => mailbox.finish_lease(lease).unwrap(),
            QueuedCommand::Switch(_) => return Some(lease),
            _ => panic!("only sibling Polls and the re-attach are queued"),
        }
    }
    None
}

/// While the Server replaces its Worker, what is typed is dropped and no re-attach starts however
/// long it takes; serving again re-attaches the shown Tab at once, without the automatic pause.
#[test]
fn reconnecting_drops_typed_keys_and_serving_reattaches_at_once() {
    let controller = ControllerMode::Controlling(ControllerId::parse(&"33".repeat(16)).unwrap());
    let (mut ui, mailbox, clock, elapsed) = ready_split_ui_with_mode(controller);
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }

    ui.terminal_runtime
        .observe(TerminalRuntimeState::Reconnecting);
    ui.tick();
    assert!(
        ui.forward(b"typed while reconnecting"),
        "the keys are taken without a refusal notice"
    );
    while let Some(lease) = mailbox.try_recv().unwrap() {
        assert!(
            !matches!(lease.record(), QueuedCommand::Input(_)),
            "nothing typed while reconnecting is sent"
        );
        mailbox.finish_lease(lease).unwrap();
    }

    let focus = ui.state.as_ref().unwrap().focus_pane_ref().unwrap();
    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: focus.clone(),
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(ui.state.as_ref().unwrap().focused_viewer_lost());
    let lost_at = elapsed.load(Ordering::SeqCst);
    elapsed.store(lost_at + 10_000, Ordering::SeqCst);
    ui.tick();
    assert!(
        queued_switch(&mailbox).is_none(),
        "no attempt starts while the Worker is replaced"
    );

    ui.terminal_runtime.observe(TerminalRuntimeState::Serving);
    ui.tick();
    let lease = queued_switch(&mailbox).expect("the re-attach once the Server serves");
    let QueuedCommand::Switch(marker) = lease.record() else {
        unreachable!("queued_switch answers a Switch");
    };
    let selected = marker.target().selected().key();
    assert_eq!(selected.tab_id(), focus.pane().tab_id());
    assert_eq!(selected.panel(), focus.pane().panel());
    assert!(selected.generation() > focus.pane().generation());
    assert!(ui.state.as_ref().unwrap().invariant_holds());
}

/// While the shown Workspace's machine serves none of its terminals, what is typed there is
/// dropped, never sent late, and no re-attach starts however long it takes; once its node serves
/// again, the shown Tab re-attaches at once, as serving again does. Both locales name the state.
#[test]
fn an_unreachable_machine_drops_typed_keys_and_its_return_reattaches_at_once() {
    use crate::localization::{Locale, PersistentStatus};
    use orchbee_workbench_protocol::{
        Directory, TerminalRuntimeMachine, TerminalRuntimeMachineState, WorkbenchDirectoryId,
        WorkbenchDirectoryPath, WorkbenchMachineId, WorkerId,
    };
    let machine = WorkbenchMachineId::parse(&format!("{:032x}", 4_001)).unwrap();
    let directory = WorkbenchDirectoryId::parse(&format!("{:032x}", 4_002)).unwrap();
    let mut snapshot = split_snapshot(1);
    snapshot.navigation.directories.push(Directory {
        directory_id: directory.clone(),
        worker_id: WorkerId::parse(&format!("{:032x}", 4_003)).unwrap(),
        path: WorkbenchDirectoryPath::parse("/home/build").unwrap(),
        machine: Some(machine.clone()),
    });
    snapshot.navigation.workspaces[0].primary_directory_id = Some(directory);
    let controller = ControllerMode::Controlling(ControllerId::parse(&"33".repeat(16)).unwrap());
    let (mut ui, mailbox, clock, elapsed) = ready_ui_over(&snapshot, controller);
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }

    ui.terminal_runtime
        .observe_machines(vec![TerminalRuntimeMachine {
            machine: machine.clone(),
            state: TerminalRuntimeMachineState::Disconnected,
            holder: None,
        }]);
    ui.tick();
    assert_eq!(
        ui.view().machine_runtime(),
        Some(TerminalRuntimeMachineState::Disconnected)
    );
    for (locale, state) in [
        (Locale::EnUs, "Machine disconnected"),
        (Locale::ZhCn, "机器已断开"),
    ] {
        let status = ui.view().status(locale, 120);
        assert_eq!(
            status.persistent,
            Some(PersistentStatus::MachineDisconnected)
        );
        assert!(status.text.ends_with(state), "{}", status.text);
    }
    assert!(
        ui.forward(b"typed while disconnected"),
        "the keys are taken without a refusal notice"
    );
    while let Some(lease) = mailbox.try_recv().unwrap() {
        assert!(
            !matches!(lease.record(), QueuedCommand::Input(_)),
            "nothing typed while the machine is disconnected is sent"
        );
        mailbox.finish_lease(lease).unwrap();
    }

    let focus = ui.state.as_ref().unwrap().focus_pane_ref().unwrap();
    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: focus.clone(),
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(ui.state.as_ref().unwrap().focused_viewer_lost());
    let lost_at = elapsed.load(Ordering::SeqCst);
    elapsed.store(lost_at + 10_000, Ordering::SeqCst);
    ui.tick();
    assert!(
        queued_switch(&mailbox).is_none(),
        "no attempt starts while the machine is unreachable"
    );

    ui.terminal_runtime.observe_machines(Vec::new());
    ui.tick();
    assert_eq!(ui.view().machine_runtime(), None);
    let lease = queued_switch(&mailbox).expect("the re-attach once the node serves again");
    let QueuedCommand::Switch(marker) = lease.record() else {
        unreachable!("queued_switch answers a Switch");
    };
    let selected = marker.target().selected().key();
    assert_eq!(selected.tab_id(), focus.pane().tab_id());
    assert_eq!(selected.panel(), focus.pane().panel());
    assert!(ui.state.as_ref().unwrap().invariant_holds());
}

/// A window that draws two docked Areas of Tabs side by side, the first with the focus.
struct TwoAreas {
    ui: WorkbenchClientUi,
    mailbox: Arc<CommandMailbox>,
    clock: crate::time::TestClock,
    elapsed: Arc<std::sync::atomic::AtomicU64>,
}

impl TwoAreas {
    fn new(session: orchbee_workbench_protocol::Snapshot) -> Self {
        let (ui, mailbox, clock, elapsed) =
            crate::workbench_client::ui::tests::ready::ready_ui_with_snapshot(session);
        let mut window = Self {
            ui,
            mailbox,
            clock,
            elapsed,
        };
        window.draws();
        window
    }

    /// Observes a frame, which gives the Area without the focus its viewers.
    fn draws(&mut self) {
        let shell = crate::client_view::ClientView::new(220);
        self.ui
            .observe_layout_focus(&crate::tui_layout::project_shell_areas(
                ratatui::layout::Rect::new(0, 0, 220, 36),
                self.ui.view().sidebar_surface(shell.sidebar_surface()),
            ));
        let drawn = self.ui.view().companion_geometries(
            crate::host_graphics::WindowDimensions {
                columns: 220,
                rows: 36,
                pixel_width: 1760,
                pixel_height: 576,
            },
            &shell,
        );
        self.ui.observe_companion_panes(&drawn);
    }

    /// What the companion lane asked the executor to attach since the last look.
    fn asked(&self) -> Vec<PaneRef> {
        let mut asked = Vec::new();
        while let Some(lease) = self.mailbox.try_recv().unwrap() {
            if let QueuedCommand::ReconcileCompanions(marker) = lease.record() {
                asked.extend(marker.targets().iter().map(|pane| pane.pane_ref().clone()));
            }
            self.mailbox.finish_lease(lease).unwrap();
        }
        asked
    }

    fn fails(&mut self, key: &PaneRef, fault: PaneFault) {
        let key = key.clone();
        self.mailbox
            .publish_notice_before(
                WorkerEvent::PaneFailed { key, fault },
                self.clock.now() + OPERATION_TOTAL,
                &self.clock,
            )
            .block_on()
            .unwrap();
        self.ui.tick();
    }

    /// The machine of the Session's terminals goes away, or serves them again.
    fn machine(&mut self, away: bool) {
        use orchbee_workbench_protocol::{
            TerminalRuntimeMachine, TerminalRuntimeMachineState, WorkbenchMachineId,
        };
        let away = away.then(|| TerminalRuntimeMachine {
            machine: WorkbenchMachineId::parse(&format!("{:032x}", 4_003)).unwrap(),
            state: TerminalRuntimeMachineState::Disconnected,
            holder: None,
        });
        self.ui
            .terminal_runtime
            .observe_machines(away.into_iter().collect());
    }

    /// Moves the focus to the Area beside it, as a click into it does while it can keep the viewers.
    fn focuses_beside(&mut self) -> bool {
        let beside = crate::client_context::ClientContextLocation::Workspace {
            workspace_id: self
                .ui
                .state
                .as_ref()
                .unwrap()
                .cache()
                .canonical_snapshot()
                .navigation
                .workspaces[0]
                .workspace_id
                .clone(),
            terminal_context_id: crate::workbench_state::test_support::context_id(30),
        };
        self.ui.swap_area_focus(&beside).is_some()
    }
}

/// The terminals this window draws without the focus lose their viewers with their machine, and
/// nothing asks for them while it is away. Its return attaches all of them again, though nothing
/// about the drawn Areas changed; a focus that moves onto one earlier takes its viewer through an
/// ordinary selection.
#[test]
fn a_returned_machine_reattaches_the_terminals_without_the_focus() {
    use crate::workbench_state::test_support::{terminal_id, two_docked_areas, worker_id};
    use orchbee_workbench_protocol::PresentationBinding;
    let mut session = two_docked_areas();
    let mut terminals = 1_024..;
    session.terminal_contexts[1].tabs[0]
        .root
        .visit_presentations_mut(&mut |presentation| {
            presentation.binding = Some(PresentationBinding {
                terminal_id: terminal_id(terminals.next().unwrap()),
                worker_id: worker_id(1_003),
            });
        });
    let mut window = TwoAreas::new(session);
    let panes = window.asked();
    let [lost, refused] = panes.as_slice() else {
        panic!("the Area beside draws two terminals: {panes:?}");
    };

    // One had its viewer for longer than the lane's episode lasts, the other never got one.
    let wait = window
        .mailbox
        .publish_event_before(
            WorkerEvent::Attached {
                key: lost.clone(),
                projection: crate::terminal_projection::TerminalProjection::new(
                    orchbee_terminal_protocol::AttachmentId::parse(&format!("{:032x}", 4_001))
                        .unwrap(),
                    orchbee_terminal_protocol::HostEpoch::parse(&format!("{:032x}", 4_002))
                        .unwrap(),
                ),
            },
            EventDeadline::Forward(window.clock.now() + OPERATION_TOTAL),
            &window.clock,
        )
        .block_on()
        .unwrap();
    window.ui.tick();
    assert!(
        window
            .mailbox
            .take_deposited_reply(&wait)
            .unwrap()
            .is_some()
    );
    let episode = u64::try_from(OPERATION_TOTAL.as_millis()).unwrap();
    window.elapsed.fetch_add(episode + 1, Ordering::SeqCst);
    window.machine(true);
    window.fails(lost, PaneFault::ViewerLost);
    window.fails(refused, PaneFault::AttachUnavailable);
    window.asked();
    window.ui.tick();
    assert!(
        window.asked().is_empty(),
        "nothing serves them while the machine is away"
    );
    // The one that found nothing asks again after a pause, and not on every tick.
    window.elapsed.fetch_add(300, Ordering::SeqCst);
    window.ui.tick();
    assert_eq!(window.asked(), std::slice::from_ref(refused));
    window.fails(refused, PaneFault::AttachUnavailable);
    window.ui.tick();
    assert!(window.asked().is_empty());
    assert!(!window.focuses_beside());

    window.machine(false);
    window.ui.tick();
    assert_eq!(window.asked(), panes);
    assert!(window.ui.state.as_ref().unwrap().invariant_holds());
}

/// A terminal that lost its viewer with the focus on it, as when its machine goes away, shows again
/// by itself after the focus moved to the Area beside it: at once where something serves it, and
/// with its machine's return otherwise.
#[test]
fn a_terminal_the_focus_left_without_its_viewer_attaches_beside_it() {
    let mut window = TwoAreas::new(crate::workbench_state::test_support::two_docked_areas());
    let left = window.ui.state.as_ref().unwrap().focus_pane_ref().unwrap();
    window.asked();
    window.machine(true);
    window.fails(&left, PaneFault::ViewerLost);
    assert!(window.focuses_beside());
    window.draws();
    assert_eq!(window.asked(), std::slice::from_ref(&left));

    // Nothing serves it until the machine is back, however often it asks.
    let episode = u64::try_from(OPERATION_TOTAL.as_millis()).unwrap();
    for _ in 0..=PAUSES.len() {
        window.fails(&left, PaneFault::AttachUnavailable);
        window.asked();
        window.elapsed.fetch_add(episode + 1, Ordering::SeqCst);
        window.ui.tick();
    }
    assert!(window.asked().is_empty());
    window.machine(false);
    window.ui.tick();
    assert_eq!(window.asked(), [left]);
    assert!(window.ui.state.as_ref().unwrap().invariant_holds());
}

#[test]
fn a_terminal_its_machine_stopped_drops_typed_keys_and_never_reattaches() {
    use crate::localization::Locale;
    use orchbee_workbench_protocol::{
        Directory, TerminalRuntimeMachine, TerminalRuntimeMachineState, TerminalRuntimeStop,
        TerminalRuntimeStopReason, WorkbenchDirectoryId, WorkbenchDirectoryPath,
        WorkbenchMachineId, WorkerId,
    };
    let machine = WorkbenchMachineId::parse(&format!("{:032x}", 4_001)).unwrap();
    let directory = WorkbenchDirectoryId::parse(&format!("{:032x}", 4_002)).unwrap();
    let mut snapshot = split_snapshot(1);
    snapshot.navigation.directories.push(Directory {
        directory_id: directory.clone(),
        worker_id: WorkerId::parse(&format!("{:032x}", 4_003)).unwrap(),
        path: WorkbenchDirectoryPath::parse("/home/build").unwrap(),
        machine: Some(machine.clone()),
    });
    snapshot.navigation.workspaces[0].primary_directory_id = Some(directory);
    let controller = ControllerMode::Controlling(ControllerId::parse(&"33".repeat(16)).unwrap());
    let (mut ui, mailbox, clock, elapsed) = ready_ui_over(&snapshot, controller);
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }

    // The node's Worker is lost, and the Server reaches the machine again.
    ui.terminal_runtime
        .observe_machines(vec![TerminalRuntimeMachine {
            machine: machine.clone(),
            state: TerminalRuntimeMachineState::Reconnecting,
            holder: None,
        }]);
    ui.tick();
    let focus = ui.state.as_ref().unwrap().focus_pane_ref().unwrap();
    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: focus.clone(),
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(ui.state.as_ref().unwrap().focused_viewer_lost());

    // The machine answers that its person reclaimed the node: the stop arrives, and the machine is
    // no longer named.
    let presentation = {
        let state = ui.state.as_ref().unwrap();
        state
            .shown_presentation_id(state.focus_panel_id().unwrap())
            .unwrap()
            .clone()
    };
    ui.terminal_runtime.observe_stops(vec![TerminalRuntimeStop {
        presentation_id: presentation,
        machine: machine.clone(),
        reason: TerminalRuntimeStopReason::Reclaimed,
    }]);
    ui.terminal_runtime.observe_machines(Vec::new());
    ui.tick();
    assert_eq!(ui.view().machine_runtime(), None);
    for (locale, state) in [
        (Locale::EnUs, "Stopped by its machine"),
        (Locale::ZhCn, "被所在的机器停止"),
    ] {
        let status = ui.view().status(locale, 120);
        assert!(status.text.ends_with(state), "{}", status.text);
    }
    assert!(
        ui.forward(b"typed after the reclaim"),
        "the keys are taken without a refusal notice"
    );
    let lost_at = elapsed.load(Ordering::SeqCst);
    elapsed.store(lost_at + 10_000, Ordering::SeqCst);
    ui.tick();
    while let Some(lease) = mailbox.try_recv().unwrap() {
        assert!(
            !matches!(
                lease.record(),
                QueuedCommand::Input(_) | QueuedCommand::Switch(_)
            ),
            "nothing is sent to a stopped terminal, and nothing re-attaches it"
        );
        mailbox.finish_lease(lease).unwrap();
    }
}

/// A terminal its machine stopped for good shows only its stop, also while its viewer still holds
/// a frame, as between a machine's removal and its node ending the terminal: nothing of that frame
/// shows in the Panel, and no cursor.
#[test]
fn a_terminal_its_machine_stopped_shows_nothing_of_its_frame() {
    use crate::client_view::ClientView;
    use crate::localization::Locale;
    use crate::tui_hit_map::HitMapBuilder;
    use crate::workbench_client::ui::test_support::{controlling_ui, frame, install_projection};
    use orchbee_workbench_protocol::{
        TerminalRuntimeStop, TerminalRuntimeStopReason, WorkbenchMachineId,
    };
    use ratatui::{Terminal, backend::TestBackend, layout::Rect};

    const FRAME: &str = "▒";
    let (width, height) = (120, 30);
    let (mut ui, _, _, _) = controlling_ui();
    let view = ClientView::new(width);
    let theme = crate::tui_theme::Theme::terminal_native();
    let areas = crate::tui_layout::project_shell_areas(
        Rect::new(0, 0, width, height),
        view.sidebar_surface(),
    );
    let pane = crate::tui_layout::arranged_pane_area(&areas, &ui.view()).unwrap();
    let key = install_projection(&mut ui, None, 0);
    let projection = ui
        .projections
        .iter_mut()
        .find(|projection| projection.key == key)
        .unwrap();
    // Every cell of the frame holds a glyph no notice uses, under a visible cursor.
    let mut content = frame(&projection.value, 0, false, pane.height);
    content.geometry.columns = pane.width;
    content.geometry.rows = pane.height;
    for row in &mut content.rows {
        for cell in &mut row.cells {
            cell.text = FRAME.into();
        }
    }
    projection.value.install_frame_for_test(content);
    // The frame cells inside the Panel, and whether the cursor shows.
    let draw = |ui: &WorkbenchClientUi| {
        let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
        let mut hits = HitMapBuilder::new();
        terminal
            .draw(|frame| {
                crate::tui_render::render_terminal_shell(
                    frame,
                    &view,
                    Locale::EnUs,
                    Some(ui.view()),
                    &theme,
                    &mut hits,
                );
            })
            .unwrap();
        let buffer = terminal.backend().buffer();
        let shown = (pane.y..pane.bottom())
            .flat_map(|y| (pane.x..pane.right()).map(move |x| (x, y)))
            .filter(|position| buffer[*position].symbol() == FRAME)
            .count();
        (shown, terminal.backend().cursor_visible())
    };
    let (shown, cursor) = draw(&ui);
    assert!(
        shown > 0 && cursor,
        "the live terminal draws its frame and cursor"
    );

    let presentation = {
        let state = ui.state.as_ref().unwrap();
        state
            .shown_presentation_id(state.focus_panel_id().unwrap())
            .unwrap()
            .clone()
    };
    ui.terminal_runtime.observe_stops(vec![TerminalRuntimeStop {
        presentation_id: presentation,
        machine: WorkbenchMachineId::parse(&format!("{:032x}", 4_101)).unwrap(),
        reason: TerminalRuntimeStopReason::Removed,
    }]);
    ui.tick();
    assert!(ui.view().focused_machine_stop().is_some());
    assert_eq!(
        draw(&ui),
        (0, false),
        "nothing of the frame and no cursor shows"
    );
}

/// The focus leaves a terminal its machine stopped for a live sibling, by key or by click, and
/// comes back to it, while nothing is sent to that terminal and nothing attaches it again.
#[test]
fn the_focus_leaves_a_terminal_its_machine_stopped_and_comes_back() {
    use crate::client_view::PanelDirection;
    use crate::workbench_client::ui::control_steps::{ControlStep, StepProgress};
    use crate::workbench_client::ui::tests::publication_hint::attach_split_peer_with_mode;
    use orchbee_workbench_protocol::{
        ClientViewControl, ClientViewIntent, ClientViewSequence, Directory, TerminalRuntimeStop,
        TerminalRuntimeStopReason, WorkbenchClientId, WorkbenchDirectoryId, WorkbenchDirectoryPath,
        WorkbenchMachineId, WorkbenchRequestId, WorkerId,
    };
    let machine = WorkbenchMachineId::parse(&format!("{:032x}", 4_001)).unwrap();
    let directory = WorkbenchDirectoryId::parse(&format!("{:032x}", 4_002)).unwrap();
    let mut snapshot = split_snapshot(1);
    snapshot.navigation.directories.push(Directory {
        directory_id: directory.clone(),
        worker_id: WorkerId::parse(&format!("{:032x}", 4_003)).unwrap(),
        path: WorkbenchDirectoryPath::parse("/home/build").unwrap(),
        machine: Some(machine.clone()),
    });
    snapshot.navigation.workspaces[0].primary_directory_id = Some(directory);
    let controller = ControllerMode::Controlling(ControllerId::parse(&"33".repeat(16)).unwrap());
    let (mut ui, mailbox, clock, elapsed) = ready_ui_over(&snapshot, controller.clone());
    attach_split_peer_with_mode(&mut ui, &mailbox, &clock, controller);
    let (stopped, focus, presentation) = {
        let state = ui.state.as_ref().unwrap();
        let panel = state.focus_panel_id().unwrap().clone();
        let presentation = state.shown_presentation_id(&panel).unwrap().clone();
        (panel, state.focus_pane_ref().unwrap(), presentation)
    };

    // The machine's person reclaims it: the focused viewer is lost and the stop arrives.
    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: focus.clone(),
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.terminal_runtime.observe_stops(vec![TerminalRuntimeStop {
        presentation_id: presentation,
        machine,
        reason: TerminalRuntimeStopReason::Reclaimed,
    }]);
    ui.tick();
    let nothing_reaches_the_stopped_terminal = |ui: &mut WorkbenchClientUi| {
        let lost_at = elapsed.load(Ordering::SeqCst);
        elapsed.store(lost_at + 10_000, Ordering::SeqCst);
        ui.tick();
        while let Some(lease) = mailbox.try_recv().unwrap() {
            match lease.record() {
                QueuedCommand::Input(_) | QueuedCommand::Switch(_) => {
                    panic!("nothing is sent to a stopped terminal, and nothing re-attaches it")
                }
                QueuedCommand::ReconcilePanes(marker) => assert!(
                    marker
                        .targets()
                        .iter()
                        .all(|target| target.pane_ref().pane() != focus.pane()),
                    "reconcile leaves the stopped terminal out"
                ),
                _ => {}
            }
            mailbox.finish_lease(lease).unwrap();
        }
    };
    nothing_reaches_the_stopped_terminal(&mut ui);
    assert_eq!(
        ui.state.as_ref().unwrap().phase_kind(),
        ClientPhaseKind::SelectedWithoutAttachment
    );

    // `Ctrl+b →` moves the focus to the live sibling, and a click brings it back.
    ui.apply_client_action(ClientAction::MovePanelFocus(PanelDirection::Right));
    let state = ui.state.as_ref().unwrap();
    assert_ne!(state.focus_panel_id(), Some(&stopped));
    assert_eq!(state.phase_kind(), ClientPhaseKind::Ready);
    ui.apply_client_action(ClientAction::FocusPanel(stopped.clone()));
    let state = ui.state.as_ref().unwrap();
    assert_eq!(state.focus_panel_id(), Some(&stopped));
    assert_eq!(
        state.phase_kind(),
        ClientPhaseKind::SelectedWithoutAttachment
    );
    assert!(mailbox.is_closed().is_none(), "the Client goes on");
    assert!(
        ui.forward(b"typed on the stopped terminal"),
        "the keys are taken without a refusal notice"
    );
    nothing_reaches_the_stopped_terminal(&mut ui);

    // A focus request from the command line finds the Client settled, not busy, and moves it.
    let (command, live) = {
        let state = ui.state.as_ref().unwrap();
        let tab = &state.cache().tabs()[0];
        let live = (0..tab.panel_count())
            .filter_map(|index| tab.panel(index))
            .map(|panel| panel.panel_id().clone())
            .find(|panel| panel != &stopped)
            .unwrap();
        let command = ClientViewControl {
            operation_id: WorkbenchRequestId::parse(&format!("{:032x}", 4_004)).unwrap(),
            client_id: WorkbenchClientId::parse(&format!("{:032x}", 4_005)).unwrap(),
            expected_view_revision: ClientViewSequence::new(1).unwrap(),
            minimum_workbench_revision: state.cache().revision(),
            intent: ClientViewIntent::Panel {
                terminal_context_id: state.cache().terminal_context_id().unwrap().clone(),
                tab_id: tab.tab_id().clone(),
                panel_id: live.clone(),
            },
        };
        (command, live)
    };
    assert_eq!(ui.dismiss_focus_modes(&command), Ok(false));
    assert!(matches!(
        ui.control_step(&command, &mut StepProgress::default()),
        ControlStep::Changed
    ));
    assert_eq!(ui.state.as_ref().unwrap().focus_panel_id(), Some(&live));
}

/// Serving again also re-attaches a shown Tab whose focus kept its viewer while a sibling lost
/// its own, and the Client goes on.
#[test]
fn serving_again_reattaches_a_tab_whose_sibling_lost_its_viewer() {
    let (mut ui, mailbox, clock, _elapsed) = ready_split_ui();
    attach_split_peer(&mut ui, &mailbox, &clock);
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }
    let state = ui.state.as_ref().unwrap();
    let focus = state.focus_pane_ref().unwrap();
    let peer = state.cache().tabs()[0].panel(1).unwrap().panel_id().clone();
    let peer = state.pane_by_panel(&peer).unwrap().pane_ref();
    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: peer,
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(!ui.retirement_requested());

    ui.terminal_runtime
        .observe(TerminalRuntimeState::Reconnecting);
    ui.tick();
    ui.terminal_runtime.observe(TerminalRuntimeState::Serving);
    ui.tick();
    let lease = queued_switch(&mailbox).expect("the re-attach once the Server serves");
    let QueuedCommand::Switch(marker) = lease.record() else {
        unreachable!("queued_switch answers a Switch");
    };
    assert_eq!(
        marker.target().selected().key().panel(),
        focus.pane().panel()
    );
    assert!(!ui.retirement_requested());
    assert!(ui.state.as_ref().unwrap().invariant_holds());
}

/// The lost pane's split sibling keeps its viewer, so the re-attach first cleans up that live
/// sibling under the old anchor, then attaches the lost panel under the new one.
#[test]
fn a_lost_focused_viewer_reattaches_its_own_panel_after_a_pause() {
    let (mut ui, mailbox, clock, elapsed) = ready_split_ui();
    attach_split_peer(&mut ui, &mailbox, &clock);
    let peer = ui.state.as_ref().unwrap().cache().tabs()[0]
        .panel(1)
        .unwrap()
        .panel_id()
        .clone();
    ui.apply_client_action(ClientAction::FocusPanel(peer.clone()));
    let focus = ui.state.as_ref().unwrap().focus_pane_ref().unwrap();
    assert_eq!(focus.pane().panel(), &peer);
    assert!(queued_switch(&mailbox).is_none());

    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: focus.clone(),
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(ui.state.as_ref().unwrap().focused_viewer_lost());
    let lost_at = elapsed.load(Ordering::SeqCst);
    elapsed.store(lost_at + 299, Ordering::SeqCst);
    ui.tick();
    assert!(
        queued_switch(&mailbox).is_none(),
        "the re-attach waits out its pause"
    );

    elapsed.store(lost_at + 300, Ordering::SeqCst);
    ui.tick();
    let lease = queued_switch(&mailbox).expect("the automatic re-attach");
    let QueuedCommand::Switch(marker) = lease.record() else {
        unreachable!("queued_switch answers a Switch");
    };
    let selected = marker.target().selected().key();
    assert_eq!(selected.tab_id(), focus.pane().tab_id());
    assert_eq!(selected.panel(), &peer, "the lost panel stays focused");
    assert!(selected.generation() > focus.pane().generation());
    let state = ui.state.as_ref().unwrap();
    assert_eq!(state.desired(), Some(selected));
    assert!(!state.focused_viewer_lost());
    assert!(state.invariant_holds());

    let target = marker.target().clone();
    let permit = mailbox
        .authorize_switch_snapshot(&lease, &target, &clock)
        .unwrap()
        .unwrap();
    mailbox.answer_switch_snapshot(permit).unwrap();
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::SwitchSnapshotResult {
                marker: target.selected().key().clone(),
                outcome: WorkbenchSnapshotOutcome::Available {
                    snapshot: split_snapshot(1),
                },
            },
            EventDeadline::PlacementOnly(target.deadlines().forward_cutoff()),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(
        mailbox.is_closed().is_none(),
        "the live sibling never costs the Client"
    );
    let UiReply::Switch(settlement) = mailbox.take_deposited_reply(&wait).unwrap().unwrap() else {
        panic!("switch settlement");
    };
    let RefreshDecision::Cleanup(cleanup) = settlement.decision() else {
        panic!("the live sibling is cleaned up before the attach");
    };
    assert_eq!(cleanup.old(), focus.pane().anchor());
    let permit = mailbox
        .authorize_switch_cleanup(&lease, cleanup, cleanup.old(), &clock)
        .unwrap()
        .expect("the re-attach owns its cleanup");
    assert!(mailbox.answer_switch_cleanup(permit, true).unwrap());
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::MembershipDetached {
                cleanup: cleanup.clone(),
                detached: cleanup.old().clone(),
            },
            EventDeadline::TotalCleanup(cleanup.deadlines().total()),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    let UiReply::Switch(settlement) = mailbox.take_deposited_reply(&wait).unwrap().unwrap() else {
        panic!("membership settlement");
    };
    let RefreshDecision::AttachRecovered(attach) = settlement.decision() else {
        panic!("the lost panel attaches again");
    };
    let attached = attach.selected().key();
    assert_eq!(attached.tab_id(), focus.pane().tab_id());
    assert_eq!(attached.panel(), &peer, "the lost panel stays focused");
    assert!(attached.generation() >= target.selected().key().generation());
    mailbox.finish_lease(lease).unwrap();
    assert!(mailbox.is_closed().is_none());
    assert!(!ui.retirement_requested());
    assert!(ui.state.as_ref().unwrap().invariant_holds());

    // One attempt per loss: the landing switch is never doubled.
    elapsed.store(lost_at + 10_000, Ordering::SeqCst);
    ui.tick();
    assert!(queued_switch(&mailbox).is_none());
    assert!(mailbox.is_closed().is_none());
}

/// A focused terminal can be gone before its removal is published, so its Attach fails and the
/// focus parks while its split sibling attaches and keeps polling. The publication that removes
/// the parked panel cleans up that live sibling and lands on the surviving panel.
#[test]
fn removing_a_focus_parked_by_a_failed_attach_keeps_the_client() {
    let (mut ui, mailbox, clock, _elapsed) = starting_split_ui();
    let state = ui.state.as_ref().unwrap();
    let focus = state.focus_pane_ref().unwrap();
    let provenance = state.focus_record().unwrap().provenance().clone();
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::SetupWithoutAttachment {
                key: focus.clone(),
                target_index: 0,
                target_provenance: provenance,
                no_room: false,
            },
            EventDeadline::Forward(clock.now() + OPERATION_TOTAL),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
    let state = ui.state.as_ref().unwrap();
    assert_eq!(
        state.phase_kind(),
        ClientPhaseKind::RetryableAttachUnavailable
    );
    assert_eq!(
        state.focus_record().unwrap().fault(),
        Some(PaneFault::AttachUnavailable)
    );
    attach_split_peer(&mut ui, &mailbox, &clock);
    let peer = ui.state.as_ref().unwrap().cache().tabs()[0]
        .panel(1)
        .unwrap()
        .panel_id()
        .clone();
    ui.tick();
    let mut polled = None;
    while let Some(lease) = mailbox.try_recv().unwrap() {
        if let QueuedCommand::Poll(poll) = lease.record() {
            polled = Some(poll.key().pane().panel().clone());
        }
        mailbox.finish_lease(lease).unwrap();
    }
    assert_eq!(polled.as_ref(), Some(&peer), "the sibling keeps polling");

    ui.state.as_mut().unwrap().note_publication_hint();
    ui.tick();
    let lease = mailbox
        .try_recv()
        .unwrap()
        .expect("the publication's Refresh");
    let QueuedCommand::Refresh(marker) = lease.record() else {
        panic!("one Refresh marker");
    };
    assert_eq!(
        mailbox.mark_refresh_in_flight(marker.generation()).unwrap(),
        MutationResult::Applied
    );
    let wait = mailbox
        .publish_refresh_result_before(
            marker.generation(),
            WorkbenchSnapshotOutcome::Available {
                snapshot: split_survivor_snapshot(2, 1),
            },
            marker.deadline(),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert_eq!(
        mailbox.is_closed(),
        None,
        "a parked focus never costs the Client"
    );
    let Some(UiReply::Refresh(settlement)) = mailbox.take_deposited_reply(&wait).unwrap() else {
        panic!("refresh settlement");
    };
    let RefreshDecision::Cleanup(cleanup) = settlement.decision() else {
        panic!("the live sibling is cleaned up before the install");
    };
    assert_eq!(cleanup.old(), focus.pane().anchor());
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::MembershipDetached {
                cleanup: cleanup.clone(),
                detached: cleanup.old().clone(),
            },
            EventDeadline::TotalCleanup(cleanup.deadlines().total()),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    let Some(UiReply::Membership(settlement)) = mailbox.take_deposited_reply(&wait).unwrap() else {
        panic!("membership settlement");
    };
    let RefreshDecision::AttachRecovered(attach) = settlement.decision() else {
        panic!("the surviving panel attaches");
    };
    assert_eq!(attach.selected().key().panel(), &peer);
    mailbox.finish_lease(lease).unwrap();
    assert_eq!(mailbox.is_closed(), None);
    assert!(!ui.retirement_requested());
    assert!(ui.state.as_ref().unwrap().invariant_holds());
}

/// A background Tab close keeps its record while the Server closes that Tab. A focused viewer
/// lost meanwhile parks beside the close instead of costing the Client, and its automatic
/// re-attach waits for the close.
#[test]
fn a_focused_viewer_lost_beside_a_background_close_parks() {
    use crate::workbench_client::ui::test_support::{controlling_ui, install_projection};
    use crate::workbench_state::CloseResult;
    use orchbee_client_exchange::workbench::WorkbenchTabCloseAccepted;
    let (mut ui, mailbox, clock, elapsed) = controlling_ui();
    ui.idle_close = false;
    let focus = install_projection(&mut ui, Some((0, false, 24)), 0);
    let background = ui.state.as_ref().unwrap().cache().tabs()[1]
        .tab_id()
        .clone();
    assert!(
        ui.request_close_set(std::slice::from_ref(&background))
            .is_some()
    );
    let token = ui.view().close_confirmation().unwrap().token();
    ui.state
        .as_mut()
        .unwrap()
        .acknowledge_close_draw(Some(token), None);
    let _ = ui.confirm_close();
    let lease = loop {
        let lease = mailbox.try_recv().unwrap().expect("the background close");
        if matches!(lease.record(), QueuedCommand::Close(_)) {
            break lease;
        }
        mailbox.finish_lease(lease).unwrap();
    };
    let QueuedCommand::Close(marker) = lease.record() else {
        unreachable!("the loop answers a Close")
    };
    let operation = marker.operation().clone();
    assert_eq!(
        mailbox.mark_close_in_flight(&operation).unwrap(),
        MutationResult::Applied
    );
    let wait = mailbox
        .publish_close_result_before(
            operation.clone(),
            CloseResult::Accepted(WorkbenchTabCloseAccepted {
                close_request_id: orchbee_workbench_protocol::WorkbenchRequestId::parse(&format!(
                    "{:032x}",
                    61_001
                ))
                .unwrap(),
                terminal_context_id: operation.key().target().terminal_context_id().clone(),
                tab_id: background.clone(),
                accepted_revision: operation.selection().base_revision(),
            }),
            operation.deadline(),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
    mailbox.finish_lease(lease).unwrap();
    assert!(ui.view().tab_leaving(&background));

    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: focus.clone(),
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert_eq!(
        mailbox.is_closed(),
        None,
        "a background close never costs the Client"
    );
    let state = ui.state.as_ref().unwrap();
    assert!(state.focused_viewer_lost());
    assert_eq!(state.focus_pane_ref(), Some(focus));
    assert!(
        state.view().tab_leaving(&background),
        "the close keeps its record"
    );

    elapsed.fetch_add(300, Ordering::SeqCst);
    ui.tick();
    assert!(
        ui.state.as_ref().unwrap().focused_viewer_lost(),
        "the re-attach waits for the close"
    );
    assert_eq!(mailbox.is_closed(), None);
    assert!(ui.state.as_ref().unwrap().invariant_holds());
}

/// A set the Server closes holds back no other work: a focused viewer lost while the Client
/// follows the set parks instead of costing the Client, the members stay out of the strip, and the
/// automatic re-attach goes without waiting for the set.
#[test]
fn a_focused_viewer_lost_beside_a_tab_set_parks_and_reattaches() {
    use crate::workbench_client::ui::test_support::{controlling_ui_with, install_projection};
    use crate::workbench_state::{CloseOperationKind, CloseResult};
    use orchbee_workbench_protocol::{
        TabSetCloseAction, TabSetCloseMember, TabSetCloseOutcome, TabSetCloseStatus, WorkbenchLabel,
    };
    let (mut ui, mailbox, clock, elapsed) = controlling_ui_with(3);
    ui.idle_close = false;
    let focus = install_projection(&mut ui, Some((0, false, 24)), 0);
    let members: Vec<_> = ui.state.as_ref().unwrap().cache().tabs()[1..]
        .iter()
        .map(|tab| tab.tab_id().clone())
        .collect();
    assert!(ui.request_close_set(&members).is_some());
    let token = ui.view().close_confirmation().unwrap().token();
    ui.state
        .as_mut()
        .unwrap()
        .acknowledge_close_draw(Some(token), None);
    let _ = ui.confirm_close();
    let lease = loop {
        let lease = mailbox.try_recv().unwrap().expect("the set Start");
        if matches!(lease.record(), QueuedCommand::Close(_)) {
            break lease;
        }
        mailbox.finish_lease(lease).unwrap();
    };
    let QueuedCommand::Close(marker) = lease.record() else {
        unreachable!("the loop answers a Close")
    };
    let operation = marker.operation().clone();
    let CloseOperationKind::TabSet(TabSetCloseAction::Start {
        terminal_context_id,
        condition,
        tab_ids,
        ..
    }) = operation.kind().clone()
    else {
        panic!("several Tabs close as one Server operation")
    };
    assert_eq!(
        mailbox.mark_close_in_flight(&operation).unwrap(),
        MutationResult::Applied
    );
    let accepted = CloseResult::TabSet(TabSetCloseOutcome::Available {
        terminal_context_id,
        condition,
        status: TabSetCloseStatus::Pending {},
        members: tab_ids
            .into_iter()
            .map(|tab_id| TabSetCloseMember {
                tab_id,
                label: WorkbenchLabel::parse("member").unwrap(),
                close: None,
                absent: false,
            })
            .collect(),
    });
    let wait = mailbox
        .publish_close_result_before(operation.clone(), accepted, operation.deadline(), &clock)
        .block_on()
        .unwrap();
    ui.tick();
    assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
    mailbox.finish_lease(lease).unwrap();
    assert!(members.iter().all(|tab| ui.view().tab_leaving(tab)));

    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: focus.clone(),
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert_eq!(mailbox.is_closed(), None, "a set never costs the Client");
    let state = ui.state.as_ref().unwrap();
    assert!(state.focused_viewer_lost());
    assert_eq!(state.focus_pane_ref(), Some(focus));
    assert!(members.iter().all(|tab| state.view().tab_leaving(tab)));

    elapsed.fetch_add(300, Ordering::SeqCst);
    ui.tick();
    let mut switched = false;
    while let Some(lease) = mailbox.try_recv().unwrap() {
        if matches!(lease.record(), QueuedCommand::Switch(_)) {
            switched = true;
            break;
        }
        mailbox.finish_lease(lease).unwrap();
    }
    assert!(switched, "the re-attach does not wait for the set");
    assert_eq!(mailbox.is_closed(), None);
}

/// A rename draft can stay open for a long time. A focused viewer lost meanwhile parks beside the
/// draft instead of costing the Client, and its automatic re-attach waits for the draft.
#[test]
fn a_focused_viewer_lost_under_a_rename_draft_parks() {
    use crate::workbench_client::ui::test_support::{controlling_ui, install_projection};
    let (mut ui, mailbox, clock, elapsed) = controlling_ui();
    let focus = install_projection(&mut ui, Some((0, false, 24)), 0);
    assert!(ui.request_rename_draft().is_some());

    mailbox
        .publish_notice_before(
            WorkerEvent::PaneFailed {
                key: focus.clone(),
                fault: PaneFault::ViewerLost,
            },
            clock.now() + OPERATION_TOTAL,
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert_eq!(
        mailbox.is_closed(),
        None,
        "a rename draft never costs the Client"
    );
    let state = ui.state.as_ref().unwrap();
    assert!(state.focused_viewer_lost());
    assert_eq!(state.focus_pane_ref(), Some(focus));
    assert!(state.rename_draft().is_some(), "the draft stays open");

    elapsed.fetch_add(300, Ordering::SeqCst);
    ui.tick();
    assert!(
        ui.state.as_ref().unwrap().focused_viewer_lost(),
        "the re-attach waits for the draft"
    );

    ui.state.as_mut().unwrap().cancel_rename_draft();
    elapsed.fetch_add(100, Ordering::SeqCst);
    ui.tick();
    let mut switched = false;
    while let Some(lease) = mailbox.try_recv().unwrap() {
        if matches!(lease.record(), QueuedCommand::Switch(_)) {
            switched = true;
            break;
        }
        mailbox.finish_lease(lease).unwrap();
    }
    assert!(switched, "the re-attach follows the cancelled draft");
}

/// Each running terminal names the runtime state after its Tab's label, and once the Server gave
/// up, the status notice names the key that leaves the view as dispatch resolves it, in both
/// locales. `ORCHBEE_TUI_CAPTURE_DIR` keeps each screen as evidence.
#[test]
fn reconnecting_and_given_up_name_their_state_in_each_locale() {
    use crate::client_view::ClientView;
    use crate::localization::Locale;
    use crate::tui_hit_map::HitMapBuilder;
    use ratatui::{Terminal, backend::TestBackend};

    let (mut ui, _, _, _) = ready_split_ui();
    let (width, height) = (160, 30);
    for state in [
        TerminalRuntimeState::Reconnecting,
        TerminalRuntimeState::GivenUp,
    ] {
        ui.terminal_runtime.observe(state);
        ui.tick();
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let view = ClientView::new(width);
            let theme = crate::tui_theme::Theme::terminal_native();
            let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
            let mut hits = HitMapBuilder::new();
            terminal
                .draw(|frame| {
                    crate::tui_render::render_terminal_shell(
                        frame,
                        &view,
                        locale,
                        Some(ui.view()),
                        &theme,
                        &mut hits,
                    );
                })
                .unwrap();
            let buffer = terminal.backend().buffer();
            let screen: String = (0..height)
                .flat_map(|y| (0..width).map(move |x| (x, y)))
                .map(|position| buffer[position].symbol())
                .collect::<String>()
                .replace(' ', "");
            let stated = |text: &str| screen.contains(&text.replace(' ', ""));
            match state {
                TerminalRuntimeState::Reconnecting => {
                    assert!(stated(&locale.terminal_reconnecting(None)), "{screen}");
                    // The description wraps inside each pane; its opening words lead its first row.
                    let opening: String = locale
                        .terminal_reconnecting_description()
                        .chars()
                        .take(12)
                        .collect();
                    assert!(stated(&opening), "{screen}");
                }
                _ => {
                    assert!(stated(&locale.terminal_cant_reconnect(None)), "{screen}");
                    let exit = view
                        .bindings()
                        .shell_bindings("", crate::client_view::LabelStyle::for_host())
                        .exit;
                    assert!(!exit.is_empty() && stated(&exit), "{screen}");
                }
            }
            crate::tui_render::test_capture::capture_screen(
                &mut terminal,
                &format!("terminal-runtime-{state:?}-{locale:?}"),
                locale,
                &theme,
            );
        }
    }
}

/// Each terminal follows its own machine's node rather than its Workspace's: on a Workspace of this
/// computer, the focused terminal on a disconnected machine says so and drops what is typed there,
/// while its neighbor on this computer shows nothing.
#[test]
fn each_terminal_follows_its_own_machine() {
    use crate::localization::{Locale, PersistentStatus};
    use orchbee_workbench_protocol::{
        PanelNode, TerminalRuntimeMachine, TerminalRuntimeMachineState, WorkbenchMachineId,
        WorkbenchPlacement,
    };
    let machine = WorkbenchMachineId::parse(&format!("{:032x}", 4_001)).unwrap();
    let mut snapshot = split_snapshot(1);
    let PanelNode::Split { children, .. } = &mut snapshot.terminal_contexts[0].tabs[0].root else {
        unreachable!("the fixture splits its Tab");
    };
    let [first, peer] = &mut **children;
    let (PanelNode::Panel(placed_panel), PanelNode::Panel(neighbor_panel)) =
        (&mut first.node, &peer.node)
    else {
        unreachable!("the fixture's slots are Panels");
    };
    let (placed, neighbor) = (&placed_panel.panel_id, &neighbor_panel.panel_id);
    let primary_presentation = &mut placed_panel
        .content
        .terminal_mut()
        .expect("the fixture's Panel holds a terminal")
        .primary_presentation;
    primary_presentation.machine = Some(WorkbenchPlacement::Machine(machine.clone()));
    let (placed, neighbor) = (placed.clone(), neighbor.clone());
    let controller = ControllerMode::Controlling(ControllerId::parse(&"33".repeat(16)).unwrap());
    let (mut ui, mailbox, _clock, _elapsed) = ready_ui_over(&snapshot, controller);
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }
    assert_eq!(ui.state.as_ref().unwrap().focus_panel_id(), Some(&placed));

    ui.terminal_runtime
        .observe_machines(vec![TerminalRuntimeMachine {
            machine,
            state: TerminalRuntimeMachineState::Disconnected,
            holder: None,
        }]);
    ui.tick();
    assert_eq!(
        ui.view().panel_machine_runtime(&placed),
        Some(TerminalRuntimeMachineState::Disconnected)
    );
    assert_eq!(ui.view().panel_machine_runtime(&neighbor), None);
    assert_eq!(
        ui.view().status(Locale::EnUs, 120).persistent,
        Some(PersistentStatus::MachineDisconnected)
    );
    assert!(ui.forward(b"typed on the disconnected machine"));
    while let Some(lease) = mailbox.try_recv().unwrap() {
        assert!(
            !matches!(lease.record(), QueuedCommand::Input(_)),
            "nothing typed while the terminal's machine is disconnected is sent"
        );
        mailbox.finish_lease(lease).unwrap();
    }
}
