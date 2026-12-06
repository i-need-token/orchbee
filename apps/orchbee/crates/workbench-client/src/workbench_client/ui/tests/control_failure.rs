use super::super::test_support::{controlling_ui, install_projection};
use super::super::*;
use super::normal_exit_hold::exited;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{ControlAction, ControlActionFailure};
use crate::workbench_state::OPERATION_TOTAL;

/// Delivers the connection's answer that `key`'s terminal did not take a new size.
fn refuse_resize(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
    clock: &LocalOperationClock,
    key: &PaneRef,
) {
    mailbox
        .publish_notice_before(
            WorkerEvent::ControlActionFailed {
                key: key.clone(),
                action: ControlAction::Resize,
                failure: ControlActionFailure::NotDone,
            },
            clock.now() + OPERATION_TOTAL,
            clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
}

/// Answers the ordinary Poll the UI queued after a notice with `record`.
fn answer_poll(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
    clock: &LocalOperationClock,
    record: Vec<u8>,
) {
    let lease = mailbox.try_recv().unwrap().expect("ordinary poll queued");
    let poll_key = lease.poll_key().expect("Poll key");
    mailbox
        .publish_poll_result_before(
            poll_key,
            Some(record),
            false,
            clock.now() + OPERATION_TOTAL,
            clock,
        )
        .block_on()
        .unwrap();
    assert!(ui.tick());
    mailbox.finish_lease(lease).unwrap();
}

#[test]
fn an_ended_terminal_shows_no_refused_resize() {
    let (mut ui, mailbox, clock, _) = controlling_ui();
    let key = install_projection(&mut ui, Some((0, false, 24)), 0);
    refuse_resize(&mut ui, &mailbox, &clock, &key);
    assert_eq!(
        ui.view().notice(),
        Some(WorkbenchClientNotice::TerminalResizeNotDone)
    );

    // The end that explains the refusal takes its notice away, and a later refusal shows none.
    let record = exited(&ui, &key, 1);
    answer_poll(&mut ui, &mailbox, &clock, record);
    assert_ne!(
        ui.view().notice(),
        Some(WorkbenchClientNotice::TerminalResizeNotDone)
    );
    refuse_resize(&mut ui, &mailbox, &clock, &key);
    assert_ne!(
        ui.view().notice(),
        Some(WorkbenchClientNotice::TerminalResizeNotDone)
    );
}
