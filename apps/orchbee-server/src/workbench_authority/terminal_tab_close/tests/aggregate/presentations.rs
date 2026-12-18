//! Close must account for every physical Presentation in its canonical scope.
use super::*;
use crate::test_support::WorkbenchFixture;
use orchbee_workbench_protocol::{
    Panel, Snapshot, TabGroup, TabGroupColor, WorkbenchPanelTerminalTarget, WorkbenchTabGroupId,
};

fn load(authority: &mut WorkbenchAuthority, snapshot: Snapshot) {
    authority.projection = WorkbenchProjectionStore::load(
        &orchbee_workbench_protocol::serialize_document(
            &orchbee_workbench_protocol::WorkbenchProtocolDocument::Snapshot(snapshot),
        )
        .unwrap(),
    )
    .unwrap();
}

fn add_children(node: &mut PanelNode, next: &mut u128) {
    match node {
        PanelNode::Panel(panel) => {
            let Some(terminal) = panel.sole_terminal_mut() else {
                return;
            };
            let child_presentations = &mut terminal.child_presentations;
            for _ in 0..2 {
                *next += 1;
                child_presentations.push(Presentation {
                    conversation_title: None,
                    new_conversation: None,
                    machine: None,
                    custom_label: None,
                    binding: Some(binding(*next)),
                    label: format!("child {next}"),
                    presentation_id: TerminalPresentationId::parse(&identity(*next + 1000))
                        .unwrap(),
                    launch_failure: None,
                    agent_draft: None,
                    agent_not_resumed: None,
                    agent_start_failure: None,
                    launch_program: None,
                });
            }
        }
        PanelNode::Split { children, .. } => {
            for child in children.iter_mut() {
                add_children(&mut child.node, next);
            }
        }
    }
}

fn decorate(authority: &mut WorkbenchAuthority, context: usize) {
    let mut snapshot = authority.snapshot().clone();
    let context = &mut snapshot.terminal_contexts[context];
    let group_id = WorkbenchTabGroupId::parse(&identity(30000)).unwrap();
    context.groups.push(TabGroup {
        color: TabGroupColor::Cyan,
        group_id: group_id.clone(),
        label: "retained group".into(),
    });
    let mut next = 20000;
    for (index, tab) in context.tabs.iter_mut().enumerate() {
        tab.pinned = index == 0;
        tab.group_id = (index != 0).then(|| group_id.clone());
        add_children(&mut tab.root, &mut next);
    }
    load(authority, snapshot);
}

fn close_primary<'a>(
    authority: &'a mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    close: WorkbenchCommand,
) -> WorkbenchTabClosePrimaryAdmission<'a> {
    if matches!(close.action, WorkbenchAction::WorkspaceClose { .. }) {
        let super::super::super::WorkbenchWorkspaceCloseBegin::Admitted(admission) =
            authority.begin_workspace_close(Some(grant), close)
        else {
            panic!("Workspace admission")
        };
        let WorkbenchTabCloseResolution::Primary(primary) = admission.resolve_after_composition()
        else {
            panic!("Workspace primary")
        };
        *primary
    } else {
        primary(authority, grant, close)
    }
}

fn admit(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    close: &WorkbenchCommand,
    now: Instant,
) -> Vec<WorkbenchTerminalTab> {
    let primary = close_primary(authority, grant, close.clone());
    let members = primary.members().to_vec();
    let runtimes = members
        .iter()
        .map(|m| (runtime(m), Some(LifecycleTerminalPhase::AwaitingStart)))
        .collect();
    let WorkbenchTabClosePreparation::Prepared(prepared) = primary.finish_members(runtimes, now)
    else {
        panic!("complete Close preparation")
    };
    let _ = prepared.commit();
    members
}

fn settle_all(
    authority: &mut WorkbenchAuthority,
    close: &WorkbenchCommand,
    now: Instant,
) -> Vec<WorkbenchTerminalTab> {
    settle_until(authority, close, now, CloseContinuationNext::Publication)
}

/// Ends the terminals of `close`, whose next step then is `last`.
fn settle_until(
    authority: &mut WorkbenchAuthority,
    close: &WorkbenchCommand,
    now: Instant,
    last: CloseContinuationNext,
) -> Vec<WorkbenchTerminalTab> {
    let mut disposed = Vec::new();
    for _ in 0..64 {
        let step = authority
            .next_terminal_tab_close_step_target(&close.request_id, now)
            .unwrap();
        match step.next() {
            CloseContinuationNext::Lifecycle { .. } => {
                disposed.push(step.target().unwrap().member().clone());
                settle_disposed(authority, &close.request_id, step, now);
            }
            CloseContinuationNext::TargetCleanup => {
                let runtime = step.target().unwrap().runtime().unwrap();
                authority
                    .complete_terminal_tab_close_target_cleanup(&close.request_id, runtime)
                    .unwrap();
            }
            next if next == last => return disposed,
            next => panic!("unexpected step {next:?}"),
        }
    }
    panic!("bounded fixture did not settle")
}

