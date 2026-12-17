//! Background publication reads, as another Workspace's continuous output keeps them in flight,
//! never disable, drop, or misroute what the user asked for.
use super::super::*;
use super::context_selection::snapshot;
use crate::time::TestClock;
use crate::workbench_client::ContextNavigationAdmission as Admission;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{CommandLease, EventDeadline};
use crate::workbench_projection::ClientContextTarget;
use orchbee_client_server_protocol::ControllerId;
use orchbee_workbench_protocol::*;
use std::sync::atomic::AtomicU64;

fn controlling() -> (WorkbenchClientUi, Arc<CommandMailbox>, TestClock) {
    let clock = TestClock::new(Arc::new(AtomicU64::new(0)));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let mut ui = WorkbenchClientUi::new(Arc::clone(&mailbox), clock.clock());
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::Bootstrap {
                selection: None,
                cache: crate::workbench_projection::project_preferred_workspace(&snapshot(false))
                    .unwrap(),
            },
            EventDeadline::Startup(clock.now() + crate::workbench_state::OPERATION_TOTAL),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    mailbox.take_deposited_reply(&wait).unwrap().unwrap();
    let geometry = Geometry::new(80, 24, 8, 16).unwrap();
    let mode = ControllerMode::Controlling(ControllerId::parse(&format!("{:032x}", 8)).unwrap());
    let state = ui.state.as_mut().unwrap();
    let key = state.desired().unwrap().clone();
    assert!(state.install_projection_t(&key));
    assert!(state.record_setup_configuration_t(&key, mode.clone(), Some(geometry)));
    assert!(state.stage_drawn_frame_t(&key, FrameIdentity::new(1)));
    assert!(state.mark_feedback_accepted_t(&key, FrameIdentity::new(1)));
    assert!(state.publish_ready_t(&key, FrameIdentity::new(1), mode, Some(geometry)));
    (ui, mailbox, clock)
}

fn target(ui: &WorkbenchClientUi, index: usize) -> ClientContextTarget {
    ClientContextTarget {
        session_id: ui.view().navigation_session().unwrap().clone(),
        location: ui.view().context_at(index).unwrap().location().clone(),
    }
}

/// Starts the publication read that another Workspace's output keeps in flight.
pub(in crate::workbench_client::ui) fn background_read(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
) -> CommandLease {
    ui.state.as_mut().unwrap().note_publication_hint();
    ui.tick();
    let lease = mailbox
        .try_recv()
        .unwrap()
        .expect("background publication read");
    assert!(matches!(lease.record(), QueuedCommand::Refresh(_)));
    lease
}

/// Settles a leased background read. While output continues, the next commit's hint is already
/// pending when the result applies, so another read is due at once.
pub(in crate::workbench_client::ui) fn settle_background_read(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
    clock: &TestClock,
    lease: CommandLease,
    snapshot: Snapshot,
    output_continues: bool,
) {
    let QueuedCommand::Refresh(marker) = lease.record() else {
        panic!("publication read");
    };
    assert_eq!(
        mailbox.mark_refresh_in_flight(marker.generation()).unwrap(),
        MutationResult::Applied
    );
    let wait = mailbox
        .publish_refresh_result_before(
            marker.generation(),
            WorkbenchSnapshotOutcome::Available { snapshot },
            marker.deadline(),
            clock,
        )
        .block_on()
        .unwrap();
    if output_continues {
        ui.state.as_mut().unwrap().note_publication_hint();
    }
    ui.tick();
    assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
    mailbox.finish_lease(lease).unwrap();
}

/// O-9: a click on another Workspace is admitted but its refresh has not landed, so focus still
/// names the pane being left. Typed bytes must reach no pane rather than that one.
#[test]
fn typed_input_never_reaches_the_workspace_an_admitted_switch_is_leaving() {
    let (mut ui, mailbox, _) = controlling();
    let leaving = ui.state.as_ref().unwrap().focus_pane_ref().unwrap();
    assert!(
        ui.forward(b"x"),
        "input reaches the focused pane before navigation"
    );
    let input = mailbox.try_recv().unwrap().unwrap();
    assert!(matches!(input.record(), QueuedCommand::Input(_)));
    mailbox.finish_lease(input).unwrap();

    let destination = target(&ui, 1);
    assert_eq!(ui.navigate_context(&destination), Admission::Admitted);
    assert_eq!(
        ui.state.as_ref().unwrap().focus_pane_ref(),
        Some(leaving),
        "focus moves only when the switch lands"
    );
    for bytes in [b"abc".as_slice(), b"\x1b[200~ls\x1b[201~", b"\r"] {
        assert!(
            !ui.forward(bytes),
            "{bytes:?} must not reach the Workspace the user is leaving"
        );
    }
    let lease = mailbox.try_recv().unwrap().expect("the switch's own read");
    assert!(
        matches!(lease.record(), QueuedCommand::Refresh(_)),
        "no Input was queued behind the switch"
    );
}

