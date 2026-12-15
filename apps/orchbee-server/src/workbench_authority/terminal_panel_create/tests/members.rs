use super::*;
use crate::test_support::WorkbenchFixture;
use crate::workbench_projection::WorkbenchProjectionStore;
use orchbee_workbench_protocol::{Panel, TerminalPresentationId, WorkbenchPanelTerminalTarget};

fn fixture() -> (WorkbenchAuthority, WorkbenchGrant, WorkbenchCommand) {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(700)).unwrap()).unwrap();
    authority.append_fixture_tab(binding(1)).unwrap();
    let snapshot = authority.snapshot();
    let context = &snapshot.terminal_contexts[0];
    let tab = &context.tabs[0];
    let PanelNode::Panel(Panel { panel_id, .. }) = &tab.root else {
        panic!()
    };
    let command = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(900)).unwrap(),
        session_id: snapshot.session_id.clone(),
        expected_revision: snapshot.revision,
        action: WorkbenchAction::PanelCreateTerminal {
            terminal_context_id: context.terminal_context_id.clone(),
            tab_id: tab.tab_id.clone(),
            panel_id: panel_id.clone(),
            target: WorkbenchPanelTerminalTarget::Child {
                agent_start: None,
                custom_label: None,
                label: WorkbenchLabel::parse("child").unwrap(),
                primary_presentation_id: None,
            },
            geometry: WorkbenchTerminalGeometry::new(80, 24, 0, 0).unwrap(),
            launch: None,
            profile: None,
            options: Default::default(),
        },
    };
    let grant =
        WorkbenchGrant::manage_navigation_and_terminal_create(authority.session_id().clone());
    (authority, grant, command)
}

fn prepare<'a>(
    authority: &'a mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    command: WorkbenchCommand,
) -> Box<PreparedWorkbenchPanelCreate<'a>> {
    let WorkbenchPanelCreateBegin::Admitted(admission) =
        authority.begin_terminal_panel_create(Some(grant), command, None)
    else {
        panic!("admission")
    };
    let WorkbenchPanelCreatePreparation::Prepared(prepared) =
        admission.finish(binding(2), program())
    else {
        panic!("preparation")
    };
    prepared
}

#[test]
fn child_creation_appends_one_identity_with_effect_free_preparation_and_sealed_replay() {
    let (mut authority, grant, command) = fixture();
    let before = authority.snapshot().clone();
    let cursor = authority.last_identity;
    let ledger = authority.ledger.len();
    drop(prepare(&mut authority, &grant, command.clone()));
    assert_eq!(authority.snapshot(), &before);
    assert_eq!(authority.last_identity, cursor);
    assert_eq!(authority.ledger.len(), ledger);
    let prepared = prepare(&mut authority, &grant, command.clone());
    let metadata = prepared.metadata().clone();
    assert_eq!(metadata.panel_id(), metadata.terminal_panel_id());
    assert_eq!(metadata.direction(), None);
    let pending = prepared.commit_into_pending();
    assert_eq!(authority.last_identity, cursor + 1);
    let PanelNode::Panel(found_panel) = &authority.snapshot().terminal_contexts[0].tabs[0].root
    else {
        panic!("must stay one Panel")
    };
    let Some(found_terminal) = found_panel.sole_terminal() else {
        panic!("must stay one Panel")
    };
    let primary_presentation = &found_terminal.primary_presentation;
    let child_presentations = &found_terminal.child_presentations;
    let PanelNode::Panel(found_panel) = &before.terminal_contexts[0].tabs[0].root else {
        panic!()
    };
    let Some(found_terminal) = found_panel.sole_terminal() else {
        panic!()
    };
    let old_primary = &found_terminal.primary_presentation;
    assert_eq!(primary_presentation, old_primary);
    assert_eq!(child_presentations.len(), 1);
    assert_eq!(
        child_presentations[0].presentation_id,
        *metadata.presentation_id()
    );
    assert_eq!(child_presentations[0].binding, Some(binding(2)));
    assert_eq!(child_presentations[0].launch_program, program());
    let WorkbenchPanelCreateBegin::Ready(replay) =
        authority.begin_terminal_panel_create(Some(&grant), command.clone(), None)
    else {
        panic!()
    };
    assert!(
        matches!(replay.outcome, WorkbenchCommandOutcome::PanelTerminalPending { presentation_id, .. } if presentation_id == *metadata.presentation_id())
    );
    let (mut foreign, foreign_grant, foreign_command) = fixture();
    let foreign_token =
        prepare(&mut foreign, &foreign_grant, foreign_command).commit_into_pending();
    assert!(
        authority
            .prepare_terminal_panel_create_settlement(
                foreign_token,
                WorkbenchTerminalOutcome::OutcomeUnknown {}
            )
            .is_err()
    );
    let result = authority
        .prepare_terminal_panel_create_settlement(
            pending,
            WorkbenchTerminalOutcome::OutcomeUnknown {},
        )
        .unwrap()
        .commit();
    assert!(matches!(
        result.outcome,
        WorkbenchCommandOutcome::PanelTerminalCreated {
            terminal_outcome: WorkbenchTerminalOutcome::OutcomeUnknown {},
            ..
        }
    ));
    let WorkbenchPanelCreateBegin::Ready(replay) =
        authority.begin_terminal_panel_create(Some(&grant), command, None)
    else {
        panic!()
    };
    assert_eq!(replay, result);
    assert_eq!(authority.last_identity, cursor + 1);
}