fn publish(authority: &mut WorkbenchAuthority, close: &WorkbenchCommand, now: Instant) {
    let _ = authority
        .prepare_terminal_tab_close_publication(&close.request_id, now)
        .unwrap()
        .commit();
}

/// Asks to close the child terminal `child` of the first Panel in Terminal Context `context`.
fn child_close(
    authority: &WorkbenchAuthority,
    id: u128,
    context: usize,
    child: usize,
) -> WorkbenchCommand {
    let context = &authority.snapshot().terminal_contexts[context];
    let tab = &context.tabs[0];
    let panel = tab.root.panels()[0];
    let children = &panel
        .sole_terminal()
        .expect("the fixture's Panel holds one terminal")
        .child_presentations;
    command(
        authority,
        id,
        WorkbenchAction::PanelClose {
            terminal_context_id: context.terminal_context_id.clone(),
            tab_id: tab.tab_id.clone(),
            panel_id: panel.panel_id.clone(),
            presentation_id: Some(children[child].presentation_id.clone()),
            leave_confirmed: false,
        },
    )
}

/// What a Close of a scope wider than a child terminal takes.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Wide {
    Panel,
    Tab,
    Workspace,
}

impl Wide {
    const ALL: [Self; 3] = [Self::Panel, Self::Tab, Self::Workspace];

    /// A Session with this scope, whose Panels hold three terminals each, and the index of its
    /// Terminal Context.
    fn fixture(self) -> (WorkbenchAuthority, WorkbenchGrant, usize) {
        let ((mut authority, grant), context) = match self {
            Self::Panel | Self::Tab => (split_fixture(2), 0),
            Self::Workspace => (super::super::workspace::workspace_fixture(2), 1),
        };
        decorate(&mut authority, context);
        (authority, grant, context)
    }

    fn terminals(self) -> usize {
        if self == Self::Panel { 3 } else { 6 }
    }

    fn close(self, authority: &WorkbenchAuthority, id: u128) -> WorkbenchCommand {
        let snapshot = authority.snapshot();
        let context = &snapshot.terminal_contexts[0];
        let action = match self {
            Self::Panel => WorkbenchAction::PanelClose {
                terminal_context_id: context.terminal_context_id.clone(),
                tab_id: context.tabs[0].tab_id.clone(),
                panel_id: context.tabs[0].root.panels()[0].panel_id.clone(),
                presentation_id: None,
                leave_confirmed: false,
            },
            Self::Tab => WorkbenchAction::TabClose {
                terminal_context_id: context.terminal_context_id.clone(),
                tab_id: context.tabs[0].tab_id.clone(),
                leave_confirmed: false,
            },
            // The fixture Workspace precedes the scenario's first project Workspace.
            Self::Workspace => WorkbenchAction::WorkspaceClose {
                workspace_id: snapshot.navigation.workspaces[1].workspace_id.clone(),
                leave_confirmed: false,
            },
        };
        command(authority, id, action)
    }

    /// `snapshot` without what this scope's Close takes.
    fn removed_from(self, mut snapshot: Snapshot) -> Snapshot {
        match self {
            Self::Panel => {
                let root = &mut snapshot.terminal_contexts[0].tabs[0].root;
                let PanelNode::Split { children, .. } = root else {
                    panic!("the fixture's first Tab is split")
                };
                *root = children[1].node.clone();
            }
            Self::Tab => {
                snapshot.terminal_contexts[0].tabs.remove(0);
            }
            Self::Workspace => {
                let removed = snapshot.navigation.workspaces.remove(1);
                snapshot
                    .navigation
                    .workspace_order
                    .retain(|id| *id != removed.workspace_id);
                snapshot.terminal_contexts.remove(1);
            }
        }
        snapshot
    }
}

fn first_children(node: &mut PanelNode) -> &mut Vec<Presentation> {
    match node {
        PanelNode::Panel(panel) => {
            &mut panel
                .sole_terminal_mut()
                .expect("the fixture's Panel holds one terminal")
                .child_presentations
        }
        PanelNode::Split { children, .. } => first_children(&mut children[0].node),
    }
}

