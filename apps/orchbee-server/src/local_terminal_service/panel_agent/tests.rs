//! The physical state read over a terminal whose Worker no longer serves it.
use super::super::agent_drain_read::tests::{admit_generation, open_member, register, registry};
use super::*;
use orchbee_workbench_protocol::{PanelAgentAction, TerminalPresentationId, WorkbenchRequestId};
use std::sync::Arc;

fn states(service: &LocalTerminalService, ids: Vec<TerminalPresentationId>) -> PanelAgentOutcome {
    let session_id = service
        .coordinator
        .lock()
        .unwrap()
        .close_authority()
        .unwrap()
        .snapshot()
        .session_id
        .clone();
    service
        .execute_panel_agent(PanelAgentRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 9)).unwrap(),
            session_id,
            action: PanelAgentAction::States {
                presentation_ids: ids,
            },
        })
        .outcome
}

/// A terminal no Worker serves now, as one on a machine that is disconnected or was removed, has no
/// current physical observation: the state read answers null for it instead of refusing the whole
/// read, so the Agent list and every read built on it still answer.
#[test]
fn a_terminal_no_worker_serves_reads_as_unobserved() {
    let workers = registry();
    let generation = admit_generation(&workers);
    let _owner = register(&workers, generation);
    let service = LocalTerminalService::workspace_fixture(Arc::clone(&workers));
    let gone = workers.lock().unwrap().reserve_generation().unwrap();
    let presentation = TerminalPresentationId::parse(&open_member(&service, gone)).unwrap();

    let PanelAgentOutcome::States { presentations, .. } =
        states(&service, vec![presentation.clone()])
    else {
        panic!("the state read must answer while a terminal's Worker serves no longer")
    };
    assert_eq!(presentations.len(), 1);
    assert_eq!(presentations[0].presentation_id, presentation);
    assert_eq!(presentations[0].snapshot, None);
}