#[test]
fn binding_existing_primary_or_child_preserves_identity_and_labels_without_allocating() {
    for child in [false, true] {
        let (mut authority, grant, mut command) = fixture();
        let mut snapshot = authority.snapshot().clone();
        let PanelNode::Panel(found_panel) = &mut snapshot.terminal_contexts[0].tabs[0].root else {
            panic!()
        };
        let Some(found_terminal) = found_panel
            .contents
            .iter_mut()
            .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
        else {
            panic!()
        };
        let primary_presentation = &mut found_terminal.primary_presentation;
        let child_presentations = &mut found_terminal.child_presentations;
        let target = if child {
            let mut member = primary_presentation.clone();
            member.presentation_id = TerminalPresentationId::parse(&identity(800)).unwrap();
            child_presentations.push(member);
            &mut child_presentations[0]
        } else {
            primary_presentation
        };
        target.binding = None;
        target.label = "automatic".into();
        target.custom_label =
            Some(orchbee_workbench_protocol::PanelCustomLabel::parse("override").unwrap());
        let target_id = target.presentation_id.clone();
        let mut expected = snapshot.clone();
        authority.projection = WorkbenchProjectionStore::load(
            &serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot)).unwrap(),
        )
        .unwrap();
        authority.last_identity = u128::MAX;
        let WorkbenchAction::PanelCreateTerminal { target, .. } = &mut command.action else {
            panic!()
        };
        *target = WorkbenchPanelTerminalTarget::Unbound {
            presentation_id: target_id.clone(),
        };
        let pending = prepare(&mut authority, &grant, command).commit_into_pending();
        let PanelNode::Panel(found_panel) = &mut expected.terminal_contexts[0].tabs[0].root else {
            panic!()
        };
        let Some(found_terminal) = found_panel
            .contents
            .iter_mut()
            .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
        else {
            panic!()
        };
        let primary_presentation = &mut found_terminal.primary_presentation;
        let child_presentations = &mut found_terminal.child_presentations;
        let target = if child {
            &mut child_presentations[0]
        } else {
            primary_presentation
        };
        target.binding = Some(binding(2));
        target.launch_program = program();
        expected.revision = WorkbenchRevision::new(expected.revision.value() + 1);
        assert_eq!(authority.snapshot(), &expected);
        assert_eq!(pending.metadata().presentation_id(), &target_id);
        assert_eq!(authority.last_identity, u128::MAX);
    }
}