fn unbind(node: &mut PanelNode) {
    match node {
        PanelNode::Panel(panel) => {
            for presentation in panel.presentations_mut() {
                presentation.binding = None;
            }
        }
        PanelNode::Split { children, .. } => {
            for child in children.iter_mut() {
                unbind(&mut child.node);
            }
        }
    }
}

#[test]
fn mixed_panel_close_preserves_unbound_sibling_and_accepts_bound_child_of_unbound_primary() {
    for child_only in [false, true] {
        let (mut authority, grant) = split_fixture(1);
        let mut snapshot = authority.snapshot().clone();
        let context_id = snapshot.terminal_contexts[0].terminal_context_id.clone();
        let tab = &mut snapshot.terminal_contexts[0].tabs[0];
        let tab_id = tab.tab_id.clone();
        let PanelNode::Split { children, .. } = &mut tab.root else {
            panic!()
        };
        unbind(&mut children[1].node);
        let survivor = children[1].node.clone();
        let PanelNode::Panel(found_panel) = &mut children[0].node else {
            panic!()
        };
        let Some(found_terminal) = found_panel.content.terminal_mut() else {
            panic!()
        };
        let panel_id = &mut found_panel.panel_id;
        let primary_presentation = &mut found_terminal.primary_presentation;
        let child_presentations = &mut found_terminal.child_presentations;
        let panel_id = panel_id.clone();
        if child_only {
            let mut child = primary_presentation.clone();
            child.presentation_id = TerminalPresentationId::parse(&identity(60000)).unwrap();
            primary_presentation.binding = None;
            child_presentations.push(child);
        }
        load(&mut authority, snapshot);
        let close = command(
            &authority,
            60001,
            WorkbenchAction::PanelClose {
                terminal_context_id: context_id,
                tab_id,
                panel_id,
                presentation_id: None,
                leave_confirmed: false,
            },
        );
        let now = Instant::now();
        let captured = admit(&mut authority, &grant, &close, now);
        assert_eq!(captured.len(), 1);
        assert_eq!(
            authority.close_record(&close.request_id).unwrap().scope,
            CloseScope::Panel
        );
        assert_eq!(settle_all(&mut authority, &close, now), captured);
        let _ = authority
            .prepare_terminal_tab_close_publication(&close.request_id, now)
            .unwrap()
            .commit();
        assert_eq!(
            authority.snapshot().terminal_contexts[0].tabs[0].root,
            survivor
        );
        assert!(
            authority
                .fixture_presentation_membership()
                .unwrap()
                .is_empty()
        );
    }
}

