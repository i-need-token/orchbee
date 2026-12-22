//! Terminal binding retirement: a Close that ends a terminal frees its place under the binding
//! bound, late requests naming it read it as unknown, and a full Session names its limit.

use super::multileaf_membership::{drive_close_to_publication, tab_close_command};
use super::panel_split::{close_leaf, workspace_leaf};
use super::tab_create::{context_tab_command, dispatch_tab, immediate_completion, tab_command};
use super::*;
use crate::terminal_coordinator::MAXIMUM_TERMINAL_BINDINGS;
use orchbee_capability_node_protocol::TerminalLifecycleAction;
use orchbee_client_server_protocol::{StartOutcome, StartRejectedReason, TerminalStartRequest};
use orchbee_server::CloseStepObservation;
use orchbee_workbench_protocol::{
    AgentDraft, AgentStartSelector, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchCommandUnavailableReason, WorkbenchPlacement, WorkbenchRejectionReason,
    WorkbenchTabCloseStatus, WorkbenchTerminalOutcome,
};
use std::time::Instant;

/// Creates one Tab in the fixture Workspace and settles its terminal as started. Returns the
/// create reference its binding used.
fn create_started(coordinator: &mut SessionCoordinator, base: u128) -> u128 {
    let committed = snapshot(coordinator);
    let context = committed.navigation.workspaces[0]
        .terminal_context_id
        .clone();
    let create = context_tab_command(
        coordinator,
        base,
        committed.revision.value(),
        context,
        "cycle",
    );
    let pending = dispatch_tab(coordinator, create, base + 1);
    let completion = immediate_completion(pending.command());
    let completed = coordinator
        .complete_terminal_tab_create(pending, completion, Some(worker(1)))
        .unwrap();
    assert!(
        matches!(
            completed.result.outcome,
            WorkbenchCommandOutcome::TabCreated {
                terminal_outcome: WorkbenchTerminalOutcome::Started { .. },
                ..
            }
        ),
        "create {base} must start: {:?}",
        completed.result.outcome
    );
    base + 1
}

/// Creates a Tab as [`create_started`] does and closes it through Close publication.
fn create_and_close(coordinator: &mut SessionCoordinator, base: u128) -> u128 {
    let created = create_started(coordinator, base);
    let (context, tab, panel) = workspace_leaf(coordinator);
    close_leaf(coordinator, context, tab, panel, base + 2);
    created
}

#[test]
fn a_closed_terminal_still_reads_disposed_once_its_close_settled() {
    use crate::session_coordinator::{TargetLifecycle, target_lifecycle::target_binding};
    let mut coordinator = session();
    let created = create_started(&mut coordinator, 0x40_0000);
    let target = coordinator.viewer_target(&id(created), worker(1)).unwrap();
    assert_eq!(
        coordinator.target_lifecycle(target),
        TargetLifecycle::Unfenced
    );
    let (context, tab, panel) = workspace_leaf(&mut coordinator);
    close_leaf(&mut coordinator, context, tab, panel, 0x40_0002);
    assert!(!coordinator.binding_has_close(&target_binding(target).unwrap()));
    assert_eq!(
        coordinator.target_lifecycle(target),
        TargetLifecycle::Disposed
    );
}

#[test]
fn closing_terminals_keeps_creates_admitted_past_the_binding_bound() {
    let mut coordinator = session();
    let cycles = u128::try_from(MAXIMUM_TERMINAL_BINDINGS).unwrap() + 2;
    for cycle in 0..cycles {
        create_and_close(&mut coordinator, 0x10_0000 + cycle * 4);
    }
    assert!(!coordinator.terminals.at_binding_limit());
    // Each retired binding left the Worker one retirement to send, bounded like the bindings.
    let mut retirements = 0;
    while let Some(request) = coordinator.next_worker_retirement(&[worker(1)], &[], expiry()) {
        assert_eq!(request.action, TerminalLifecycleAction::Retire);
        retirements += 1;
    }
    assert_eq!(retirements, MAXIMUM_TERMINAL_BINDINGS);
}

