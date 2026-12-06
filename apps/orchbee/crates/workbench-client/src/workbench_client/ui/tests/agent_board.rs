//! The Start Agent picker's UI-seam tests: the presentation index is fed only by snapshots the
//! session actually accepted — through bootstrap and every snapshot-bearing applier — and the
//! picker's capture is exact to its open episode.

use super::super::*;
use crate::local_client::test_support::server::adjustable_operation_clock;
use crate::workbench_client::mailbox::EventDeadline;
use crate::workbench_client::mailbox::test_support::BlockOn;
use orchbee_workbench_protocol::*;
use std::sync::Arc;
use std::sync::atomic::AtomicU64;

mod captures;

fn key(code: crate::client_view::KeyCode) -> crate::client_view::KeyEvent {
    crate::client_view::KeyEvent::press(code, crate::client_view::Modifiers::NONE)
}

fn presentation(id: u64) -> String {
    format!("{id:032x}")
}

fn fixture() -> (
    WorkbenchClientUi,
    Arc<CommandMailbox>,
    crate::local_client::LocalOperationClock,
) {
    let clock = adjustable_operation_clock(Arc::new(AtomicU64::new(0)));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let ui = WorkbenchClientUi::new(Arc::clone(&mailbox), clock.clone());
    (ui, mailbox, clock)
}

fn bootstrap(ui: &mut WorkbenchClientUi, mailbox: &CommandMailbox, clock: &LocalOperationClock) {
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::Bootstrap {
                selection: None,
                cache: crate::workbench_projection::project_preferred_workspace(
                    &super::super::tests::membership::snapshot(1, 1),
                )
                .unwrap(),
            },
            EventDeadline::Startup(clock.now() + crate::workbench_state::OPERATION_TOTAL),
            clock,
        )
        .block_on()
        .unwrap();
    assert!(ui.tick());
    assert!(matches!(
        mailbox.take_deposited_reply(&wait).unwrap(),
        Some(UiReply::BootstrapApplied(_))
    ));
}

/// Drives the bootstrap's focus pane through the test-path setup chain to
/// `Ready` — the phase `open_navigator`'s refresh admission requires.
fn ready(ui: &mut WorkbenchClientUi) {
    let state = ui.state.as_mut().unwrap();
    let key = state.desired().unwrap().clone();
    assert!(state.install_projection_t(&key));
    assert!(state.record_setup_configuration_t(&key, ControllerMode::ReadOnly, None));
    assert!(state.stage_drawn_frame_t(&key, FrameIdentity::new(1)));
    assert!(state.mark_feedback_accepted_t(&key, FrameIdentity::new(1)));
    assert!(state.publish_ready_t(&key, FrameIdentity::new(1), ControllerMode::ReadOnly, None));
}

#[test]
fn bootstrap_feeds_the_index_only_through_the_accepted_cache() {
    let (mut ui, mailbox, clock) = fixture();
    assert!(
        ui.agent_index
            .placement_by_presentation(&presentation(0x3ea))
            .is_none()
    );
    bootstrap(&mut ui, &mailbox, &clock);
    // `snapshot(1, ·)` paints one tab: presentation 0x3ea (1002) on tab
    // 0x3e8, panel 0x3e9 — the index resolves the stable identity to the
    // exact canonical placement.
    let placement = ui
        .agent_index
        .placement_by_presentation(&presentation(0x3ea))
        .expect("the bootstrap snapshot's presentation resolves");
    assert_eq!(
        placement.tab_id,
        WorkbenchTabId::parse(&format!("{:032x}", 0x3e8)).unwrap()
    );
    assert_eq!(
        placement.panel_id,
        WorkbenchPanelId::parse(&format!("{:032x}", 0x3e9)).unwrap()
    );
    // An identity the snapshot never painted resolves to nothing.
    assert!(
        ui.agent_index
            .placement_by_presentation(&presentation(0x9ff))
            .is_none()
    );
}