#[test]
fn unbound_panel_and_tab_close_use_addressed_publication_with_replay_and_scope_fences() {
    for whole_tab in [false, true] {
        let (mut authority, grant) = split_fixture(2);
        let mut snapshot = authority.snapshot().clone();
        let context_id = snapshot.terminal_contexts[0].terminal_context_id.clone();
        let tab = &mut snapshot.terminal_contexts[0].tabs[0];
        let tab_id = tab.tab_id.clone();
        unbind(&mut tab.root);
        let PanelNode::Split { children, .. } = &tab.root else {
            panic!()
        };
        let PanelNode::Panel(Panel { panel_id, .. }) = &children[0].node else {
            panic!()
        };
        let panel_id = panel_id.clone();
        let survivor = children[1].node.clone();
        load(&mut authority, snapshot.clone());
        let close = command(
            &authority,
            60002,
            if whole_tab {
                WorkbenchAction::TabClose {
                    terminal_context_id: context_id.clone(),
                    tab_id: tab_id.clone(),
                    leave_confirmed: false,
                }
            } else {
                WorkbenchAction::PanelClose {
                    terminal_context_id: context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                    presentation_id: None,
                    leave_confirmed: false,
                }
            },
        );
        let now = Instant::now();
        assert!(admit(&mut authority, &grant, &close, now).is_empty());
        assert_eq!(authority.snapshot(), &snapshot);
        assert!(authority.open_close_covers_panel(&context_id, &tab_id, &panel_id));
        assert_eq!(
            authority.aggregate_close_fences_tab(&context_id, &tab_id),
            whole_tab
        );
        let original = authority
            .close_record(&close.request_id)
            .unwrap()
            .result
            .clone();
        let WorkbenchTabCloseBegin::Ready(replay) =
            authority.begin_terminal_tab_close(Some(&grant), close.clone())
        else {
            panic!()
        };
        assert_eq!(replay, original);
        let mut alias = close.clone();
        alias.request_id = WorkbenchRequestId::parse(&identity(60003)).unwrap();
        let WorkbenchTabCloseBegin::Admitted(admission) =
            authority.begin_terminal_tab_close(Some(&grant), alias)
        else {
            panic!()
        };
        let WorkbenchTabCloseResolution::Ready(joined) = admission.resolve_after_composition()
        else {
            panic!()
        };
        assert_eq!(joined.outcome, original.outcome);
        assert!(matches!(authority.outstanding_close_credits(), Ok(1)));
        authority
            .close_record_mut(&close.request_id)
            .unwrap()
            .publication_failed(WorkbenchTabClosePublicationReason::PreparationFailed);
        assert!(matches!(
            authority.terminal_tab_close_status(&close.request_id),
            Some(WorkbenchTabCloseStatus::DisposedAwaitingPublication {
                resumable: true,
                ..
            })
        ));
        let resume = WorkbenchTabCloseResume {
            protocol_version: ProtocolVersion,
            request_id: request_id(60005),
            session_id: close.session_id.clone(),
            terminal_context_id: context_id.clone(),
            tab_id: tab_id.clone(),
            close_request_id: close.request_id.clone(),
            expected_attempt_generation: WorkbenchTabCloseAttemptGeneration::new(1).unwrap(),
        };
        let WorkbenchTabCloseResumeBegin::Admitted(admission) =
            authority.begin_terminal_tab_close_resume(Some(&grant), resume)
        else {
            panic!()
        };
        let WorkbenchTabCloseResumePreparation::Prepared(prepared) = admission.finish(now) else {
            panic!()
        };
        assert!(matches!(
            prepared.commit().outcome,
            WorkbenchTabCloseResumeOutcome::Resumed { .. }
        ));
        assert!(settle_all(&mut authority, &close, now).is_empty());
        let _ = authority
            .prepare_terminal_tab_close_publication(&close.request_id, now)
            .unwrap()
            .commit();
        assert!(!authority.open_close_covers_panel(&context_id, &tab_id, &panel_id));
        let after = authority.snapshot();
        assert_eq!(after.revision.value(), snapshot.revision.value() + 1);
        assert_eq!(
            after.terminal_contexts[0].tabs.last(),
            snapshot.terminal_contexts[0].tabs.last()
        );
        assert_eq!(
            after.terminal_contexts[0].tabs.len(),
            if whole_tab { 1 } else { 2 }
        );
        if !whole_tab {
            assert_eq!(after.terminal_contexts[0].tabs[0].root, survivor);
        }
        assert!(matches!(
            authority.terminal_tab_close_status(&close.request_id),
            Some(WorkbenchTabCloseStatus::Closed { .. })
        ));
    }
}

#[test]
fn unbound_sibling_closes_remain_distinct_and_join_after_tree_collapses() {
    let (mut authority, grant) = split_fixture(1);
    let mut snapshot = authority.snapshot().clone();
    let context_id = snapshot.terminal_contexts[0].terminal_context_id.clone();
    let tab = &mut snapshot.terminal_contexts[0].tabs[0];
    let tab_id = tab.tab_id.clone();
    unbind(&mut tab.root);
    let PanelNode::Split { children, .. } = &tab.root else {
        panic!()
    };
    let panels: Vec<_> = children
        .iter()
        .map(|slot| {
            let PanelNode::Panel(Panel { panel_id, .. }) = &slot.node else {
                panic!()
            };
            panel_id.clone()
        })
        .collect();
    load(&mut authority, snapshot);
    let closes: Vec<_> = panels
        .into_iter()
        .enumerate()
        .map(|(index, panel_id)| {
            command(
                &authority,
                61000 + index as u128,
                WorkbenchAction::PanelClose {
                    terminal_context_id: context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id,
                    presentation_id: None,
                    leave_confirmed: false,
                },
            )
        })
        .collect();
    let now = Instant::now();
    for close in &closes {
        assert!(admit(&mut authority, &grant, close, now).is_empty());
    }
    assert!(matches!(authority.outstanding_close_credits(), Ok(2)));
    let _ = authority
        .prepare_terminal_tab_close_publication(&closes[1].request_id, now)
        .unwrap()
        .commit();
    let alias = command(&authority, 61002, closes[0].action.clone());
    let WorkbenchTabCloseBegin::Admitted(admission) =
        authority.begin_terminal_tab_close(Some(&grant), alias)
    else {
        panic!()
    };
    let WorkbenchTabCloseResolution::Ready(joined) = admission.resolve_after_composition() else {
        panic!()
    };
    assert!(
        matches!(joined.outcome, WorkbenchCommandOutcome::PanelCloseAccepted { close_request_id, .. } if close_request_id == closes[0].request_id)
    );
    let _ = authority
        .prepare_terminal_tab_close_publication(&closes[0].request_id, now)
        .unwrap()
        .commit();
    assert!(authority.snapshot().terminal_contexts[0].tabs.is_empty());
    assert!(!authority.retired);
}

