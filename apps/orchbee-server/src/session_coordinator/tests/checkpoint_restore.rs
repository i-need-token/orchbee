use super::*;
use crate::{session_coordinator::JustEnded, test_support::WorkbenchFixture};
use orchbee_server::{WorkbenchCheckpoint, WorkbenchRestoreTarget};
use serde_json::{Value, json};

mod presentations;

fn restored(
    with_tab_metadata: bool,
) -> (
    SessionCoordinator,
    Vec<WorkbenchRestoreTarget>,
    WorkerPlacement,
) {
    let mut source = session();
    let pending = super::tab_create::pending_first_tab(&mut source, 50, 51);
    source
        .complete_terminal_tab_create(pending, Completion::Unavailable, Some(worker(1)))
        .unwrap();
    let old_owner = orchbee_workbench_protocol::WorkerId::parse(&format!(
        "{:032x}",
        u128::from_be_bytes(worker(1).worker_id.as_bytes())
    ))
    .unwrap();
    let bytes = source
        .workbench
        .as_ref()
        .unwrap()
        .checkpoint(&old_owner)
        .unwrap();
    let mut document: Value = serde_json::from_slice(&bytes).unwrap();
    document["lastIdentity"] = json!(format!("{:032x}", 1024));
    let context = &mut document["terminalContexts"][0];
    context["groups"] =
        json!([{ "groupId": format!("{:032x}", 1000), "label": "group", "color": "cyan" }]);
    context["tabs"][0]["pinned"] = json!(true);
    let mut child = context["tabs"][0]["root"]["primaryPresentation"].clone();
    child["presentationId"] = json!(format!("{:032x}", 1001));
    context["tabs"][0]["root"]["childPresentations"] = json!([child]);
    let mut tab = context["tabs"][0].clone();
    tab["tabId"] = json!(format!("{:032x}", 1002));
    tab["groupId"] = json!(format!("{:032x}", 1000));
    tab["pinned"] = json!(false);
    tab["root"]["panelId"] = json!(format!("{:032x}", 1003));
    tab["root"]["primaryPresentation"]["presentationId"] = json!(format!("{:032x}", 1004));
    tab["root"]["childPresentations"] = json!([]);
    context["tabs"].as_array_mut().unwrap().push(tab);
    if !with_tab_metadata {
        context["groups"] = json!([]);
        context["tabs"][0]["pinned"] = json!(false);
        context["tabs"][1]["groupId"] = Value::Null;
    }
    let primary =
        document["terminalContexts"][0]["tabs"][0]["root"]["primaryPresentation"]["presentationId"]
            .clone();
    document["terminalDirectories"] = json!([
        {"presentationId":primary,"path":"C:/primary"},
        {"presentationId":format!("{:032x}",1001),"path":"C:/child"}
    ]);

    let placement = WorkerPlacement {
        worker_id: WorkerId::from_bytes([10; 16]).unwrap(),
        generation: worker(2).generation,
    };
    let owner = orchbee_workbench_protocol::WorkerId::parse(&format!(
        "{:032x}",
        u128::from_be_bytes(placement.worker_id.as_bytes())
    ))
    .unwrap();
    let authority = WorkbenchCheckpoint::parse(&serde_json::to_vec(&document).unwrap())
        .unwrap()
        .reconstruct(SessionId::parse(&format!("{:032x}", 2000)).unwrap(), &owner)
        .unwrap();
    let targets = authority.restoration_targets(&owner).unwrap();
    (SessionCoordinator::new(Some(authority)), targets, placement)
}