/// O-9: with output in another Workspace, a background read is in flight whenever a sidebar click
/// arrives, and a new one used to start the moment the previous one settled. The Shell retries
/// the queued click every loop; it must be admitted once the read in flight settles.
#[test]
fn continuous_background_reads_never_starve_a_requested_switch() {
    let (mut ui, mailbox, clock) = controlling();
    let destination = target(&ui, 1);
    let read = background_read(&mut ui, &mailbox);
    assert_eq!(ui.navigate_context(&destination), Admission::Busy);
    settle_background_read(&mut ui, &mailbox, &clock, read, snapshot(false), true);
    assert_eq!(
        ui.navigate_context(&destination),
        Admission::Admitted,
        "no further background read may start ahead of the waiting switch"
    );
    let lease = mailbox.try_recv().unwrap().expect("the switch's own read");
    let QueuedCommand::Refresh(marker) = lease.record() else {
        panic!("context selection is Snapshot-only");
    };
    assert!(
        marker.context_deadlines().is_some(),
        "the slot went to the switch, not to another background read"
    );
}

/// 问题 5 and O-2: a background read is not the user's refresh. Divider drags and Worktree
/// sources stay available through it; only the Client's own refresh reports Busy.
#[test]
fn background_reads_keep_divider_and_worktree_sources_available() {
    use orchbee_workbench_protocol::ClientViewPhase;
    let (mut ui, mailbox, clock) = controlling();
    let phase = |ui: &WorkbenchClientUi| ui.control_observation(false).unwrap().1.phase;
    assert_eq!(phase(&ui), ClientViewPhase::Ready);
    let read = background_read(&mut ui, &mailbox);
    assert_eq!(
        phase(&ui),
        ClientViewPhase::Ready,
        "a divider drag is not refused as Busy while another Workspace prints"
    );
    assert!(
        ui.state.as_ref().unwrap().worktree_origin().is_some(),
        "a Worktree listing reply is not reported as a changed source"
    );
    settle_background_read(&mut ui, &mailbox, &clock, read, snapshot(false), false);
    // The Client's own refresh still owns the slot and is Busy.
    assert_eq!(ui.navigate_context(&target(&ui, 1)), Admission::Admitted);
    assert_eq!(phase(&ui), ClientViewPhase::Busy);
    assert!(ui.state.as_ref().unwrap().worktree_origin().is_none());
}

/// F-1 and O-2: a click switched Workspace, and its tab strip already shows while its terminal
/// still attaches. `Ctrl+b D` and `Ctrl+b O` pressed then wait for the switch instead of being
/// refused as busy or not ready, and the close request starts once the switch lands.
#[test]
fn close_and_worktree_keys_wait_for_a_landing_switch() {
    use super::context_selection::{make_desired_ready, ready, settle_nonempty_context_selection};
    for action in [
        ClientAction::RequestWorkspaceClose,
        ClientAction::RequestWorktreeOpen,
    ] {
        let (mut ui, mailbox, clock, _) = ready(false);
        settle_nonempty_context_selection(&mut ui, mailbox.as_ref(), &clock, true, snapshot(false));
        assert_eq!(ui.view().phase(), DisplayPhase::Switching);
        let landed = ui.state.as_ref().unwrap().cache().location().clone();
        ui.apply_client_action(action.clone());
        assert_eq!(
            ui.view().notice(),
            None,
            "{action:?} during a switch is held, not refused"
        );
        assert!(
            mailbox.try_recv().unwrap().is_none(),
            "nothing starts against a terminal that is still attaching"
        );
        make_desired_ready(&mut ui, 2);
        ui.tick();
        if action == ClientAction::RequestWorkspaceClose {
            let lease = mailbox
                .try_recv()
                .unwrap()
                .expect("the held close request starts once the switch lands");
            let QueuedCommand::Refresh(marker) = lease.record() else {
                panic!("conditional Workspace close refresh");
            };
            let crate::workbench_projection::ClientContextLocation::Workspace {
                workspace_id, ..
            } = landed
            else {
                panic!("the switch lands on a Workspace");
            };
            assert_eq!(
                marker
                    .workspace_close()
                    .expect("conditional Close")
                    .workspace_command()
                    .unwrap()
                    .action,
                WorkbenchAction::WorkspaceCloseIfIdle {
                    workspace_id,
                    leave_confirmed: false
                },
                "the key closes the Workspace the switch landed on"
            );
        }
    }
}