#[test]
fn a_retired_binding_reads_as_unknown_and_its_worker_retirement_is_generation_bound() {
    let mut coordinator = session();
    let retired = create_and_close(&mut coordinator, 0x20_0000);
    let start = |create: u128, request: u128| {
        ClientMessage::TerminalStart(
            TerminalStartRequest::new(id(request), id(create), geometry()).unwrap(),
        )
    };
    for create in [retired, 0x20_00ff] {
        assert!(matches!(
            coordinator.prepare(
                start(create, create + 0x1000),
                Some(worker(1)),
                Some(expiry()),
                &LaunchCapture::absent()
            ),
            PreparedOperation::Ready(ServerMessage::TerminalStartResult(result))
                if result.outcome() == StartOutcome::Rejected {
                    reason: StartRejectedReason::TerminalCreateUnavailable
                }
        ));
    }
    assert_eq!(coordinator.viewer_target(&id(retired), worker(1)), None);
    let request = coordinator
        .next_worker_retirement(&[worker(1)], &[], expiry())
        .expect("the Worker that disposed the terminal is told to forget it");
    assert_eq!(request.action, TerminalLifecycleAction::Retire);
    assert_eq!(
        coordinator.next_worker_retirement(&[worker(1)], &[], expiry()),
        None
    );
    create_and_close(&mut coordinator, 0x20_0010);
    // A new Worker generation never held that Disposed record, so nothing is sent to it.
    assert_eq!(
        coordinator.next_worker_retirement(&[worker(2)], &[], expiry()),
        None
    );
}

/// Publishes `close`, which has no terminal step left, and retires what it released; the count of
/// bindings left.
fn publish_and_retire(coordinator: &mut SessionCoordinator, close: &WorkbenchCommand) -> usize {
    drive_close_to_publication(coordinator, close);
    assert!(matches!(
        coordinator
            .close_authority()
            .unwrap()
            .terminal_tab_close_status(&close.request_id),
        Some(WorkbenchTabCloseStatus::Closed { .. })
    ));
    coordinator.retire_released_terminals();
    coordinator.terminals.workbench_terminal_ids().len()
}

#[test]
fn a_terminal_its_worker_lost_before_answering_closes_once_another_worker_serves() {
    let mut coordinator = session();
    let create = tab_command(&coordinator, 0x50_0000, 0, "lost");
    let pending = dispatch_tab(&mut coordinator, create, 0x50_0001);
    coordinator
        .complete_terminal_tab_create(pending, Completion::Unknown, Some(worker(1)))
        .unwrap();
    let (context, tab, _) = workspace_leaf(&mut coordinator);
    let unasked = WorkbenchCommand {
        action: WorkbenchAction::TabCloseIfIdle {
            terminal_context_id: context.clone(),
            tab_id: tab.clone(),
            leave_confirmed: false,
        },
        ..tab_close_command(&mut coordinator, 0x50_0002, context.clone(), tab.clone())
    };
    // Its program may run, so only a person's confirmation closes it.
    assert!(matches!(
        coordinator
            .execute_terminal_tab_close(unasked, &[worker(2)], true, Instant::now())
            .unwrap()
            .outcome,
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ConfirmationRequired,
            ..
        }
    ));
    let close = tab_close_command(&mut coordinator, 0x50_0003, context, tab);
    assert!(matches!(
        coordinator
            .execute_terminal_tab_close(close.clone(), &[worker(2)], true, Instant::now())
            .unwrap()
            .outcome,
        WorkbenchCommandOutcome::TabCloseAccepted { .. }
    ));
    assert_eq!(publish_and_retire(&mut coordinator, &close), 0);
}