#[test]
fn restart_rebinds_children_and_grouped_pinned_tabs_before_open_reuses_first_terminal() {
    let (mut coordinator, targets, worker) = restored(true);
    assert_eq!(targets.len(), 3);
    let before = coordinator.workbench.as_ref().unwrap().snapshot().clone();
    let pending: Vec<_> = targets
        .iter()
        .enumerate()
        .map(|(index, target)| {
            coordinator
                .prepare_checkpoint_terminal(
                    target,
                    CreateInputs::new(
                        Some(id(100 + index as u128)),
                        Some(expiry()),
                        Some(worker),
                        LaunchCapture::absent(),
                    ),
                    None,
                )
                .unwrap()
        })
        .collect();
    let membership = coordinator
        .workbench
        .as_ref()
        .unwrap()
        .fixture_presentation_membership()
        .unwrap();
    assert_eq!(membership.members().len(), 3);
    assert!(
        coordinator
            .workbench
            .as_ref()
            .unwrap()
            .fixture_tree_membership()
            .is_ok(),
        "canonical groups, pins and children are valid structural membership"
    );

    for (index, pending) in pending.into_iter().enumerate() {
        let authorization = launch_authorization(pending.command());
        assert_eq!(authorization.worker_id(), worker.worker_id);
        let identity = HostTerminalIdentity::new(
            HostCreationId::from_bytes([3; 16]).unwrap(),
            HostEpoch::from_bytes([4; 16]).unwrap(),
            HostTerminalId::from_bytes([(index + 1) as u8; 16]).unwrap(),
        );
        let completion = Completion::Launch(
            TerminalLaunchResult::new(
                authorization,
                TerminalLaunchOutcome::HostAccepted(HostLaunchAccepted::new(
                    identity,
                    HostLaunchState::Started(
                        orchbee_capability_node_protocol::TerminalPixelGeometry::new(80, 24, 8, 16)
                            .unwrap(),
                    ),
                )),
            )
            .unwrap(),
        );
        coordinator
            .complete(pending, completion, Some(worker))
            .unwrap();
    }

    let after = coordinator.workbench.as_ref().unwrap().snapshot();
    assert_eq!(after.navigation, before.navigation);
    assert_eq!(after.terminal_contexts[0].tabs.len(), 2);
    assert_eq!(
        after.terminal_contexts[0].groups,
        before.terminal_contexts[0].groups
    );
    assert!(after.terminal_contexts[0].tabs[0].pinned);

    // Closing the restored pinned Panel must settle both its primary and child,
    // then retarget Open onto the surviving grouped Tab's exact fresh binding.
    for index in 0..2 {
        let snapshot = coordinator.workbench.as_ref().unwrap().snapshot();
        let context = &snapshot.terminal_contexts[0];
        let tab = &context.tabs[0];
        let orchbee_workbench_protocol::PanelNode::Panel(orchbee_workbench_protocol::Panel {
            panel_id,
            ..
        }) = &tab.root
        else {
            panic!("restored Panel")
        };
        let close = orchbee_workbench_protocol::WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 3000 + index)).unwrap(),
            session_id: snapshot.session_id.clone(),
            expected_revision: snapshot.revision,
            action: orchbee_workbench_protocol::WorkbenchAction::PanelClose {
                terminal_context_id: context.terminal_context_id.clone(),
                tab_id: tab.tab_id.clone(),
                panel_id: panel_id.clone(),
                presentation_id: None,
                leave_confirmed: false,
            },
        };
        let result = coordinator
            .execute_terminal_tab_close(close.clone(), &[worker], true, std::time::Instant::now())
            .unwrap();
        assert!(matches!(
            result.outcome,
            orchbee_workbench_protocol::WorkbenchCommandOutcome::PanelCloseAccepted { .. }
        ));
        super::multileaf_membership::drive_close_to_publication(&mut coordinator, &close);
        if index == 0 {
            assert_eq!(
                coordinator
                    .workbench
                    .as_ref()
                    .unwrap()
                    .snapshot()
                    .terminal_contexts[0]
                    .groups,
                before.terminal_contexts[0].groups,
                "closing the pinned Tab preserves the surviving grouped Tab"
            );
        }
    }

    let context = &coordinator
        .workbench
        .as_ref()
        .unwrap()
        .snapshot()
        .terminal_contexts[0];
    assert!(context.tabs.is_empty());
    assert!(
        context.groups.is_empty(),
        "closing the last member removes its source group"
    );
}