#[test]
fn member_creation_rejects_missing_bound_and_unauthorized_targets_before_effect() {
    for case in [
        "missing",
        "bound",
        "navigation-only",
        "creation-only",
        "stale",
    ] {
        let (mut authority, mut grant, mut command) = fixture();
        let mut snapshot = authority.snapshot().clone();
        let PanelNode::Panel(found_panel) = &mut snapshot.terminal_contexts[0].tabs[0].root else {
            panic!()
        };
        let Some(found_terminal) = found_panel
            .contents
            .iter_mut()
            .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
        else {
            panic!()
        };
        let primary_presentation = &mut found_terminal.primary_presentation;
        let WorkbenchAction::PanelCreateTerminal { target, .. } = &mut command.action else {
            panic!()
        };
        match case {
            "missing" => {
                *target = WorkbenchPanelTerminalTarget::Unbound {
                    presentation_id: TerminalPresentationId::parse(&identity(850)).unwrap(),
                }
            }
            "bound" => {
                *target = WorkbenchPanelTerminalTarget::Unbound {
                    presentation_id: primary_presentation.presentation_id.clone(),
                }
            }
            "navigation-only" => grant.create_terminal = false,
            "creation-only" => grant.mutate_navigation = false,
            "stale" => command.expected_revision = WorkbenchRevision::new(0),
            _ => unreachable!(),
        }
        authority.projection = WorkbenchProjectionStore::load(
            &serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot.clone())).unwrap(),
        )
        .unwrap();
        let cursor = authority.last_identity;
        let WorkbenchPanelCreateBegin::Ready(result) =
            authority.begin_terminal_panel_create(Some(&grant), command.clone(), None)
        else {
            panic!("{case}")
        };
        assert!(
            matches!(
                result.outcome,
                WorkbenchCommandOutcome::Denied {} | WorkbenchCommandOutcome::Rejected { .. }
            ),
            "{case}: {:?}",
            result.outcome
        );
        assert_eq!(authority.snapshot(), &snapshot);
        assert_eq!(authority.last_identity, cursor);
        assert!(!authority.retired);
        let WorkbenchPanelCreateBegin::Ready(replay) =
            authority.begin_terminal_panel_create(Some(&grant), command, None)
        else {
            panic!()
        };
        assert_eq!(replay, result);
    }
}

#[test]
fn publication_only_close_fences_child_creation_and_existing_member_binding() {
    use crate::{
        WorkbenchTabCloseBegin, WorkbenchTabClosePreparation, WorkbenchTabCloseResolution,
    };
    let (mut authority, grant, mut command) = fixture();
    let grant = grant.with_terminal_lifecycle();
    let mut snapshot = authority.snapshot().clone();
    let PanelNode::Panel(found_panel) = &mut snapshot.terminal_contexts[0].tabs[0].root else {
        panic!()
    };
    let Some(found_terminal) = found_panel
        .contents
        .iter_mut()
        .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
    else {
        panic!()
    };
    let primary_presentation = &mut found_terminal.primary_presentation;
    primary_presentation.binding = None;
    let presentation_id = primary_presentation.presentation_id.clone();
    authority.projection = WorkbenchProjectionStore::load(
        &serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot.clone())).unwrap(),
    )
    .unwrap();
    let WorkbenchAction::PanelCreateTerminal {
        terminal_context_id,
        tab_id,
        panel_id,
        ..
    } = &command.action
    else {
        panic!()
    };
    let mut close = command.clone();
    close.request_id = WorkbenchRequestId::parse(&identity(950)).unwrap();
    close.action = WorkbenchAction::PanelClose {
        terminal_context_id: terminal_context_id.clone(),
        tab_id: tab_id.clone(),
        panel_id: panel_id.clone(),
        presentation_id: None,
    };
    let WorkbenchTabCloseBegin::Admitted(admission) =
        authority.begin_terminal_tab_close(Some(&grant), close)
    else {
        panic!()
    };
    let WorkbenchTabCloseResolution::Primary(primary) = admission.resolve_after_composition()
    else {
        panic!()
    };
    let WorkbenchTabClosePreparation::Prepared(prepared) =
        primary.finish_resolved_members(vec![], std::time::Instant::now())
    else {
        panic!()
    };
    let _ = prepared.commit();
    let cursor = authority.last_identity;
    for bind in [false, true] {
        if bind {
            let WorkbenchAction::PanelCreateTerminal { target, .. } = &mut command.action else {
                panic!()
            };
            *target = WorkbenchPanelTerminalTarget::Unbound {
                presentation_id: presentation_id.clone(),
            };
        }
        let WorkbenchPanelCreateBegin::Ready(result) =
            authority.begin_terminal_panel_create(Some(&grant), command.clone(), None)
        else {
            panic!()
        };
        assert!(matches!(
            result.outcome,
            WorkbenchCommandOutcome::Unavailable {
                reason: WorkbenchCommandUnavailableReason::TerminalBusy
            }
        ));
        assert!(!authority.ledger.contains_key(&command.request_id));
        assert_eq!(authority.snapshot(), &snapshot);
        assert_eq!(authority.last_identity, cursor);
    }
}