#[test]
fn panel_tab_and_workspace_close_capture_all_children_and_preserve_survivors() {
    for scope in Wide::ALL {
        let (mut authority, grant, _) = scope.fixture();
        let before = authority.snapshot().clone();
        let close = scope.close(&authority, 50000);
        let now = Instant::now();
        let captured = admit(&mut authority, &grant, &close, now);
        assert_eq!(captured.len(), scope.terminals());
        assert_eq!(authority.snapshot(), &before);
        assert_eq!(settle_all(&mut authority, &close, now), captured);
        assert_eq!(
            authority.snapshot(),
            &before,
            "disposal alone cannot remove structure"
        );
        let prepared = authority
            .prepare_terminal_tab_close_publication(&close.request_id, now)
            .unwrap();
        let mut expected = scope.removed_from(before);
        expected.revision = prepared.revision();
        let _ = prepared.commit();
        assert_eq!(authority.snapshot(), &expected);
    }
}

#[test]
fn only_panel_with_multiple_presentations_is_a_whole_tab_scope() {
    let (mut authority, grant) = fixture(1);
    decorate(&mut authority, 0);
    let membership = authority.fixture_presentation_membership().unwrap();
    let member = &membership.members()[0];
    let close = command(
        &authority,
        50001,
        WorkbenchAction::PanelClose {
            terminal_context_id: membership.terminal_context_id().clone(),
            tab_id: member.tab_id().clone(),
            panel_id: member.panel_id().clone(),
            presentation_id: None,
            leave_confirmed: false,
        },
    );
    let now = Instant::now();
    assert_eq!(admit(&mut authority, &grant, &close, now).len(), 3);
    assert_eq!(
        authority.close_record(&close.request_id).unwrap().scope,
        CloseScope::Tab
    );
    settle_all(&mut authority, &close, now);
    let _ = authority
        .prepare_terminal_tab_close_publication(&close.request_id, now)
        .unwrap()
        .commit();
    assert!(authority.snapshot().terminal_contexts[0].tabs.is_empty());
    assert_eq!(authority.snapshot().terminal_contexts[0].groups.len(), 1);
}

#[test]
fn panel_publication_rejects_child_membership_changes_after_disposal() {
    for change in 0..3 {
        let (mut authority, grant) = split_fixture(1);
        decorate(&mut authority, 0);
        let membership = authority.fixture_presentation_membership().unwrap();
        let member = &membership.members()[0];
        let close = command(
            &authority,
            50002,
            WorkbenchAction::PanelClose {
                terminal_context_id: membership.terminal_context_id().clone(),
                tab_id: member.tab_id().clone(),
                panel_id: member.panel_id().clone(),
                presentation_id: None,
                leave_confirmed: false,
            },
        );
        let now = Instant::now();
        admit(&mut authority, &grant, &close, now);
        settle_all(&mut authority, &close, now);
        let mut snapshot = authority.snapshot().clone();
        let children = first_children(&mut snapshot.terminal_contexts[0].tabs[0].root);
        match change {
            0 => {
                children.pop();
            }
            1 => {
                children[0].binding = Some(binding(25000));
            }
            _ => {
                let mut extra = children[0].clone();
                extra.presentation_id = TerminalPresentationId::parse(&identity(25001)).unwrap();
                extra.binding = Some(binding(25001));
                children.push(extra);
            }
        }
        load(&mut authority, snapshot.clone());
        assert!(matches!(
            authority.prepare_terminal_tab_close_publication(&close.request_id, now),
            Err(WorkbenchTabClosePublicationError::CompositionMismatch)
        ));
        assert_eq!(authority.snapshot(), &snapshot);
    }
}

