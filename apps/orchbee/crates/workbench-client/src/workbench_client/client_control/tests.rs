use super::*;
use orchbee_workbench_protocol::{ClientViewControlReason, WorkbenchCommand};

mod configured_invocation;

#[test]
fn divider_submission_atomically_distinguishes_a_dead_lane_from_transient_backlog() {
    let command: WorkbenchCommand = serde_json::from_value(serde_json::json!({
        "protocolVersion":1, "requestId":format!("{:032x}",1), "sessionId":format!("{:032x}",2),
        "expectedRevision":"0", "action":{"kind":"layout.set-split-ratio", "terminalContextId":format!("{:032x}",3),
        "tabId":format!("{:032x}",4), "split":{"splitId":format!("{:032x}",5),
        "firstSlotId":format!("{:032x}",6), "secondSlotId":format!("{:032x}",7)}, "previousRatio":0.5, "ratio":0.7}
    })).unwrap();
    for state in 0..3 {
        let lane = ClientControlLane::for_test();
        assert_eq!(lane.layout_admission(), Ok(()));
        {
            let mut handoff = lane.shared.0.lock().unwrap();
            match state {
                0 => handoff.stopped = true,
                1 => handoff.failed = true,
                _ => handoff.layout_pending = true,
            }
        }
        let expected = Err(if state == 2 {
            ClientViewControlReason::Busy
        } else {
            ClientViewControlReason::ProjectionUnavailable
        });
        assert_eq!(lane.submit_layout(command.clone()), expected);
        assert!(lane.take_layout_for_test().is_none());
    }
}
