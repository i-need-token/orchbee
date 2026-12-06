//! A focused physical Agent over a Ready Client, for the attention tests and the control tests that
//! start from it.

use super::super::WorkbenchClientUi;
use super::super::test_support::{install_projection, ready_snapshot, snapshot};
use crate::workbench_state::PaneRef;
use serde_json::json;

pub(super) fn physical_fixture() -> (
    WorkbenchClientUi,
    PaneRef,
    orchbee_workbench_protocol::TerminalAgentStateSnapshot,
    crate::time::TestClock,
) {
    let (mut ui, _, clock, _) = ready_snapshot(snapshot(2, 1));
    let pane = install_projection(&mut ui, Some((9, false, 24)), 0);
    let presentation = ui.view().attention_presentation(&pane).unwrap();
    let projection = &mut ui.projections[0].value;
    let frame = projection.take_frame().unwrap();
    let state:orchbee_workbench_protocol::TerminalAgentStateSnapshot=serde_json::from_value(json!({
        "binding":{"presentationId":presentation,"generation":"11111111111111111111111111111111",
        "hostEpoch":projection.epoch().to_text(),"hostTerminalId":"22222222222222222222222222222222"},
        "sequence":"1","agent":"pi","state":"done"
    })).unwrap();
    *projection = crate::terminal_projection::TerminalProjection::new(
        *projection.attachment(),
        *projection.epoch(),
    )
    .with_host_terminal(
        orchbee_client_server_protocol::HostTerminalId::parse(
            state.binding.host_terminal_id.as_str(),
        )
        .unwrap(),
    );
    projection.install_frame_for_test(frame);
    ui.attention.publish_physical_for_test(
        &crate::workbench_client::agent_attention::PhysicalRound {
            report_revision: orchbee_workbench_protocol::WorkbenchRevision::new(0),
            states: vec![],
        },
    );
    publish_physical(&mut ui, &state);
    (ui, pane, state, clock)
}

pub(in crate::workbench_client) fn focused_physical_agent_fixture() -> (
    WorkbenchClientUi,
    orchbee_workbench_protocol::TerminalAgentStateSnapshot,
    crate::time::TestClock,
) {
    let (ui, _, state, clock) = physical_fixture();
    (ui, state, clock)
}
pub(super) fn publish_physical(
    ui: &mut WorkbenchClientUi,
    state: &orchbee_workbench_protocol::TerminalAgentStateSnapshot,
) {
    ui.attention.publish_physical_for_test(
        &crate::workbench_client::agent_attention::PhysicalRound {
            report_revision: state.sequence,
            states: vec![state.clone()],
        },
    );
}