#[test]
fn unknown_child_prevents_publication_and_keeps_every_captured_target() {
    let (mut authority, grant) = fixture(1);
    decorate(&mut authority, 0);
    let snapshot = authority.snapshot().clone();
    let context = &snapshot.terminal_contexts[0];
    let close = command(
        &authority,
        50003,
        WorkbenchAction::TabClose {
            terminal_context_id: context.terminal_context_id.clone(),
            tab_id: context.tabs[0].tab_id.clone(),
            leave_confirmed: false,
        },
    );
    let now = Instant::now();
    let members = admit(&mut authority, &grant, &close, now);
    let first = authority
        .next_terminal_tab_close_step_target(&close.request_id, now)
        .unwrap();
    settle_disposed(&mut authority, &close.request_id, first, now);
    assert!(matches!(
        authority.prepare_terminal_tab_close_publication(&close.request_id, now),
        Err(WorkbenchTabClosePublicationError::NotReady)
    ));
    let child = authority
        .next_terminal_tab_close_step_target(&close.request_id, now)
        .unwrap();
    assert!(members[1..].contains(child.target().unwrap().member()));
    settle_unknown(&mut authority, &close.request_id, child, now);
    assert!(matches!(
        authority.prepare_terminal_tab_close_publication(&close.request_id, now),
        Err(WorkbenchTabClosePublicationError::NotReady)
    ));
    assert_eq!(
        authority
            .close_record(&close.request_id)
            .unwrap()
            .target_count(),
        3
    );
    assert_eq!(authority.snapshot(), &snapshot);
}

#[test]
fn child_close_disposes_one_child_and_keeps_its_panel_primary_siblings_and_tab() {
    let (mut authority, grant) = fixture(1);
    decorate(&mut authority, 0);
    let snapshot = authority.snapshot().clone();
    let context = &snapshot.terminal_contexts[0];
    let context_id = context.terminal_context_id.clone();
    let tab_id = context.tabs[0].tab_id.clone();
    let PanelNode::Panel(found_panel) = &context.tabs[0].root else {
        panic!("single-Panel fixture")
    };
    let Some(found_terminal) = found_panel.sole_terminal() else {
        panic!("single-Panel fixture")
    };
    let panel_id = &found_panel.panel_id;
    let primary_presentation = &found_terminal.primary_presentation;
    let child_presentations = &found_terminal.child_presentations;
    let closing = child_presentations[0].presentation_id.clone();
    let child_close = |id, presentation_id| {
        command(
            &authority,
            id,
            WorkbenchAction::PanelClose {
                terminal_context_id: context_id.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel_id.clone(),
                presentation_id: Some(presentation_id),
                leave_confirmed: false,
            },
        )
    };
    // The primary is not a child: closing it is the Panel's own Close.
    let primary_close = child_close(50010, primary_presentation.presentation_id.clone());
    let close = child_close(50011, closing.clone());
    let WorkbenchTabCloseBegin::Admitted(admission) =
        authority.begin_terminal_tab_close(Some(&grant), primary_close)
    else {
        panic!("admission")
    };
    assert!(matches!(
        admission.resolve_after_composition(),
        WorkbenchTabCloseResolution::Ready(WorkbenchCommandResult {
            outcome: WorkbenchCommandOutcome::Rejected {
                reason: WorkbenchRejectionReason::PanelUnavailable,
                ..
            },
            ..
        })
    ));

    let now = Instant::now();
    let captured = admit(&mut authority, &grant, &close, now);
    assert_eq!(captured.len(), 1);
    assert_eq!(captured[0].presentation_id(), &closing);
    assert_eq!(
        authority.close_record(&close.request_id).unwrap().scope,
        CloseScope::Child
    );
    assert!(authority.open_close_names_child(&closing));
    assert!(!authority.open_close_covers_panel(&context_id, &tab_id, panel_id));
    assert!(!authority.aggregate_close_fences_tab(&context_id, &tab_id));
    assert_eq!(settle_all(&mut authority, &close, now), captured);
    let _ = authority
        .prepare_terminal_tab_close_publication(&close.request_id, now)
        .unwrap()
        .commit();

    let mut expected = snapshot.clone();
    first_children(&mut expected.terminal_contexts[0].tabs[0].root).remove(0);
    assert_eq!(
        authority.snapshot().terminal_contexts,
        expected.terminal_contexts
    );
    let remaining = authority.fixture_presentation_membership().unwrap();
    assert_eq!(remaining.members().len(), 2);
    assert!(
        remaining
            .members()
            .iter()
            .all(|member| member.presentation_id() != &closing)
    );
}