#[test]
fn an_accepted_refresh_rebuilds_but_an_unaccepted_snapshot_never_feeds() {
    let (mut ui, mailbox, clock) = fixture();
    bootstrap(&mut ui, &mailbox, &clock);
    ready(&mut ui);
    // An accepted refresh snapshot rebuilds the index: `snapshot(2, ·)`
    // adds the second tab's presentation 0x3f4 (1012).
    let (lease, wait) = super::super::tests::membership::place_refresh(
        &mut ui,
        &mailbox,
        &clock,
        super::super::tests::membership::snapshot(2, 2),
    );
    assert!(ui.tick());
    mailbox.take_deposited_reply(&wait).unwrap();
    assert!(
        ui.agent_index
            .placement_by_presentation(&presentation(0x3f4))
            .is_some(),
        "the accepted snapshot's new presentation resolves"
    );
    mailbox.finish_lease(lease).unwrap();
    // A snapshot-bearing reply the session does not accept for the
    // flight — here a generation that is not the pending refresh's —
    // is refused at admission as a protocol fault: it never becomes an
    // event at all, so it can never reach the index.
    ui.open_navigator();
    let lease = mailbox.try_recv().unwrap().expect("Refresh queued");
    let QueuedCommand::Refresh(marker) = lease.record() else {
        panic!("Refresh only");
    };
    assert_eq!(
        mailbox.mark_refresh_in_flight(marker.generation()).unwrap(),
        MutationResult::Applied
    );
    let published = mailbox
        .publish_refresh_result_before(
            marker.generation() + 7,
            WorkbenchSnapshotOutcome::Available {
                snapshot: super::super::tests::membership::snapshot(3, 9),
            },
            marker.deadline(),
            &clock,
        )
        .block_on();
    assert_eq!(
        published.unwrap_err().closed_failure(),
        Some(CarrierFailure::Protocol),
        "a generation the flight never staged is refused at admission"
    );
    // `snapshot(3, ·)` would add presentation 0x3fe (1022); the refused
    // reply leaves the accepted placements intact and adds nothing.
    assert!(
        ui.agent_index
            .placement_by_presentation(&presentation(0x3f4))
            .is_some(),
        "accepted placements survive the refused reply"
    );
    assert!(
        ui.agent_index
            .placement_by_presentation(&presentation(0x3fe))
            .is_none()
    );
}

#[test]
fn exact_board_capture_is_fail_closed_during_pending_and_suspended_recovery() {
    let (mut ui, _mailbox, _clock) = fixture();
    ui.board.open_picker(None, false, Default::default());
    let stale = ui.board.episode();
    ui.board.close();
    ui.board.open_picker(None, false, Default::default());
    let episode = ui.board.episode();
    assert_ne!(episode, stale);

    assert!(!ui.capture_agent_board_key(stale, &key(crate::client_view::KeyCode::Esc)));
    assert!(
        ui.board.is_open(),
        "a stale owner cannot close this episode"
    );
    assert!(ui.capture_agent_board_key(episode, &key(crate::client_view::KeyCode::Enter)));
    assert!(ui.board.is_open(), "Pending ordinary input is swallowed");

    let actual = ui.agent_board_view().unwrap().actual_draw(4).unwrap();
    ui.after_agent_board_draw(Some(AgentBoardDraw::Presented(actual)));
    assert!(ui.board.input_context().unwrap().interactive());
    assert_eq!(
        ui.board
            .settle_draw(Some(AgentBoardDraw::NotPresented(episode))),
        Some(crate::tui_presentation::GeometrySettlement::Suspended)
    );
    assert!(!ui.board.input_context().unwrap().interactive());
    assert!(ui.capture_agent_board_key(episode, &key(crate::client_view::KeyCode::Enter)));
    assert!(ui.board.is_open(), "Suspended activation remains inert");
    assert!(ui.capture_agent_board_key(episode, &key(crate::client_view::KeyCode::Esc)));
    assert!(
        !ui.board.is_open(),
        "the declared local recovery exit remains live"
    );
}