#[test]
fn restart_refusal_does_not_commit_a_second_physical_reservation() {
    let (mut coordinator, targets, worker) = restored(true);
    let pending = coordinator
        .prepare_checkpoint_terminal(
            &targets[0],
            CreateInputs::new(
                Some(id(100)),
                Some(expiry()),
                Some(worker),
                LaunchCapture::absent(),
            ),
            None,
        )
        .unwrap();
    let before = coordinator.workbench.as_ref().unwrap().snapshot().clone();
    assert!(
        coordinator
            .prepare_checkpoint_terminal(
                &targets[0],
                CreateInputs::new(
                    Some(id(101)),
                    Some(expiry()),
                    Some(worker),
                    LaunchCapture::absent()
                ),
                None
            )
            .is_err()
    );
    assert_eq!(coordinator.workbench.as_ref().unwrap().snapshot(), &before);
    let next = coordinator
        .prepare_checkpoint_terminal(
            &targets[1],
            CreateInputs::new(
                Some(id(102)),
                Some(expiry()),
                Some(worker),
                LaunchCapture::absent(),
            ),
            None,
        )
        .unwrap();
    assert_eq!(
        u128::from_be_bytes(
            launch_authorization(next.command())
                .terminal_id()
                .as_bytes()
        ),
        2
    );
    coordinator
        .complete(pending, Completion::Unknown, Some(worker))
        .unwrap();
    coordinator
        .complete(next, Completion::Unavailable, Some(worker))
        .unwrap();
}

/// A terminal that ended before its folder was ever sampled is still saved ended, in the folder its
/// creation started it in, and its restore holds it instead of starting it again. Only the exact
/// incarnation's first end counts. Its computer may have ended it on the way down, so a save that may
/// be the last one starts it again until a while later.
#[test]
fn an_ended_terminal_is_saved_ended_in_the_folder_it_started_in() {
    use crate::terminal_coordinator::BindingViewerTarget;
    use orchbee_workbench_protocol::PresentationTerminalEnd as End;
    let mut coordinator = empty_session();
    let context = super::tab_create::configure_workspace(&mut coordinator, "C:/work");
    let revision = snapshot(&mut coordinator).revision.value();
    let command =
        super::tab_create::context_tab_command(&coordinator, 10, revision, context, "program");
    let pending = super::tab_create::dispatch_tab(&mut coordinator, command, 11);
    let completion = super::tab_create::immediate_completion(pending.command());
    coordinator
        .complete_terminal_tab_create(pending, completion, Some(worker(1)))
        .unwrap();
    let committed = snapshot(&mut coordinator);
    let PanelNode::Panel(found_panel) = &committed.terminal_contexts[0].tabs[0].root else {
        panic!("one Panel expected")
    };
    let Some(found_terminal) = found_panel.sole_terminal() else {
        panic!("one Panel expected")
    };
    let primary_presentation = &found_terminal.primary_presentation;
    let binding = primary_presentation.binding.clone().unwrap();
    let ended = BindingViewerTarget {
        terminal_id: orchbee_capability_node_protocol::TerminalId::from_bytes(
            u128::from_str_radix(binding.terminal_id.as_str(), 16)
                .unwrap()
                .to_be_bytes(),
        )
        .unwrap(),
        identity: identity(),
        worker: worker(1),
    };
    let other_creation = BindingViewerTarget {
        identity: HostTerminalIdentity::new(
            HostCreationId::from_bytes([7; 16]).unwrap(),
            ended.identity.host_epoch(),
            ended.identity.terminal_id(),
        ),
        ..ended
    };
    coordinator.note_terminal_end(other_creation, End::Exited { code: 1 });
    coordinator.note_terminal_end(ended, End::Exited { code: 3 });
    coordinator.note_terminal_end(ended, End::Exited { code: 4 });

    let owner = orchbee_workbench_protocol::WorkerId::parse(&format!(
        "{:032x}",
        u128::from_be_bytes(worker(1).worker_id.as_bytes())
    ))
    .unwrap();
    for (just_ended, end) in [
        (JustEnded::Ended, Some(End::Exited { code: 3 })),
        (JustEnded::StillThere, None),
    ] {
        let saved = coordinator
            .checkpoint_with_observations(&owner, &[], None, None, just_ended)
            .unwrap();
        let restored = WorkbenchCheckpoint::parse(&saved)
            .unwrap()
            .reconstruct(SessionId::parse(&format!("{:032x}", 2000)).unwrap(), &owner)
            .unwrap();
        let [target] =
            <[WorkbenchRestoreTarget; 1]>::try_from(restored.restoration_targets(&owner).unwrap())
                .unwrap();
        assert_eq!(target.restored_end(), end);
        assert_eq!(
            target.restored_directory().map(|path| path.as_str()),
            Some("C:/work")
        );
    }
}