#[test]
fn child_close_refuses_a_presentation_its_panel_does_not_hold() {
    let (mut authority, grant) = fixture(1);
    decorate(&mut authority, 0);
    let snapshot = authority.snapshot().clone();
    let mut close = child_close(&authority, 50020, 0, 0);
    if let WorkbenchAction::PanelClose {
        presentation_id, ..
    } = &mut close.action
    {
        *presentation_id = Some(TerminalPresentationId::parse(&identity(59999)).unwrap());
    }
    assert!(matches!(
        ready_outcome(&mut authority, &grant, close),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::PanelUnavailable,
            ..
        }
    ));
    assert_eq!(authority.snapshot(), &snapshot);
}

/// The answer to a Close that starts no operation.
fn ready_outcome(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    close: WorkbenchCommand,
) -> WorkbenchCommandOutcome {
    match authority.begin_terminal_tab_close(Some(grant), close) {
        WorkbenchTabCloseBegin::Ready(result) => result.outcome,
        WorkbenchTabCloseBegin::Admitted(admission) => {
            let WorkbenchTabCloseResolution::Ready(result) = admission.resolve_after_composition()
            else {
                panic!("the Close started an operation")
            };
            result.outcome
        }
    }
}

#[test]
fn a_child_close_holds_up_neither_its_siblings_nor_a_new_child_of_its_panel() {
    for first in [0, 1] {
        let (mut authority, grant) = fixture(1);
        decorate(&mut authority, 0);
        let now = Instant::now();
        let closes = [0, 1].map(|child| {
            let close = child_close(&authority, 50030 + child as u128, 0, child);
            assert_eq!(admit(&mut authority, &grant, &close, now).len(), 1);
            close
        });
        let WorkbenchAction::PanelClose {
            terminal_context_id,
            tab_id,
            panel_id,
            ..
        } = closes[0].action.clone()
        else {
            unreachable!()
        };
        let create = command(
            &authority,
            50032,
            WorkbenchAction::PanelCreateTerminal {
                terminal_context_id,
                tab_id,
                panel_id,
                target: WorkbenchPanelTerminalTarget::Child {
                    agent_start: None,
                    custom_label: None,
                    label: WorkbenchLabel::parse("new child").unwrap(),
                },
                geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
                launch: None,
                profile: None,
                options: Default::default(),
            },
        );
        let WorkbenchPanelCreateBegin::Admitted(admission) =
            authority.begin_terminal_panel_create(Some(&grant), create, None)
        else {
            panic!("a closing child must not hold up a new one")
        };
        let WorkbenchPanelCreatePreparation::Prepared(prepared) =
            admission.finish(binding(26000), None)
        else {
            panic!("child preparation")
        };
        let _pending = prepared.commit_into_pending();

        for index in [first, 1 - first] {
            assert_eq!(settle_all(&mut authority, &closes[index], now).len(), 1);
            publish(&mut authority, &closes[index], now);
        }
        let remaining = authority.fixture_presentation_membership().unwrap();
        let bindings: Vec<_> = remaining
            .members()
            .iter()
            .map(WorkbenchTerminalTab::binding)
            .collect();
        assert_eq!(bindings, [&binding(700), &binding(26000)]);
        assert!(!authority.retired);
    }
}

#[test]
fn a_wider_close_ends_what_the_closes_inside_it_do_not_and_publishes_after_them() {
    for scope in Wide::ALL {
        let (mut authority, grant, context) = scope.fixture();
        let before = authority.snapshot().clone();
        let now = Instant::now();
        let inner = child_close(&authority, 50040, context, 0);
        let ended = admit(&mut authority, &grant, &inner, now);
        let outer = scope.close(&authority, 50041);
        let captured = admit(&mut authority, &grant, &outer, now);
        assert_eq!(captured.len(), scope.terminals() - 1);
        assert!(!captured.contains(&ended[0]));

        // Everything in the scope is closing now, so nothing inside it starts another Close.
        let sibling = child_close(&authority, 50042, context, 1);
        assert!(matches!(
            ready_outcome(&mut authority, &grant, sibling),
            WorkbenchCommandOutcome::Unavailable {
                reason: WorkbenchCommandUnavailableReason::TerminalBusy
            }
        ));

        assert_eq!(
            settle_until(&mut authority, &outer, now, CloseContinuationNext::Parked),
            captured
        );
        assert!(matches!(
            authority.prepare_terminal_tab_close_publication(&outer.request_id, now),
            Err(WorkbenchTabClosePublicationError::NotReady)
        ));
        assert!(matches!(
            authority.terminal_tab_close_status(&outer.request_id),
            Some(WorkbenchTabCloseStatus::Closing { .. })
        ));
        assert_eq!(authority.snapshot(), &before);

        // The wait costs the wider Close none of its attempt.
        let late = now + Duration::from_secs(29);
        assert_eq!(settle_all(&mut authority, &inner, late), ended);
        publish(&mut authority, &inner, late);
        let later = now + Duration::from_secs(40);
        assert!(settle_all(&mut authority, &outer, later).is_empty());
        publish(&mut authority, &outer, later);
        let mut expected = scope.removed_from(before);
        expected.revision = authority.snapshot().revision;
        assert_eq!(authority.snapshot(), &expected);
        assert_eq!(authority.outstanding_close_credits().ok(), Some(0));
        assert!(!authority.retired);
    }
}

