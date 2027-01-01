//! A conditional Tab or Panel Close: the Server's own evidence decides, and final admission counts
//! that evidence only for the exact runtime and revision it was read from.
use super::*;
use crate::local_terminal_service::tab_close::evidence::{CloseFacts, ShellReport};
use orchbee_capability_node_protocol::{LifecycleHostFailure, LifecycleInventoryCursor};
use orchbee_server::{WorkbenchTabCloseMemberRuntime, WorkbenchTabCloseRuntimeTarget};
use orchbee_workbench_protocol::{Panel, PanelNode, WorkbenchRejectionReason};

const RUNNING: LifecycleTerminalPhase = LifecycleTerminalPhase::Running {
    terminate_requested: false,
};

fn conditional(
    service: &LocalTerminalService,
    close: &WorkbenchCommand,
    request: u128,
    panel: bool,
) -> WorkbenchCommand {
    let WorkbenchAction::TabClose {
        terminal_context_id,
        tab_id,
        ..
    } = close.action.clone()
    else {
        panic!("Close")
    };
    let action = if panel {
        let panel_id = read_snapshot(service)
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .find_map(|tab| match &tab.root {
                PanelNode::Panel(Panel { panel_id, .. }) if tab.tab_id == tab_id => {
                    Some(panel_id.clone())
                }
                _ => None,
            })
            .unwrap();
        WorkbenchAction::PanelCloseIfIdle {
            terminal_context_id,
            tab_id,
            panel_id,
            presentation_id: None,
            leave_confirmed: false,
        }
    } else {
        WorkbenchAction::TabCloseIfIdle {
            terminal_context_id,
            tab_id,
            leave_confirmed: false,
        }
    };
    WorkbenchCommand {
        request_id: id(request),
        action,
        ..close.clone()
    }
}

/// Answers the close's read-only inventory preflight of the fixture's terminal with `phase`.
fn inventory(peer: &mut UnixStream, phase: LifecycleTerminalPhase) {
    let request = lifecycle(peer);
    assert!(matches!(
        request.action,
        TerminalLifecycleAction::InspectInventoryPage { cursor: None }
    ));
    reply(
        peer,
        request,
        TerminalLifecycleOutcome::InventoryPage(LifecycleInventoryPage {
            inventory_generation: NonZeroU64::MIN,
            next_cursor: None,
            returned_count: 1,
            target: Some(LifecycleTargetObservation { revision: 1, phase }),
        }),
    );
}

fn rejected(result: &WorkbenchCommandResult, expected: WorkbenchRejectionReason) -> bool {
    matches!(&result.outcome, WorkbenchCommandOutcome::Rejected { reason, .. } if *reason == expected)
}

#[derive(Clone, Copy, Debug)]
enum Case {
    Quiet,
    QuietPanel,
    Asks,
    Ended,
}

#[test]
fn a_tab_or_panel_closes_unasked_only_on_the_servers_own_evidence() {
    for case in [Case::Quiet, Case::QuietPanel, Case::Asks, Case::Ended] {
        let Fixture {
            service,
            mut peer,
            worker_thread,
            close,
        } = fixture();
        let before = read_snapshot(&service);
        let command = conditional(&service, &close, 3000, matches!(case, Case::QuietPanel));
        service.start_close_maintenance().unwrap();
        let phase = if matches!(case, Case::Ended) {
            LifecycleTerminalPhase::Exited {
                terminate_requested: false,
            }
        } else {
            RUNNING
        };
        let peer_thread = thread::spawn(move || {
            if matches!(case, Case::Ended) {
                let request = lifecycle(&mut peer);
                reply(
                    &mut peer,
                    request,
                    TerminalLifecycleOutcome::TargetObserved(Some(LifecycleTargetObservation {
                        revision: 1,
                        phase,
                    })),
                );
            } else {
                inventory(&mut peer, phase);
            }
            // An accepted close continues as an ordinary one; its first step is parked here.
            let step = (!matches!(case, Case::Asks)).then(|| {
                let request = lifecycle(&mut peer);
                let action = request.action;
                reply(
                    &mut peer,
                    request,
                    TerminalLifecycleOutcome::HostFailure(LifecycleHostFailure::HostRefused),
                );
                action
            });
            (peer, step)
        });
        let mut read = false;
        let result = service
            .execute_close_if_idle_with(command.clone(), None, |targets, deadline| {
                read = true;
                assert_eq!(targets.len(), 1);
                assert!(
                    deadline <= Instant::now() + Duration::from_secs(1),
                    "one budget bounds the whole decision"
                );
                vec![match case {
                    // A shell at its prompt whose sample came too late.
                    Case::Quiet | Case::QuietPanel => CloseFacts {
                        report: Some(ShellReport::AtPrompt),
                        sample: None,
                    },
                    // A silent shell whose sample never came.
                    Case::Asks | Case::Ended => CloseFacts {
                        report: Some(ShellReport::Silent),
                        sample: None,
                    },
                }]
            })
            .unwrap();
        let (peer, step) = peer_thread.join().unwrap();
        match case {
            Case::Quiet => assert!(matches!(
                result.outcome,
                WorkbenchCommandOutcome::TabCloseAccepted { .. }
            )),
            Case::QuietPanel => assert!(matches!(
                result.outcome,
                WorkbenchCommandOutcome::PanelCloseAccepted { .. }
            )),
            Case::Asks => {
                assert!(rejected(
                    &result,
                    WorkbenchRejectionReason::ConfirmationRequired
                ));
                assert_eq!(read_snapshot(&service), before, "a refusal removes nothing");
                let mut ordinary = close.clone();
                ordinary.request_id = command.request_id.clone();
                assert!(
                    rejected(
                        &service.execute_terminal_tab_close(ordinary, None).unwrap(),
                        WorkbenchRejectionReason::RequestIdentityConflict
                    ),
                    "a refusal never authorizes an unconditional close under its identity"
                );
            }
            Case::Ended => assert!(matches!(
                result.outcome,
                WorkbenchCommandOutcome::TabCloseAccepted { .. }
            )),
        }
        // The inventory alone settles an ended terminal; a live one is read.
        assert_eq!(read, !matches!(case, Case::Ended), "{case:?}");
        // The accepted close terminates at once: the Server's evidence already decided.
        assert_eq!(
            step,
            match case {
                Case::Quiet | Case::QuietPanel => Some(TerminalLifecycleAction::Terminate),
                Case::Asks => None,
                Case::Ended => Some(TerminalLifecycleAction::Dispose),
            },
            "{case:?}"
        );
        assert_eq!(
            service.execute_close_if_idle_with(command, None, |_, _| unreachable!()),
            Some(result),
            "a retried request replays its answer and reads nothing"
        );
        service.stop_close_maintenance();
        drop(peer);
        let _exit = worker_thread.join().unwrap();
    }
}