/// A restart starts a terminal's own program again, also at the restart after the launch profile it
/// came from was deleted. A command never runs again: its Presentation is held ended.
#[test]
fn a_restart_starts_a_terminals_own_program_again_and_never_its_command() {
    use orchbee_workbench_protocol::{LaunchSelection, PresentationTerminalEnd, WorkbenchAction};
    let owner = orchbee_workbench_protocol::WorkerId::parse(&format!(
        "{:032x}",
        u128::from_be_bytes(worker(1).worker_id.as_bytes())
    ))
    .unwrap();
    let restart = |coordinator: &SessionCoordinator| {
        let saved = coordinator
            .checkpoint_with_observations(&owner, &[], None, None, JustEnded::Ended)
            .unwrap();
        let authority = WorkbenchCheckpoint::parse(&saved)
            .unwrap()
            .reconstruct(SessionId::parse(&format!("{:032x}", 2000)).unwrap(), &owner)
            .unwrap();
        let [target] =
            <[WorkbenchRestoreTarget; 1]>::try_from(authority.restoration_targets(&owner).unwrap())
                .unwrap();
        (SessionCoordinator::new(Some(authority)), target)
    };
    let created = |capture: &LaunchCapture| {
        let mut coordinator = empty_session();
        let context = super::tab_create::configure_workspace(&mut coordinator, "C:/work");
        let revision = snapshot(&mut coordinator).revision.value();
        let mut command =
            super::tab_create::context_tab_command(&coordinator, 10, revision, context, "program");
        if let WorkbenchAction::TabCreate { launch, .. } = &mut command.action {
            *launch = LaunchSelection::new("C:/tools/repl.exe".into(), vec!["-q".into()]).ok();
        }
        let pending =
            super::tab_create::dispatch_tab_with(&mut coordinator, command, 11, capture, None);
        let completion = super::tab_create::immediate_completion(pending.command());
        coordinator
            .complete_terminal_tab_create(pending, completion, Some(worker(1)))
            .unwrap();
        coordinator
    };

    let profile = LaunchCapture::absent()
        .with_profiles(vec![("C:/tools/repl.exe".into(), vec!["-q".into()])]);
    let mut running = created(&profile);
    for reference in [100, 101] {
        let (mut restarted, target) = restart(&running);
        assert_eq!(target.held_end(), None);
        let pending = restarted
            .prepare_checkpoint_terminal(
                &target,
                CreateInputs::new(
                    Some(id(reference)),
                    Some(expiry()),
                    Some(worker(1)),
                    LaunchCapture::absent(),
                ),
                None,
            )
            .unwrap();
        let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = pending.command() else {
            panic!("a restored terminal launches")
        };
        let program = launch.launch().unwrap();
        assert_eq!(program.executable(), "C:/tools/repl.exe");
        assert_eq!(program.arguments(), ["-q"]);
        let completion = super::tab_create::immediate_completion(pending.command());
        restarted
            .complete(pending, completion, Some(worker(1)))
            .unwrap();
        running = restarted;
    }

    let (_, command) = restart(&created(&LaunchCapture::absent()));
    assert_eq!(command.held_end(), Some(PresentationTerminalEnd::Unknown));
}