#[test]
fn a_terminal_an_adoption_finds_gone_closes_unasked_also_with_its_close_under_way() {
    for under_way in [false, true] {
        let mut coordinator = session();
        let created = create_started(&mut coordinator, 0x60_0000);
        let target = coordinator.viewer_target(&id(created), worker(1)).unwrap();
        let (context, tab, _) = workspace_leaf(&mut coordinator);
        let close = tab_close_command(&mut coordinator, 0x60_0002, context.clone(), tab.clone());
        let close = if under_way {
            close
        } else {
            WorkbenchCommand {
                action: WorkbenchAction::TabCloseIfIdle {
                    terminal_context_id: context,
                    tab_id: tab,
                    leave_confirmed: false,
                },
                ..close
            }
        };
        let accept = |coordinator: &mut SessionCoordinator, serving| {
            assert!(matches!(
                coordinator
                    .execute_terminal_tab_close(close.clone(), &[serving], true, Instant::now())
                    .unwrap()
                    .outcome,
                WorkbenchCommandOutcome::TabCloseAccepted { .. }
            ));
        };
        let step = under_way.then(|| {
            accept(&mut coordinator, worker(1));
            coordinator
                .reserve_close_lifecycle_step(&close.request_id, Instant::now(), expiry())
                .unwrap()
                .expect("the Close asks its Worker first")
        });
        let gone = [target.terminal_id];
        coordinator.import_adopted(worker(1), worker(2), &gone, &gone);
        match step {
            // The step the lost Worker never answered settles after the terminal is known gone.
            Some(step) => {
                let authority = coordinator.close_authority().unwrap();
                authority
                    .confirm_terminal_tab_close_step_admitted(
                        &close.request_id,
                        &step,
                        Instant::now(),
                    )
                    .unwrap();
                authority
                    .settle_terminal_tab_close_step(
                        &close.request_id,
                        step,
                        Instant::now(),
                        CloseStepObservation::NotDelivered,
                    )
                    .unwrap();
            }
            None => accept(&mut coordinator, worker(2)),
        }
        assert_eq!(publish_and_retire(&mut coordinator, &close), 0);
    }
}

#[test]
fn a_create_refused_at_the_binding_bound_names_the_terminal_limit() {
    let mut coordinator = session();
    for reference in 0..u128::try_from(MAXIMUM_TERMINAL_BINDINGS).unwrap() {
        dispatch(coordinator.prepare(
            create(0x30_0000 + reference),
            Some(worker(1)),
            Some(expiry()),
            &LaunchCapture::absent(),
        ));
    }
    assert!(coordinator.terminals.at_binding_limit());
    let committed = snapshot(&mut coordinator);
    let command = context_tab_command(
        &coordinator,
        0x31_0000,
        committed.revision.value(),
        committed.navigation.workspaces[0]
            .terminal_context_id
            .clone(),
        "full",
    );
    let PreparedTerminalTabCreate::Ready(result) = coordinator.prepare_terminal_tab_create(
        command,
        CreateInputs::new(
            Some(id(0x31_0001)),
            Some(expiry()),
            Some(worker(1)),
            LaunchCapture::absent(),
        ),
        None,
    ) else {
        panic!("a full Session must refuse before dispatch")
    };
    assert_eq!(
        result.outcome,
        WorkbenchCommandOutcome::Unavailable {
            reason: WorkbenchCommandUnavailableReason::TerminalLimitReached
        }
    );
}

/// Whoever closes a terminal while its Agent's start fails gets the Close: the start leaves the
/// terminal to it instead of putting the draft back in its place.
#[test]
fn a_closing_terminal_does_not_go_back_to_its_agent_draft() {
    let mut coordinator = session();
    create_started(&mut coordinator, 0x50_0000);
    let (context, tab, _) = workspace_leaf(&mut coordinator);
    let close = tab_close_command(&mut coordinator, 0x50_0002, context, tab);
    let accepted = coordinator
        .execute_terminal_tab_close(close.clone(), &[worker(1)], true, Instant::now())
        .unwrap();
    assert!(matches!(
        accepted.outcome,
        WorkbenchCommandOutcome::TabCloseAccepted { .. }
    ));
    let before = snapshot(&mut coordinator);
    let presentation = before.terminal_contexts[0].tabs[0].root.panels()[0]
        .sole_terminal()
        .unwrap()
        .primary_presentation
        .clone();
    let draft = AgentDraft {
        provider_id: AgentStartSelector::parse("codex").unwrap(),
        choices: None,
        directory: None,
        machine: WorkbenchPlacement::Local,
    };
    assert_eq!(
        coordinator.return_to_agent_draft(
            &presentation.presentation_id,
            presentation.binding.as_ref().unwrap(),
            draft,
        ),
        None
    );
    assert_eq!(snapshot(&mut coordinator), before);
    drive_close_to_publication(&mut coordinator, &close);
    assert!(
        snapshot(&mut coordinator).terminal_contexts[0]
            .tabs
            .is_empty()
    );
}