/// Nothing here can read the running terminal, so a conditional close of it asks.
#[test]
fn with_the_question_off_a_tab_closes_unread_and_a_whole_workspace_still_asks() {
    let Fixture {
        service,
        mut peer,
        worker_thread,
        close,
    } = fixture();
    let mut settings = orchbee_local_runtime::UserSettingsLoad::default();
    settings.settings.values.confirm_close = false;
    service.install_configuration(&settings).unwrap();
    service.start_close_maintenance().unwrap();
    let workspace = WorkbenchCommand {
        request_id: id(3400),
        action: WorkbenchAction::WorkspaceCloseIfIdle {
            workspace_id: read_snapshot(&service).navigation.workspaces[0]
                .workspace_id
                .clone(),
            leave_confirmed: false,
        },
        ..close.clone()
    };
    let peer_thread = thread::spawn(move || {
        inventory(&mut peer, RUNNING);
        // The Tab's accepted close goes on as an ordinary one; its first step is parked here.
        let request = lifecycle(&mut peer);
        reply(
            &mut peer,
            request,
            TerminalLifecycleOutcome::HostFailure(LifecycleHostFailure::HostRefused),
        );
        peer
    });
    assert!(rejected(
        &service.execute_workspace_close(workspace, None).unwrap(),
        WorkbenchRejectionReason::ConfirmationRequired
    ));
    let tab = conditional(&service, &close, 3401, false);
    assert!(matches!(
        service
            .execute_terminal_tab_close(tab, None)
            .unwrap()
            .outcome,
        WorkbenchCommandOutcome::TabCloseAccepted { .. }
    ));
    let peer = peer_thread.join().unwrap();
    service.stop_close_maintenance();
    drop(peer);
    let _exit = worker_thread.join().unwrap();
}

#[test]
fn a_conditional_close_walks_every_inventory_page_before_it_decides() {
    // One summary per page puts the ended target far beyond any fixed page allowance.
    const LENGTH: u64 = 40;
    let Fixture {
        service,
        mut peer,
        worker_thread,
        close,
    } = fixture();
    let command = conditional(&service, &close, 3050, false);
    service.start_close_maintenance().unwrap();
    let peer_thread = thread::spawn(move || {
        for _ in 0..LENGTH {
            let request = lifecycle(&mut peer);
            let TerminalLifecycleAction::InspectInventoryPage { cursor } = request.action else {
                panic!("inventory page")
            };
            let offset = cursor.map_or(0, |cursor| cursor.offset);
            let last = offset + 1 == LENGTH;
            reply(
                &mut peer,
                request,
                TerminalLifecycleOutcome::InventoryPage(LifecycleInventoryPage {
                    inventory_generation: NonZeroU64::MIN,
                    next_cursor: (!last).then_some(LifecycleInventoryCursor {
                        inventory_generation: NonZeroU64::MIN,
                        offset: offset + 1,
                    }),
                    returned_count: 1,
                    target: last.then_some(LifecycleTargetObservation {
                        revision: 1,
                        phase: LifecycleTerminalPhase::Exited {
                            terminate_requested: false,
                        },
                    }),
                }),
            );
        }
        // The accepted close continues as an ordinary one; its first step is parked here.
        let request = lifecycle(&mut peer);
        let action = request.action;
        reply(
            &mut peer,
            request,
            TerminalLifecycleOutcome::HostFailure(LifecycleHostFailure::HostRefused),
        );
        (peer, action)
    });
    let result = service.execute_close_if_idle_with(command, None, |_, _| {
        unreachable!("an ended terminal is not read")
    });
    let (peer, step) = peer_thread.join().unwrap();
    assert!(matches!(
        result.unwrap().outcome,
        WorkbenchCommandOutcome::TabCloseAccepted { .. }
    ));
    assert_eq!(step, TerminalLifecycleAction::Dispose);
    service.stop_close_maintenance();
    drop(peer);
    let _exit = worker_thread.join().unwrap();
}

