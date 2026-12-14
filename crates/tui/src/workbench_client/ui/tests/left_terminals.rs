//! The notice about the terminals the Session's moves left on older Terminal Hosts, in a Client
//! that hears of them before its Workbench loads, and how long it stays.
use super::super::*;
use crate::time::TestClock;
use crate::update_status::LeftTerminals;
use crate::workbench_client::mailbox::EventDeadline;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::ui::test_support::{snapshot, snapshot_terminal};
use std::sync::atomic::{AtomicU64, Ordering};

/// A Client started after the move, as one is after an update switches it, hears of the terminals
/// left before its Workbench loads; it names them once the Workbench has, and the notice outlasts
/// a passing one, since the terminals keep running on the older Host.
#[test]
fn terminals_reported_before_the_workbench_loads_stay_named_once_it_has() {
    let elapsed = Arc::new(AtomicU64::new(0));
    let clock = TestClock::new(Arc::clone(&elapsed));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let mut ui = WorkbenchClientUi::new(Arc::clone(&mailbox), clock.clock());
    let left = LeftTerminals {
        terminals: vec![snapshot_terminal(0)],
    };
    assert!(!ui.report_left_terminals(left));

    let wait = mailbox
        .publish_event_before(
            WorkerEvent::Bootstrap {
                selection: None,
                cache: crate::workbench_projection::project_preferred_workspace(&snapshot(1, 1))
                    .unwrap(),
            },
            EventDeadline::Startup(clock.now() + crate::workbench_state::OPERATION_TOTAL),
            &clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    mailbox.take_deposited_reply(&wait).unwrap().unwrap();
    ui.tick();
    let named = Some(WorkbenchClientNotice::TerminalsLeft(1));
    assert_eq!(
        ui.state.as_ref().and_then(WorkbenchClientState::notice),
        named
    );

    ui.tick();
    elapsed.store(60_000, Ordering::SeqCst);
    ui.tick();
    assert_eq!(
        ui.state.as_ref().and_then(WorkbenchClientState::notice),
        named
    );
}
