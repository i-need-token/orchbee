//! The client controller's fixtures, and the client half of its decoded-input scenario that a
//! host's tests run over their own composition.

use super::super::WorkbenchClientUi;
use super::super::test_support::ComposedClient;
use super::{ClientControl, ClientControlLane};
use crate::terminal_input::InputDispatcher;
use crate::workbench_client::client_control::Sample;
use orchbee_workbench_protocol::{
    ClientViewCompletion, ClientViewControl, ClientViewIntent, ClientViewSequence,
    WorkbenchClientId, WorkbenchRequestId,
};
use std::{rc::Rc, time::Instant};

/// An origin that starts no run: each controller here holds a lane that never started instead.
struct NoRuns;
impl crate::workbench_client::client_control::ClientControlOrigin for NoRuns {
    fn client_control_run(
        &self,
        _handoff: crate::workbench_client::client_control::ControlHandoff,
        _session_id: orchbee_workbench_protocol::SessionId,
    ) -> std::io::Result<Box<dyn crate::workbench_client::client_control::ClientControlRun>> {
        Err(std::io::ErrorKind::Unsupported.into())
    }
}
pub(super) fn controller(clock: crate::time::TestClock) -> ClientControl {
    let mut control = ClientControl::new(Rc::new(NoRuns), clock.clock());
    control.lane = Some(ClientControlLane::for_test());
    control
}
pub(super) fn command(control: &ClientControl, zoom: Option<bool>) -> ClientViewControl {
    let view = control.observed.as_ref().unwrap();
    let selection = view.selection.as_ref().unwrap();
    let context = selection.terminal_context_id.clone();
    let tab = selection.tab_id.clone().unwrap();
    let panel = selection.panel_id.clone().unwrap();
    ClientViewControl {
        operation_id: WorkbenchRequestId::parse(&format!("{:032x}", 801)).unwrap(),
        client_id: WorkbenchClientId::parse(&format!("{:032x}", 802)).unwrap(),
        expected_view_revision: ClientViewSequence::new(control.revision).unwrap(),
        minimum_workbench_revision: view.workbench_revision,
        intent: zoom.map_or(
            ClientViewIntent::Panel {
                terminal_context_id: context.clone(),
                tab_id: tab.clone(),
                panel_id: panel.clone(),
            },
            |enabled| ClientViewIntent::Zoom {
                terminal_context_id: context,
                tab_id: tab,
                panel_id: panel,
                enabled,
            },
        ),
    }
}
pub(super) fn inject(control: &ClientControl, command: ClientViewControl) {
    let workbench_snapshot = matches!(command.intent, ClientViewIntent::Panel { .. }).then(|| {
        // These controller fixtures are either the two-Tab baseline or its split first Tab.
        let revision = command.minimum_workbench_revision.value();
        if control
            .observed
            .as_ref()
            .unwrap()
            .selection
            .as_ref()
            .unwrap()
            .panel_count
            == 2
        {
            crate::workbench_client::ui::test_support::split_snapshot(revision)
        } else {
            crate::workbench_client::ui::test_support::snapshot(2, revision)
        }
    });
    control.lane.as_ref().unwrap().inject_delivery_for_test(
        crate::workbench_client::client_control::Delivery {
            command,
            workbench_snapshot,
        },
    );
}
pub(super) fn completion(control: &ClientControl) -> Option<(Sample, ClientViewCompletion)> {
    control.lane.as_ref().unwrap().completion_for_test()
}

/// Decoded local input that carries intent interrupts a pending Panel or Agent focus before it
/// reaches terminal routing, and a later draw cannot acknowledge that focus; a zoom is never
/// interrupted.
pub fn decoded_local_input_reaches_pending_focus_before_terminal_routing<C: ComposedClient>(
    compose: impl Fn(WorkbenchClientUi, Option<ClientControl>) -> C,
) {
    let cases: &[(&[u8], bool)] = &[
        (b"x", true),
        (b"\x1b[200~text\x1b[201~", true),
        (b"\x1b[5~", true),
        (b"\x02", true),
        (b"\x1b[<64;1;1M", true),
        (b"\x1b[<0;1;1M", true),
        (b"\x1b[<32;1;1M", true),
        (b"\x1b[<35;1;1M", false),
        (b"\x1b[<0;1;1m", false),
        (b"\x1b[97;1:3u", false),
        (b"\x1b[I\x1b[O", false),
        (b"\x1b[<0;0;0M", false),
    ];
    for focus_kind in ["agent", "panel", "zoom"] {
        for &(packet, intent) in cases {
            let (mut native, agent, clock) =
                crate::workbench_client::ui::focused_physical_agent_fixture();
            let mut control = controller(clock.clone());
            control.tick(&mut native, false);
            let mut command = command(&control, None);
            if focus_kind == "zoom" {
                command.intent = match command.intent {
                    ClientViewIntent::Panel {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                    } => ClientViewIntent::Zoom {
                        terminal_context_id,
                        tab_id,
                        panel_id,
                        enabled: false,
                    },
                    _ => unreachable!(),
                };
            } else if focus_kind == "agent" {
                let ClientViewIntent::Panel {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                } = command.intent
                else {
                    panic!()
                };
                command.intent = serde_json::from_value(serde_json::json!({
                    "kind":"agent-focus", "terminalContextId": terminal_context_id,
                    "tabId": tab_id, "panelId": panel_id, "presentationId":agent.binding.presentation_id,
                    "target":{"kind":"terminal","binding":agent.binding},
                })).unwrap();
            }
            inject(&control, command);
            control.tick(&mut native, false);
            assert!(control.pending.as_ref().unwrap().awaiting_draw);
            let mut workbench_client = compose(native, Some(control));
            let mut view = crate::client_view::ClientView::new(120);
            InputDispatcher::default()
                .dispatch(
                    &mut view,
                    packet,
                    &mut workbench_client,
                    Instant::now(),
                    |_, _| Ok::<bool, std::io::Error>(false),
                    &mut |_| Ok(()),
                )
                .unwrap();
            assert_eq!(
                workbench_client
                    .client_control()
                    .unwrap()
                    .pending
                    .as_ref()
                    .unwrap()
                    .interrupted,
                focus_kind != "zoom" && intent,
                "focus_kind={focus_kind}, packet={packet:?}"
            );
            // Even an otherwise complete draw cannot acknowledge after the decoded intent.
            workbench_client.after_draw();
            if focus_kind != "zoom" && intent {
                let control = workbench_client.client_control().unwrap();
                assert!(completion(control).is_none());
                assert!(control.pending.as_ref().unwrap().interrupted);
            }
        }
    }
}