/// F-1: a second sidebar click follows the switch an earlier click still lands, then `Ctrl+b D`.
/// A click that waits behind that switch makes the key wait for the clicked Workspace, and a
/// navigation that ends without landing refuses it with a notice. A click the held frame could
/// not resolve leaves the destination uncertain: the key, pressed before or after it, and once
/// more right after the landing, is refused. None of them closes the idle Workspace the earlier
/// switch landed on; trying again after the refusal does.
#[test]
fn close_key_after_a_second_click_never_closes_the_earlier_destination() {
    use super::context_selection::{make_desired_ready, ready, settle_nonempty_context_selection};
    for key_first in [true, false] {
        let (mut ui, mailbox, clock, _) = ready(false);
        settle_nonempty_context_selection(&mut ui, mailbox.as_ref(), &clock, true, snapshot(false));
        if key_first {
            ui.apply_client_action(ClientAction::RequestWorkspaceClose);
            assert!(ui.unresolved_press(), "the press met the landing switch");
        } else {
            assert!(ui.unresolved_press(), "the press met the landing switch");
            ui.apply_client_action(ClientAction::RequestWorkspaceClose);
            assert_eq!(
                ui.view().notice(),
                Some(WorkbenchClientNotice::WorkspaceChanged),
                "refused at once"
            );
        }
        make_desired_ready(&mut ui, 2);
        ui.tick();
        if !key_first {
            // Pressed as the switch lands, the key may come before its frame was seen.
            ui.apply_client_action(ClientAction::RequestWorkspaceClose);
        }
        assert!(mailbox.try_recv().unwrap().is_none(), "nothing closes");
        assert_eq!(
            ui.view().notice(),
            Some(WorkbenchClientNotice::WorkspaceChanged)
        );
        assert!(!ui.unresolved_press(), "the switch landed");
        ui.apply_client_action(ClientAction::RequestWorkspaceClose);
        assert!(
            mailbox.try_recv().unwrap().is_some(),
            "trying again after the refusal closes the Workspace shown"
        );
    }
    let (mut ui, mailbox, clock, _) = ready(false);
    settle_nonempty_context_selection(&mut ui, mailbox.as_ref(), &clock, true, snapshot(false));
    let earlier = ui.state.as_ref().unwrap().cache().location().clone();
    let clicked = {
        let view = ui.view();
        (0..view.context_count())
            .map(|index| view.context_at(index).unwrap().location().clone())
            .find(|location| location != &earlier)
            .map(|location| ClientContextTarget {
                session_id: view.navigation_session().unwrap().clone(),
                location,
            })
            .expect("another Context to click")
    };
    ui.observe_direct_navigation(Some(&clicked));
    ui.apply_client_action(ClientAction::RequestWorkspaceClose);
    assert_eq!(ui.view().notice(), None, "the key waits, it is not refused");
    make_desired_ready(&mut ui, 2);
    ui.tick();
    assert!(
        mailbox.try_recv().unwrap().is_none(),
        "the earlier switch landed, but the key waits for the clicked Workspace"
    );
    // The click's navigation ends without landing, as a failed or cancelled selection does.
    ui.observe_direct_navigation(None);
    ui.tick();
    assert!(mailbox.try_recv().unwrap().is_none(), "nothing closes");
    assert_eq!(
        ui.view().notice(),
        Some(WorkbenchClientNotice::WorkspaceChanged)
    );
}
