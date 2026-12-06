//! The client half of the control lane's scenarios: a host's lane tests run it over their own
//! control origin while their fake Server plays the Server's half.

use super::{ClientControlLane, ClientControlOrigin, Delivery, Sample};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewCompletion, ClientViewCompletionOutcome, ClientViewControlReason,
    ClientViewSequence, SessionId, WorkbenchCommand, WorkbenchRequest, WorkbenchRequestId,
    parse_workbench_request,
};
use std::{
    sync::mpsc::{Receiver, SyncSender},
    thread,
    time::{Duration, Instant},
};

/// Publishes `sample` for `session_id` over a lane from `origin`, waits on `reached` until the
/// Server's half has the draw publication, and closes the lane, which then reads as failed.
pub(super) fn graphics_draw_publication_uses_the_registered_connection_and_shutdown_interrupts_it(
    origin: &dyn ClientControlOrigin,
    session_id: SessionId,
    sample: Sample,
    reached: &Receiver<()>,
) {
    let mut lane = ClientControlLane::open(origin, session_id).unwrap();
    assert!(lane.publish(sample));
    reached.recv_timeout(Duration::from_secs(3)).unwrap();
    lane.close();
    assert!(lane.failed());
}

/// Publishes `sample` for `session_id` over a lane from `origin` and waits on `reached` until the
/// Server's half holds the one Workbench snapshot read that a delivered control takes. Closing the
/// lane then wakes that read and delivers nothing.
pub(super) fn closing_during_the_one_workbench_snapshot_read_wakes_and_joins_without_delivery(
    origin: &dyn ClientControlOrigin,
    session_id: SessionId,
    sample: Sample,
    reached: &Receiver<()>,
) {
    let mut lane = ClientControlLane::open(origin, session_id).unwrap();
    assert!(lane.publish(sample));
    reached.recv_timeout(Duration::from_secs(3)).unwrap();
    assert!(lane.take_control().is_none());
    lane.close();
    assert!(lane.failed());
    assert!(lane.take_control().is_none());
}

/// Submits a split ratio over a lane from `origin` for Session 2, then publishes a sample and the
/// one after it. The Server's half signals on `mutation` once it holds the mutation, and on
/// `update` once the second sample's view update reached it while the mutation still waits.
/// Closing the lane settles the mutation as possibly committed. A wait that times out closes the
/// lane and is returned, so the test can report the Server's half with it.
pub(super) fn pending_mutation_does_not_block_a_view_update_on_the_same_carrier(
    origin: &dyn ClientControlOrigin,
    mutation: &Receiver<()>,
    update: &Receiver<()>,
) -> Result<(), String> {
    let mut lane =
        ClientControlLane::open(origin, SessionId::parse(&format!("{:032x}", 2)).unwrap()).unwrap();
    let command: WorkbenchCommand = serde_json::from_value(serde_json::json!({
        "protocolVersion":1, "requestId":format!("{:032x}",1), "sessionId":format!("{:032x}",2), "expectedRevision":"0",
        "action":{"kind":"layout.set-split-ratio", "terminalContextId":format!("{:032x}",3), "tabId":format!("{:032x}",4),
        "split":{"splitId":format!("{:032x}",5), "firstSlotId":format!("{:032x}",6), "secondSlotId":format!("{:032x}",7)},
        "previousRatio":0.5, "ratio":0.7}
    })).unwrap();
    assert_eq!(lane.submit_layout(command.clone()), Ok(()));
    assert_eq!(
        lane.submit_layout(command),
        Err(ClientViewControlReason::Busy)
    );
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../../../schemas/workbench/v1/workbench-client-view-conformance-v1.json"
    ))
    .unwrap();
    let WorkbenchRequest::ClientView(request) =
        parse_workbench_request(&serde_json::to_vec(&corpus["valid"][0]["document"]).unwrap())
            .unwrap()
    else {
        panic!()
    };
    let ClientViewAction::Synchronize {
        heartbeat,
        view_revision,
        view,
        ..
    } = request.action
    else {
        panic!()
    };
    let mut sample = Sample {
        heartbeat,
        revision: view_revision,
        view: *view,
        graphics: None,
    };
    assert!(lane.publish(sample.clone()));
    if let Err(error) = mutation.recv_timeout(Duration::from_secs(2)) {
        lane.close();
        return Err(format!("mutation was not received: {error:?}"));
    }
    sample.heartbeat =
        ClientViewSequence::new(sample.heartbeat.value().checked_add(1).unwrap()).unwrap();
    sample.revision =
        ClientViewSequence::new(sample.revision.value().checked_add(1).unwrap()).unwrap();
    assert!(lane.publish(sample));
    if let Err(error) = update.recv_timeout(Duration::from_secs(2)) {
        lane.close();
        return Err(format!("view update was not received: {error:?}"));
    }
    assert!(lane.take_layout_result().is_none());
    lane.close();
    assert!(
        lane.take_layout_result()
            .unwrap()
            .reply
            .unwrap_err()
            .may_have_committed
    );
    Ok(())
}

/// The two controls the Server's half of the delivery race delivers, in order.
pub(super) fn raced_controls() -> [WorkbenchRequestId; 2] {
    [100_u32, 101].map(|value| WorkbenchRequestId::parse(&format!("{value:032x}")).unwrap())
}

/// Publishes `sample` for `session_id` over a lane from `origin` and waits on `registered` and
/// `delivering` until the Server's half registered it and holds the reply that delivers the first
/// of the `raced_controls`. Publishes the next sample, lets that reply go through `allow`, and
/// rejects the delivered control as stale against the new sample. The Server's half, which signals
/// on `settled` once it has that completion, then delivers the second control, which arrives too.
pub(super) fn sample_change_during_control_transfer_preserves_completion_and_next_command(
    origin: &dyn ClientControlOrigin,
    session_id: SessionId,
    mut sample: Sample,
    registered: &Receiver<()>,
    delivering: &Receiver<()>,
    allow: &SyncSender<()>,
    settled: &Receiver<()>,
) {
    let [first_id, second_id] = raced_controls();
    let mut lane = ClientControlLane::open(origin, session_id).unwrap();
    assert!(lane.publish(sample.clone()));
    registered.recv_timeout(Duration::from_secs(2)).unwrap();
    delivering.recv_timeout(Duration::from_secs(2)).unwrap();
    sample.heartbeat = ClientViewSequence::new(sample.heartbeat.value() + 1).unwrap();
    sample.revision = ClientViewSequence::new(sample.revision.value() + 1).unwrap();
    assert!(lane.publish(sample.clone()));
    allow.send(()).unwrap();
    assert_eq!(take(&lane).command.operation_id, first_id);
    assert!(lane.complete(
        sample,
        ClientViewCompletion {
            operation_id: first_id,
            outcome: ClientViewCompletionOutcome::Rejected {
                reason: ClientViewControlReason::StaleView
            },
        }
    ));
    settled.recv_timeout(Duration::from_secs(2)).unwrap();
    assert_eq!(take(&lane).command.operation_id, second_id);
    assert!(lane.take_control().is_none());
    lane.close();
}

fn take(lane: &ClientControlLane) -> Delivery {
    let deadline = Instant::now() + Duration::from_secs(2);
    loop {
        if let Some(delivery) = lane.take_control() {
            return delivery;
        }
        assert!(!lane.failed());
        assert!(Instant::now() < deadline, "control delivery deadline");
        thread::yield_now();
    }
}