#[test]
fn final_admission_counts_evidence_only_for_the_runtime_and_revision_it_was_read_from() {
    // The Workbench changes while the terminal is read.
    let Fixture {
        service,
        mut peer,
        worker_thread,
        close,
    } = fixture();
    service.start_close_maintenance().unwrap();
    let command = conditional(&service, &close, 3100, false);
    let peer_thread = thread::spawn(move || {
        inventory(&mut peer, RUNNING);
        peer
    });
    let result = service
        .execute_close_if_idle_with(command, None, |_, _| {
            let WorkbenchAction::TabClose {
                terminal_context_id,
                tab_id,
                ..
            } = close.action.clone()
            else {
                panic!("Close")
            };
            let rename = WorkbenchCommand {
                request_id: id(3101),
                action: WorkbenchAction::TabRename {
                    terminal_context_id,
                    tab_id,
                    label: WorkbenchLabel::parse("renamed").unwrap(),
                },
                ..close.clone()
            };
            let WorkbenchResponse::Command(renamed) = service
                .execute_workbench(WorkbenchRequest::Command(rename).try_into().unwrap(), true)
                .unwrap()
            else {
                panic!("rename")
            };
            assert!(!matches!(
                renamed.outcome,
                WorkbenchCommandOutcome::Rejected { .. }
            ));
            vec![CloseFacts {
                report: Some(ShellReport::AtPrompt),
                sample: None,
            }]
        })
        .unwrap();
    assert!(rejected(
        &result,
        WorkbenchRejectionReason::RevisionMismatch
    ));
    let peer = peer_thread.join().unwrap();

    // Evidence read from another incarnation of the terminal proves nothing about this one.
    let worker = WorkerPlacement {
        worker_id: orchbee_capability_node_protocol::WorkerId::from_bytes([9; 16]).unwrap(),
        generation: WorkerGeneration::new(NonZeroU64::MIN),
    };
    let command = conditional(&service, &close, 3200, false);
    let command = WorkbenchCommand {
        expected_revision: read_snapshot(&service).revision,
        ..command
    };
    let mut session = service.coordinator.lock().unwrap();
    let Some(Ok(members)) = session.prepare_terminal_tab_idle_close(command.clone(), &[worker])
    else {
        panic!("prepared")
    };
    let [(WorkbenchTabCloseMemberRuntime::Runtime { target, .. }, Some(_))] = members.as_slice()
    else {
        panic!("one live member")
    };
    let restarted = WorkbenchTabCloseRuntimeTarget::new(
        target.worker_id(),
        target.worker_generation(),
        target.terminal_id(),
        HostTerminalIdentity::new(
            HostCreationId::from_bytes([200; 16]).unwrap(),
            HostEpoch::from_bytes([4; 16]).unwrap(),
            HostTerminalId::from_bytes([201; 16]).unwrap(),
        ),
        target.fence(),
    );
    let quiet = |target| WorkbenchTabCloseMemberRuntime::QuietRuntime {
        target,
        observed_phase: RUNNING,
    };
    let result = session
        .execute_terminal_tab_close_with_idle_proof(
            command,
            &[worker],
            true,
            Instant::now(),
            &[quiet(restarted)],
        )
        .unwrap();
    assert!(rejected(
        &result,
        WorkbenchRejectionReason::ConfirmationRequired
    ));
    drop(session);

    // Without a sampler to read the terminal, the close asks.
    let command = conditional(&service, &close, 3300, false);
    let command = WorkbenchCommand {
        expected_revision: read_snapshot(&service).revision,
        ..command
    };
    let mut peer = peer;
    let peer_thread = thread::spawn(move || {
        inventory(&mut peer, RUNNING);
        peer
    });
    let result = service.execute_terminal_tab_close(command, None).unwrap();
    assert!(rejected(
        &result,
        WorkbenchRejectionReason::ConfirmationRequired
    ));
    let peer = peer_thread.join().unwrap();
    service.stop_close_maintenance();
    drop(peer);
    let _exit = worker_thread.join().unwrap();
}
