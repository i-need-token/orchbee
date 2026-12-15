use super::tab_create::{immediate_completion, pending_first_tab};
use super::*;
use crate::terminal_coordinator::LaunchCapture;
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::{
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchDirectoryPath,
    WorkbenchPlacement, WorkbenchTerminalGeometry,
};

/// A restart in place of a terminal left on an older Host carries what a restart restores: the
/// Agent reference of the terminal it replaces waits in the fresh Presentation, and goes to resume
/// only once the new terminal started.
#[test]
fn a_restart_in_place_carries_the_agent_reference_into_the_started_terminal() {
    let mut coordinator = session();
    let first = pending_first_tab(&mut coordinator, 1, 11);
    let completion = immediate_completion(first.command());
    coordinator
        .complete_terminal_tab_create(first, completion, Some(worker(1)))
        .unwrap();
    let committed = snapshot(&mut coordinator);
    let context = &committed.terminal_contexts[0];
    let tab = context.tabs.last().unwrap();
    let PanelNode::Panel(found_panel) = &tab.root else {
        panic!("simple panel expected")
    };
    let Some(found_terminal) = found_panel.sole_terminal() else {
        panic!("simple panel expected")
    };
    let panel_id = &found_panel.panel_id;
    let primary_presentation = &found_terminal.primary_presentation;
    let replaced = primary_presentation.presentation_id.clone();
    let binding = primary_presentation.binding.clone().unwrap();
    let agent = RetainedAgentSession::new(
        AgentResumeProvider::Codex,
        "0f8fad5b-d9cb-469f-a165-70867728950e",
    )
    .unwrap();
    coordinator
        .workbench
        .as_mut()
        .unwrap()
        .return_pending_agent_session(&replaced, agent.clone());
    let command = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&format!("{:032x}", 20)).unwrap(),
        session_id: committed.session_id.clone(),
        expected_revision: committed.revision,
        action: WorkbenchAction::PanelSetMachine {
            terminal_context_id: context.terminal_context_id.clone(),
            tab_id: tab.tab_id.clone(),
            panel_id: panel_id.clone(),
            presentation_id: None,
            machine: WorkbenchPlacement::Local,
            geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
        },
    };

    let probe = coordinator
        .panel_machine_probe(
            &command,
            &[worker(1)],
            std::slice::from_ref(&binding.terminal_id),
        )
        .unwrap();
    assert!(probe.change.in_place());
    let carried = coordinator.replaced_agent_session(&binding, &replaced, &[]);
    assert_eq!(carried.as_ref(), Some(&agent));
    let directory = WorkbenchDirectoryPath::parse("/workspace").unwrap();
    let pending = coordinator
        .prepare_panel_machine(
            &command,
            &probe.change,
            CreateInputs::new(
                Some(id(12)),
                Some(expiry()),
                Some(worker(1)),
                LaunchCapture::absent(),
            ),
            None,
            carried.map(|session| (session, directory.clone())),
        )
        .unwrap();
    assert!(pending.agent_resumes());
    assert_eq!(coordinator.pending_agent_session(&replaced), None);

    let completion = immediate_completion(pending.command());
    let completed = coordinator
        .complete_panel_machine(pending, completion, Some(worker(1)))
        .unwrap();
    let WorkbenchCommandOutcome::PanelTerminalCreated {
        presentation_id: fresh,
        ..
    } = &completed.result.outcome
    else {
        panic!(
            "panel terminal creation expected: {:?}",
            completed.result.outcome
        )
    };
    assert_ne!(fresh, &replaced);
    assert_eq!(coordinator.pending_agent_session(fresh), Some(agent));
    assert_eq!(completed.agent_resume, Some((fresh.clone(), directory)));
}