/// A `content` target stacks a new terminal content at its boundary; a child then names the
/// terminal content it joins once the Panel holds two.
#[test]
fn a_content_target_stacks_a_terminal_and_a_child_names_its_parent() {
    let (mut authority, grant, child) = fixture();
    let WorkbenchAction::PanelCreateTerminal {
        terminal_context_id,
        tab_id,
        panel_id,
        geometry,
        ..
    } = child.action.clone()
    else {
        panic!()
    };
    let first = authority.snapshot().terminal_contexts[0].tabs[0]
        .root
        .panels()[0]
        .contents[0]
        .identity()
        .to_owned();
    let create = |authority: &WorkbenchAuthority, id: u128, target| WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
        session_id: authority.session_id().clone(),
        expected_revision: authority.snapshot().revision,
        action: WorkbenchAction::PanelCreateTerminal {
            terminal_context_id: terminal_context_id.clone(),
            tab_id: tab_id.clone(),
            panel_id: panel_id.clone(),
            target,
            geometry,
            launch: None,
            profile: None,
            options: Default::default(),
        },
    };
    let content = create(
        &authority,
        901,
        WorkbenchPanelTerminalTarget::Content {
            label: WorkbenchLabel::parse("stacked").unwrap(),
            custom_label: None,
            agent_start: None,
            index: Some(orchbee_workbench_protocol::WorkbenchContentIndex::new(0).unwrap()),
        },
    );
    let pending = prepare(&mut authority, &grant, content).commit_into_pending();
    let stacked = pending.metadata().presentation_id().clone();
    let panel = &authority.snapshot().terminal_contexts[0].tabs[0]
        .root
        .panels()[0];
    let order: Vec<_> = panel
        .contents
        .iter()
        .map(|content| content.identity())
        .collect();
    assert_eq!(order, [stacked.as_str(), first.as_str()]);

    let child_of = |primary: Option<TerminalPresentationId>| WorkbenchPanelTerminalTarget::Child {
        agent_start: None,
        custom_label: None,
        label: WorkbenchLabel::parse("child").unwrap(),
        primary_presentation_id: primary,
    };
    for (id, primary, reason) in [
        (902, None, WorkbenchRejectionReason::PanelUnavailable),
        (
            903,
            Some(TerminalPresentationId::parse(&identity(4242)).unwrap()),
            WorkbenchRejectionReason::ContentUnavailable,
        ),
    ] {
        let request = create(&authority, id, child_of(primary));
        assert!(matches!(
            authority.begin_terminal_panel_create(Some(&grant), request, None),
            WorkbenchPanelCreateBegin::Ready(WorkbenchCommandResult {
                outcome: WorkbenchCommandOutcome::Rejected { reason: actual, .. },
                ..
            }) if actual == reason
        ));
    }
    let request = create(
        &authority,
        904,
        child_of(Some(TerminalPresentationId::parse(&first).unwrap())),
    );
    let WorkbenchPanelCreateBegin::Admitted(admission) =
        authority.begin_terminal_panel_create(Some(&grant), request, None)
    else {
        panic!("child admission")
    };
    let WorkbenchPanelCreatePreparation::Prepared(prepared) =
        admission.finish(binding(3), program())
    else {
        panic!("child preparation")
    };
    let child = prepared.commit_into_pending();
    let panel = &authority.snapshot().terminal_contexts[0].tabs[0]
        .root
        .panels()[0];
    let joined = panel
        .terminal_holding(child.metadata().presentation_id())
        .unwrap();
    assert_eq!(joined.primary_presentation.presentation_id.as_str(), first);
}