#[test]
fn a_person_renews_a_wider_close_with_the_stopped_ones_inside_it() {
    let (mut authority, grant, context) = Wide::Tab.fixture();
    let now = Instant::now();
    let inner = child_close(&authority, 50050, context, 0);
    admit(&mut authority, &grant, &inner, now);
    let stop = |authority: &mut WorkbenchAuthority, at| {
        spend_automatic_renewals(authority, &inner.request_id);
        assert_eq!(
            authority
                .next_terminal_tab_close_step(&inner.request_id, at)
                .unwrap(),
            CloseContinuationNext::Parked
        );
    };
    let stopped = now + Duration::from_secs(30);
    stop(&mut authority, stopped);

    // A conditional Close leaves a stopped one to the person.
    let outer = Wide::Tab.close(&authority, 50051);
    let WorkbenchAction::TabClose {
        terminal_context_id,
        tab_id,
        ..
    } = outer.action.clone()
    else {
        unreachable!()
    };
    let conditional = command(
        &authority,
        50052,
        WorkbenchAction::TabCloseIfIdle {
            terminal_context_id: terminal_context_id.clone(),
            tab_id: tab_id.clone(),
            leave_confirmed: false,
        },
    );
    assert!(matches!(
        ready_outcome(&mut authority, &grant, conditional),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ConfirmationRequired,
            ..
        }
    ));

    // The person's own Close takes the stopped one along.
    let WorkbenchTabCloseBegin::Admitted(admission) =
        authority.begin_terminal_tab_close(Some(&grant), outer.clone())
    else {
        panic!("Close admission")
    };
    let WorkbenchTabCloseResolution::Primary(primary) =
        admission.resolve_after_confirmation(stopped, true)
    else {
        panic!("a stopped Close inside must not refuse the wider one")
    };
    let runtimes = primary
        .members()
        .iter()
        .map(|member| (runtime(member), Some(LifecycleTerminalPhase::AwaitingStart)))
        .collect();
    let WorkbenchTabClosePreparation::Prepared(prepared) =
        primary.finish_members(runtimes, stopped)
    else {
        panic!("Close preparation")
    };
    let _ = prepared.commit();
    assert!(matches!(
        authority
            .next_terminal_tab_close_step(&inner.request_id, stopped)
            .unwrap(),
        CloseContinuationNext::Lifecycle { .. }
    ));

    // The Close a person sees offers the retry of one inside it, and carries it out.
    settle_until(
        &mut authority,
        &outer,
        stopped,
        CloseContinuationNext::Parked,
    );
    let again = stopped + Duration::from_secs(30);
    stop(&mut authority, again);
    assert!(matches!(
        authority.terminal_tab_close_status(&outer.request_id),
        Some(WorkbenchTabCloseStatus::CleanupBlocked {
            resumable: true,
            ..
        })
    ));
    let resume = WorkbenchTabCloseResume {
        protocol_version: ProtocolVersion,
        request_id: request_id(50053),
        session_id: outer.session_id.clone(),
        terminal_context_id,
        tab_id,
        close_request_id: outer.request_id.clone(),
        expected_attempt_generation: WorkbenchTabCloseAttemptGeneration::new(1).unwrap(),
    };
    let WorkbenchTabCloseResumeBegin::Admitted(admission) =
        authority.begin_terminal_tab_close_resume(Some(&grant), resume)
    else {
        panic!("Resume admission")
    };
    let WorkbenchTabCloseResumePreparation::Prepared(prepared) = admission.finish(again) else {
        panic!("Resume preparation")
    };
    assert!(matches!(
        prepared.commit().outcome,
        WorkbenchTabCloseResumeOutcome::Resumed { .. }
    ));
    assert_eq!(settle_all(&mut authority, &inner, again).len(), 1);
    publish(&mut authority, &inner, again);
    settle_all(&mut authority, &outer, again);
    publish(&mut authority, &outer, again);
    assert_eq!(
        authority.snapshot().terminal_contexts[context].tabs.len(),
        1
    );
}
