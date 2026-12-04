use super::*;
use crate::workbench_projection::ClientContextLocation;
use orchbee_workbench_protocol::{
    SessionId, WorkbenchProjectId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
};

fn workspace(project: u8, number: u8) -> Context {
    Context {
        target: ClientContextTarget {
            session_id: SessionId::parse(&format!("{:032x}", 9)).unwrap(),
            location: ClientContextLocation::Workspace {
                workspace_id: WorkbenchWorkspaceId::parse(&format!("{number:032x}")).unwrap(),
                terminal_context_id: WorkbenchTerminalContextId::parse(&format!(
                    "{:032x}",
                    100 + u16::from(number)
                ))
                .unwrap(),
            },
        },
        project_id: Some(WorkbenchProjectId::parse(&format!("{project:032x}")).unwrap()),
        project: Some("same Project".into()),
        workspace: Some("same 工作区".into()),
    }
}

fn picker() -> Picker {
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.observe_agent_sidebar(true);
    picker.observe_local(vec![
        context(11),
        workspace(1, 21),
        workspace(1, 22),
        workspace(2, 23),
    ]);
    picker
}

#[test]
fn entering_a_created_workspace_reveals_its_group_in_either_publication_order() {
    for focus_first in [false, true] {
        let mut picker = picker();
        picker.observe_focus(Choice::Local, Some(workspace(2, 23).target), None);
        let created = SidebarTarget::Context {
            machine: Choice::Local,
            target: workspace(1, 24).target,
        };
        let existing = SidebarTarget::Context {
            machine: Choice::Local,
            target: workspace(1, 21).target,
        };
        let parent = picker.sidebar_parent(&existing).unwrap();
        assert!(picker.toggle_sidebar_group(&parent));
        assert!(!picker.sidebar_group_expanded(&parent));
        let publish = |picker: &mut Picker| {
            picker.observe_local(vec![workspace(1, 21), workspace(1, 24), workspace(2, 23)]);
        };
        if !focus_first {
            publish(&mut picker);
            assert!(
                !picker.sidebar_group_expanded(&parent),
                "publication alone preserves disclosure"
            );
        }
        picker.observe_focus(Choice::Local, Some(workspace(1, 24).target), None);
        if focus_first {
            publish(&mut picker);
        }
        assert!(picker.sidebar_group_expanded(&parent));
        assert!(picker.enter_sidebar_navigation());
        assert_eq!(picker.sidebar_focused_target(), Some(&created));
        assert!(picker.toggle_sidebar_group(&parent));
        picker.observe_focus(Choice::Local, Some(workspace(1, 24).target), None);
        assert!(
            !picker.sidebar_group_expanded(&parent),
            "same focus does not undo an explicit fold"
        );
    }
}

#[test]
fn sorting_bindings_emit_the_focused_identity_without_navigation_or_repeat() {
    let mut picker = picker();
    assert!(picker.enter_sidebar_navigation());
    let target = picker
        .sidebar_navigation_rows()
        .into_iter()
        .find(|row| matches!(row, SidebarRow::Project { .. }))
        .unwrap()
        .target();
    assert!(picker.focus_sidebar_target(&target));
    for (code, up) in [(KeyCode::Up, true), (KeyCode::Down, false)] {
        assert_eq!(
            picker.sidebar_key(KeyEvent::press(code, Modifiers::CTRL)),
            SidebarIntent::Reorder {
                target: target.clone(),
                up
            }
        );
        assert_eq!(picker.sidebar_focused_target(), Some(&target));
        let mut repeat = KeyEvent::press(code, Modifiers::CTRL);
        repeat.kind = KeyKind::Repeat;
        assert_eq!(picker.sidebar_key(repeat), SidebarIntent::None);
        assert!(picker.request.is_none());
    }
}

fn key(picker: &mut Picker, code: KeyCode) -> SidebarIntent {
    picker.sidebar_key(KeyEvent::press(code, Modifiers::NONE))
}

fn window(picker: &Picker, heights: &[u16], cells: u16, gap: u16) -> SidebarWindow {
    let rows = picker.sidebar_navigation_rows();
    assert_eq!(rows.len(), heights.len());
    picker.space_window_for_row_gaps(&rows, heights, &vec![gap; rows.len()], cells)
}

fn checkpoint(session: u8) -> crate::machine_spaces::checkpoint::Observation {
    use crate::machine_spaces::{Checkpoint, ProjectSummary, Row as SpaceRow};
    let session_id = SessionId::parse(&format!("{session:032x}")).unwrap();
    let mut target = workspace(1, 21).target;
    target.session_id = session_id.clone();
    crate::machine_spaces::checkpoint::Observation::Ready(std::sync::Arc::new(Checkpoint {
        session_id,
        revision: orchbee_workbench_protocol::WorkbenchRevision::new(1),
        metadata_revision: orchbee_workbench_protocol::WorkbenchRevision::new(1),
        git_requested: false,
        known_git: Vec::new().into(),
        projects: [1, 2]
            .into_iter()
            .map(|id| ProjectSummary {
                project_id: WorkbenchProjectId::parse(&format!("{id:032x}")).unwrap(),
                label: "same Project".into(),
            })
            .collect(),
        rows: vec![SpaceRow {
            terminal_directory: None,
            target,
            project_id: Some(WorkbenchProjectId::parse(&format!("{:032x}", 1)).unwrap()),
            label: Some("same 工作区".into()),
            tokens: Default::default(),
            directory: None,
            git: None,
            git_stale: false,
            held: None,
        }]
        .into(),
    }))
}

fn agent(context: ClientContextTarget, number: u64) -> crate::machine_agents::Row {
    crate::machine_agents::test_support::child_of_plain_main(main_agent(context, number))
}

fn main_agent(context: ClientContextTarget, number: u64) -> crate::machine_agents::Row {
    let mut row = crate::machine_agents::test_support::row(number);
    row.target.context = context;
    row
}

fn observe_agents(picker: &mut Picker, rows: Vec<crate::machine_agents::Row>) {
    observe_agents_at(picker, rows, 1);
}

fn observe_agents_at(
    picker: &mut Picker,
    rows: Vec<crate::machine_agents::Row>,
    report_revision: u64,
) {
    let mut checkpoint = crate::machine_agents::test_support::checkpoint(rows)
        .as_ref()
        .clone();
    checkpoint.report_revision =
        orchbee_workbench_protocol::WorkbenchRevision::new(report_revision);
    checkpoint.session_id = SessionId::parse(&format!("{:032x}", 9)).unwrap();
    checkpoint.contexts = picker
        .local_contexts
        .iter()
        .map(|context| context.target.clone())
        .collect::<Vec<_>>()
        .into();
    picker.observe_agents(vec![(
        Choice::Local,
        crate::machine_agents::Observation::Ready(std::sync::Arc::new(checkpoint)),
    )]);
}

#[test]
fn sidebar_source_tracks_release_semantics_without_focus_scroll_or_copy() {
    let mut picker = picker();
    let target = SidebarTarget::Context {
        machine: Choice::Local,
        target: workspace(1, 21).target,
    };
    let rows = picker.sidebar_navigation_rows();
    let window =
        picker.space_window_for_row_gaps(&rows, &vec![1; rows.len()], &vec![0; rows.len()], 3);
    let source = picker.sidebar_source();
    let drawn = source
        .drawn(target.clone(), SidebarPart::Primary, window)
        .unwrap();
    assert_eq!(
        picker.sidebar_activation(&drawn),
        Some(SidebarActivation::Activate(
            target.selection().expect("Context selection")
        ))
    );

    assert!(picker.enter_sidebar_navigation());
    assert!(picker.focus_sidebar_target(&target));
    picker.queue_space_scroll(window, false);
    assert_eq!(picker.sidebar_source(), source);
    assert_eq!(
        picker.sidebar_activation(&drawn),
        Some(SidebarActivation::Activate(
            target.selection().expect("Context selection")
        ))
    );

    let mut relabeled = vec![
        context(11),
        workspace(1, 21),
        workspace(1, 22),
        workspace(2, 23),
    ];
    relabeled[1].workspace = Some("renamed visible copy".into());
    relabeled[1].project = Some("renamed project copy".into());
    picker.observe_local(relabeled);
    assert_eq!(picker.sidebar_source(), source);
    assert_eq!(
        picker.sidebar_activation(&drawn),
        Some(SidebarActivation::Activate(
            target.selection().expect("Context selection")
        ))
    );
}

#[test]
fn sidebar_source_mints_only_live_parts_and_rejects_structurally_stale_release() {
    let mut picker = picker();
    let selected_context = workspace(1, 21).target;
    let agent = agent(selected_context.clone(), 23);
    observe_agents(&mut picker, vec![agent.clone()]);
    let context_target = SidebarTarget::Context {
        machine: Choice::Local,
        target: selected_context.clone(),
    };
    let agent_target = SidebarTarget::Agent {
        machine: Choice::Local,
        target: Box::new(agent.target.clone()),
    };
    picker.observe_focus(Choice::Local, Some(selected_context), None);
    picker.unfold_sidebar_agents(&context_target);
    let project = picker.sidebar_parent(&context_target).unwrap();
    let rows = picker.sidebar_navigation_rows();
    let window =
        picker.space_window_for_row_gaps(&rows, &vec![1; rows.len()], &vec![0; rows.len()], 10);
    let source = picker.sidebar_source();

    assert!(
        source
            .drawn(project.clone(), SidebarPart::Menu, window)
            .is_some()
    );
    assert!(
        source
            .drawn(project.clone(), SidebarPart::Create, window)
            .is_some()
    );
    assert!(
        source
            .drawn(context_target.clone(), SidebarPart::Menu, window)
            .is_some()
    );
    assert!(
        source
            .drawn(context_target.clone(), SidebarPart::Create, window)
            .is_none()
    );
    assert!(source.has_part(&project, SidebarPart::Menu));
    assert!(source.has_part(&project, SidebarPart::Create));
    assert!(source.has_part(&context_target, SidebarPart::Menu));
    assert!(!source.has_part(&context_target, SidebarPart::Create));
    let initial_workspace = SidebarTarget::Context {
        machine: Choice::Local,
        target: context(11).target,
    };
    assert!(
        source
            .drawn(initial_workspace.clone(), SidebarPart::Menu, window)
            .is_some()
    );
    assert!(source.has_part(&initial_workspace, SidebarPart::Menu));
    assert!(!source.has_part(&initial_workspace, SidebarPart::Create));

    picker.open = true;
    let covered = picker.sidebar_source();
    assert!(covered.has_part(&project, SidebarPart::Menu));
    assert!(covered.has_part(&project, SidebarPart::Create));
    assert!(
        covered
            .drawn(project.clone(), SidebarPart::Menu, window)
            .is_none(),
        "surface admission is independent from the semantic control footprint"
    );
    picker.open = false;

    let project_primary = source
        .drawn(project.clone(), SidebarPart::Primary, window)
        .unwrap();
    let context_disclosure = source
        .drawn(context_target.clone(), SidebarPart::Disclosure, window)
        .unwrap();
    let agent_primary = source
        .drawn(agent_target.clone(), SidebarPart::Primary, window)
        .unwrap();
    assert!(
        source
            .drawn(agent_target, SidebarPart::Disclosure, window)
            .is_none()
    );
    let project_disclosure = source
        .drawn(project.clone(), SidebarPart::Disclosure, window)
        .unwrap();
    // A heading folds only through its disclosure; its body is inert.
    assert_eq!(picker.sidebar_activation(&project_primary), None);
    assert_eq!(
        picker.sidebar_activation(&project_disclosure),
        Some(SidebarActivation::ToggleGroup(project.clone()))
    );
    assert_eq!(
        picker.sidebar_activation(&context_disclosure),
        Some(SidebarActivation::ToggleContext(context_target))
    );
    assert!(matches!(
        picker.sidebar_activation(&agent_primary),
        Some(SidebarActivation::Activate(_))
    ));

    let mut refreshed = agent;
    refreshed.sequence = orchbee_workbench_protocol::WorkbenchRevision::new(2);
    refreshed.state = orchbee_workbench_protocol::PanelAgentState::Blocked;
    observe_agents_at(&mut picker, vec![refreshed], 2);
    assert_eq!(picker.sidebar_source(), source);
    assert!(matches!(
        picker.sidebar_activation(&agent_primary),
        Some(SidebarActivation::Activate(_))
    ));

    assert!(picker.toggle_sidebar_group(&project));
    assert!(picker.sidebar_activation(&project_primary).is_none());
    assert!(picker.sidebar_activation(&context_disclosure).is_none());
    assert!(picker.sidebar_activation(&agent_primary).is_none());
}

#[test]
fn sidebar_fixed_actions_revalidate_their_effect_scope_and_availability() {
    let mut picker = picker();
    picker.observe_focus(Choice::Local, Some(workspace(1, 21).target), None);
    let source = picker.sidebar_source();
    let new_workspace = picker.drawn_sidebar_fixed(&source, SidebarFixedAction::NewWorkspace);
    let search = picker.drawn_sidebar_fixed(&source, SidebarFixedAction::Search);
    let settings = picker.drawn_sidebar_fixed(&source, SidebarFixedAction::Settings);
    assert_eq!(
        picker.sidebar_fixed_activation(&new_workspace),
        Some(SidebarFixedActivation::NewWorkspace)
    );
    assert_eq!(
        picker.sidebar_fixed_activation(&search),
        Some(SidebarFixedActivation::Search)
    );
    assert_eq!(
        picker.sidebar_fixed_activation(&settings),
        Some(SidebarFixedActivation::Settings)
    );

    picker.observe_focus(Choice::Local, Some(workspace(1, 22).target), None);
    assert_eq!(
        picker.sidebar_source(),
        source,
        "same-session current movement is not a tree-source change"
    );
    assert!(picker.sidebar_fixed_activation(&new_workspace).is_none());
    assert_eq!(
        picker.sidebar_fixed_activation(&search),
        Some(SidebarFixedActivation::Search)
    );
    assert_eq!(
        picker.sidebar_fixed_activation(&settings),
        Some(SidebarFixedActivation::Settings)
    );

    let source = picker.sidebar_source();
    let settings = picker.drawn_sidebar_fixed(&source, SidebarFixedAction::Settings);
    picker.available = false;
    assert!(picker.sidebar_fixed_activation(&settings).is_none());
    let unavailable = picker.sidebar_source();
    let settings = picker.drawn_sidebar_fixed(&unavailable, SidebarFixedAction::Settings);
    let search = picker.drawn_sidebar_fixed(&unavailable, SidebarFixedAction::Search);
    assert_eq!(
        picker.sidebar_fixed_activation(&settings),
        Some(SidebarFixedActivation::Settings)
    );
    assert!(picker.sidebar_fixed_activation(&search).is_none());
}

#[test]
fn one_main_row_starts_folded_behind_its_workspace_and_keeps_the_persons_choice() {
    let mut picker = picker();
    let context = workspace(1, 21).target;
    let owner = SidebarTarget::Context {
        machine: Choice::Local,
        target: context.clone(),
    };
    let first = main_agent(context.clone(), 23);
    let mut second = main_agent(context.clone(), 24);
    second.order.tab = 1;
    let first_target = SidebarTarget::Agent {
        machine: Choice::Local,
        target: Box::new(first.target.clone()),
    };
    let shown = |picker: &Picker| {
        picker
            .sidebar_navigation_rows()
            .iter()
            .any(|row| row.target() == first_target)
    };
    observe_agents(&mut picker, vec![first.clone()]);
    picker.observe_focus(Choice::Local, Some(context), None);
    assert!(picker.enter_sidebar_navigation());
    assert_eq!(picker.sidebar_focused_target(), Some(&owner));

    // Folded at first, the Workspace row stands for its one main row and opens it.
    assert!(!picker.sidebar_context_agents_expanded(&owner));
    assert!(!shown(&picker));
    assert_eq!(
        key(&mut picker, KeyCode::Enter),
        SidebarIntent::Activate(first_target.selection().unwrap())
    );
    // Unfolded, the main row shows beneath it, and the row opens the Workspace.
    assert_eq!(key(&mut picker, KeyCode::Right), SidebarIntent::None);
    assert!(shown(&picker));
    assert_eq!(
        key(&mut picker, KeyCode::Enter),
        SidebarIntent::Activate(owner.selection().unwrap())
    );
    // The choice lasts as a second main row comes and goes ...
    observe_agents_at(&mut picker, vec![first.clone(), second.clone()], 2);
    assert!(picker.sidebar_context_agents_expanded(&owner));
    observe_agents_at(&mut picker, vec![first.clone()], 3);
    assert!(shown(&picker));
    // ... and so does a fold, which a second main row does not undo.
    assert_eq!(key(&mut picker, KeyCode::Left), SidebarIntent::None);
    assert!(!shown(&picker));
    observe_agents_at(&mut picker, vec![first, second], 4);
    assert!(!picker.sidebar_context_agents_expanded(&owner));
    assert!(picker.request.is_none());
}

#[test]
fn unavailable_agent_source_preserves_explicit_collapse_until_context_disappears() {
    let mut picker = picker();
    let context = workspace(1, 21).target;
    // With two main rows the Workspace starts unfolded, so the toggle is the person's fold.
    let rows = vec![
        main_agent(context.clone(), 23),
        main_agent(context.clone(), 24),
    ];
    observe_agents(&mut picker, rows.clone());
    let owner = SidebarTarget::Context {
        machine: Choice::Local,
        target: context,
    };
    assert!(picker.toggle_sidebar_context_agents(&owner));
    picker.observe_agents(vec![(
        Choice::Local,
        crate::machine_agents::Observation::Unavailable,
    )]);
    assert!(!picker.sidebar_context_agents_expanded(&owner));
    observe_agents(&mut picker, rows);
    assert!(picker.sidebar_context_has_agents(&owner));
    assert!(!picker.sidebar_context_agents_expanded(&owner));
}

#[test]
fn pointer_disclosure_preserves_manual_viewport_and_focus_while_canceling_old_wheel_geometry() {
    for active in [false, true] {
        let mut picker = picker();
        let owner_context = context(11).target;
        observe_agents(&mut picker, vec![main_agent(owner_context.clone(), 23)]);
        let owner = SidebarTarget::Context {
            machine: Choice::Local,
            target: owner_context,
        };
        // The person unfolds the Workspace, whose one main row starts folded.
        assert!(picker.toggle_sidebar_context_agents(&owner));
        let before_row_count = picker.sidebar_navigation_rows().len();
        let retained = SidebarTarget::Context {
            machine: Choice::Local,
            target: workspace(2, 23).target,
        };
        assert!(picker.focus_sidebar_target(&retained));
        let before = {
            let rows = picker.sidebar_navigation_rows();
            let heights = vec![1; rows.len()];
            let gaps = vec![0; rows.len()];
            picker.space_window_for_row_gaps(&rows, &heights, &gaps, 2)
        };
        picker.queue_space_scroll(before, true);
        assert!(picker.settle_sidebar_scroll());
        let manual_top = {
            let rows = picker.sidebar_navigation_rows();
            picker
                .space_window_for_row_gaps(&rows, &vec![1; rows.len()], &vec![0; rows.len()], 2)
                .top
        };
        assert!(manual_top < before.top);
        let manual_anchor = picker.sidebar_navigation_rows()[manual_top].target();
        if !active {
            picker.leave_sidebar_navigation();
        }

        let old_geometry = {
            let rows = picker.sidebar_navigation_rows();
            picker.space_window_for_row_gaps(&rows, &vec![1; rows.len()], &vec![0; rows.len()], 2)
        };
        picker.queue_space_scroll(old_geometry, false);
        assert!(picker.toggle_sidebar_context_agents(&owner));
        assert!(!picker.settle_sidebar_scroll());
        let updated_rows = picker.sidebar_navigation_rows();
        assert_eq!(updated_rows.len() + 1, before_row_count);
        let updated_top = {
            picker
                .space_window_for_row_gaps(
                    &updated_rows,
                    &vec![1; updated_rows.len()],
                    &vec![0; updated_rows.len()],
                    2,
                )
                .top
        };
        // Removing the Agent row before the viewport shifts its row index, not its anchor.
        assert_eq!(updated_rows[updated_top].target(), manual_anchor);
        if active {
            assert_eq!(picker.sidebar_focused_target(), Some(&retained));
        } else {
            assert!(picker.enter_sidebar_navigation());
            assert_eq!(picker.sidebar_focused_target(), Some(&retained));
        }
        assert!(picker.request.is_none());
    }
}

#[test]
fn agent_join_uses_choice_session_and_full_context_location_across_colliding_ids() {
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.observe_agent_sidebar(true);
    let local_workspace = workspace(1, 21).target;
    let mut remote_session_workspace = local_workspace.clone();
    remote_session_workspace.session_id = SessionId::parse(&format!("{:032x}", 10)).unwrap();
    let initial_workspace = Context {
        target: ClientContextTarget {
            session_id: local_workspace.session_id.clone(),
            location: {
                let fixture_context_id =
                    WorkbenchTerminalContextId::parse(&format!("{:032x}", 21)).unwrap();
                ClientContextLocation::Workspace {
                    workspace_id: orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                        fixture_context_id.as_str(),
                    )
                    .unwrap(),
                    terminal_context_id: fixture_context_id,
                }
            },
        },
        project_id: None,
        project: None,
        workspace: Some("same 工作区".into()),
    };
    picker.observe_local(vec![
        Context {
            target: local_workspace.clone(),
            project_id: workspace(1, 21).project_id,
            project: Some("same Project".into()),
            workspace: Some("same 工作区".into()),
        },
        initial_workspace.clone(),
    ]);
    let remote_a = profile(1, "same machine", true);
    let remote_b = profile(2, "same machine", true);
    let choice_a = Choice::Remote(remote_a.id.clone());
    let choice_b = Choice::Remote(remote_b.id.clone());
    picker.replace(&[remote_a, remote_b]);
    picker.observe_spaces(vec![
        (choice_a.clone(), checkpoint(9)),
        (choice_b.clone(), checkpoint(10)),
    ]);

    let checkpoint = |session: &SessionId,
                      contexts: Vec<ClientContextTarget>,
                      rows: Vec<crate::machine_agents::Row>| {
        let mut checkpoint = crate::machine_agents::test_support::checkpoint(rows)
            .as_ref()
            .clone();
        checkpoint.session_id = session.clone();
        checkpoint.contexts = contexts.into();
        crate::machine_agents::Observation::Ready(std::sync::Arc::new(checkpoint))
    };
    picker.observe_agents(vec![
        (
            Choice::Local,
            checkpoint(
                &local_workspace.session_id,
                vec![local_workspace.clone(), initial_workspace.target.clone()],
                vec![
                    agent(local_workspace.clone(), 23),
                    agent(initial_workspace.target.clone(), 24),
                ],
            ),
        ),
        (
            choice_a.clone(),
            checkpoint(
                &local_workspace.session_id,
                vec![local_workspace.clone()],
                vec![agent(local_workspace.clone(), 25)],
            ),
        ),
        (
            choice_b.clone(),
            checkpoint(
                &remote_session_workspace.session_id,
                vec![remote_session_workspace.clone()],
                vec![agent(remote_session_workspace.clone(), 26)],
            ),
        ),
    ]);

    let owners = picker
        .sidebar_navigation_rows()
        .iter()
        .filter_map(|row| match row {
            SidebarRow::Context {
                has_agents: true, ..
            } => Some(row.target()),
            _ => None,
        })
        .collect::<Vec<_>>();
    // Each Workspace has one main row, so each starts folded.
    for owner in &owners {
        assert!(!picker.sidebar_context_agents_expanded(owner));
    }
    for (choice, context, member) in [
        (Choice::Local, local_workspace, 23_u64),
        (Choice::Local, initial_workspace.target, 24),
        (choice_a, workspace(1, 21).target, 25),
        (choice_b, remote_session_workspace, 26),
    ] {
        let owner = SidebarTarget::Context {
            machine: choice.clone(),
            target: context,
        };
        assert!(picker.sidebar_context_has_agents(&owner));
        picker.unfold_sidebar_agents(&owner);
        let visible = picker
            .sidebar_navigation_rows()
            .iter()
            .filter_map(|row| match row {
                SidebarRow::Agent { machine, agent } => {
                    Some(((*machine).clone(), agent.target.member.clone()))
                }
                _ => None,
            })
            .collect::<Vec<_>>();
        assert_eq!(visible.len(), 1);
        assert_eq!(visible[0].0, choice);
        assert_eq!(
            visible[0].1.as_str(),
            format!("{member:032x}"),
            "an Agent crossed its endpoint, Session, or Context owner"
        );
        assert!(picker.toggle_sidebar_context_agents(&owner));
    }
}

#[test]
fn complete_checkpoints_merge_projects_by_id_and_keep_empty_ones() {
    let mut picker = picker();
    let a = profile(1, "same machine", true);
    let b = profile(2, "same machine", true);
    picker.replace(&[a.clone(), b.clone()]);
    picker.observe_spaces(vec![
        (Choice::Local, checkpoint(9)),
        (Choice::Remote(a.id), checkpoint(9)),
        (Choice::Remote(b.id), checkpoint(10)),
    ]);
    let targets: Vec<_> = picker
        .sidebar_navigation_rows()
        .iter()
        .map(SidebarRow::target)
        .collect();
    // The two Projects every machine has show once each; the first holds each machine's
    // Workspace, the second stays though it is empty.
    assert_eq!(
        targets
            .iter()
            .map(|target| matches!(target, SidebarTarget::Project { .. }))
            .collect::<Vec<_>>(),
        [true, false, false, false, true]
    );
    assert!(
        targets
            .iter()
            .enumerate()
            .all(|(i, target)| !targets[..i].contains(target))
    );
    let empty = targets[4].clone();
    assert!(picker.focus_sidebar_target(&empty));
    assert_eq!(key(&mut picker, KeyCode::Enter), SidebarIntent::None);
    assert_eq!(
        key(&mut picker, KeyCode::F(2)),
        SidebarIntent::OpenMenu(empty)
    );
    assert!(picker.request.is_none());
}

#[test]
fn attached_session_without_a_workspace_keeps_its_empty_project_menu_and_creation() {
    let mut snapshot = crate::machine_agents::test_support::fixture();
    snapshot.navigation.workspaces.clear();
    snapshot.navigation.workspace_order.clear();
    snapshot.terminal_contexts.clear();
    let project_id = WorkbenchProjectId::parse(&format!("{:032x}", 70)).unwrap();
    snapshot
        .navigation
        .projects
        .push(orchbee_workbench_protocol::Project {
            project_id: project_id.clone(),
            label: "Empty".into(),
        });
    let mut picker = Picker {
        available: true,
        ..Picker::default()
    };
    picker.observe_agent_sidebar(true);
    picker.observe_native_navigation(
        Choice::Local,
        Some(
            crate::machine_spaces::navigation_projection::SidebarNavigationProjection {
                snapshot: Arc::new(snapshot.clone()),
                pending: None,
                leaving: Vec::new(),
            },
        ),
    );
    picker.observe_focus(Choice::Local, None, None);
    let project = SidebarTarget::Project {
        machine: Choice::Local,
        session_id: snapshot.session_id,
        project_id,
    };
    assert!(
        picker
            .sidebar_navigation_rows()
            .iter()
            .any(|row| row.target() == project)
    );
    let source = picker.sidebar_source();
    assert!(source.has_part(&project, SidebarPart::Menu));
    assert!(source.has_part(&project, SidebarPart::Create));
}

#[test]
fn regroup_and_dissolve_preserve_focused_agent_and_exact_activation() {
    let mut picker = picker();
    let active = workspace(1, 21).target;
    let first = agent(active.clone(), 23);
    let member = ClientMemberTarget {
        tab: first.target.tab.clone(),
        panel: first.target.panel.clone(),
        presentation: first.target.member.clone(),
    };
    let selected = SidebarTarget::Agent {
        machine: Choice::Local,
        target: Box::new(first.target.clone()),
    };
    let expected = Selection {
        machine: Choice::Local,
        context: Some(ClientStartupTarget::Agent(Box::new(first.target.clone()))),
    };
    observe_agents(&mut picker, vec![first, agent(workspace(2, 23).target, 24)]);
    for context in [active.clone(), workspace(2, 23).target] {
        picker.unfold_sidebar_agents(&SidebarTarget::Context {
            machine: Choice::Local,
            target: context,
        });
    }
    picker.observe_focus(Choice::Local, Some(active.clone()), Some(member.clone()));
    assert!(picker.focus_sidebar_target(&selected));
    let context = SidebarTarget::Context {
        machine: Choice::Local,
        target: active.clone(),
    };
    for group in [Some(2), None, Some(1)] {
        let mut rows = picker.local_contexts.to_vec();
        let row = rows.iter_mut().find(|row| row.target == active).unwrap();
        row.project_id = group.map(|id| WorkbenchProjectId::parse(&format!("{id:032x}")).unwrap());
        row.project = group.map(|_| "renamed group".into());
        picker.observe_local(rows);
        assert_eq!(picker.sidebar_focused_target(), Some(&selected));
        assert_eq!(picker.current_context.as_ref(), Some(&active));
        assert_eq!(picker.current_member.as_ref(), Some(&member));
        // A Workspace outside any Project sits under its Session's Recents heading.
        assert!(match picker.sidebar_parent(&context) {
            Some(SidebarTarget::Project { project_id, .. }) => {
                group.is_some_and(|id| project_id.as_str() == format!("{id:032x}"))
            }
            Some(SidebarTarget::Recents { .. }) => group.is_none(),
            _ => false,
        });
        assert_eq!(
            key(&mut picker, KeyCode::Enter),
            SidebarIntent::Activate(expected.clone())
        );
        assert!(picker.request.is_none());
        assert_eq!(
            picker
                .sidebar_navigation_rows()
                .iter()
                .filter(|row| matches!(row, SidebarRow::Agent { .. }))
                .count(),
            2
        );
    }
    // Mouse activation resolves the same existing Tab / Panel / presentation as Enter.
    assert!(picker.activate_sidebar_agent(&expected));
    assert_eq!(picker.request.as_ref(), Some(&expected));
    assert!(
        !picker.open,
        "the Session owns busy and exact-current admission"
    );
}

#[test]
fn project_collapse_keeps_independent_latent_agent_disclosure() {
    use orchbee_workbench_protocol::PanelAgentState;
    let mut picker = picker();
    let first = SidebarTarget::Context {
        machine: Choice::Local,
        target: workspace(1, 21).target,
    };
    let second = SidebarTarget::Context {
        machine: Choice::Local,
        target: workspace(1, 22).target,
    };
    let mut waiting = agent(workspace(1, 21).target, 23);
    waiting.state = PanelAgentState::Blocked;
    observe_agents(
        &mut picker,
        vec![waiting, agent(workspace(1, 22).target, 24)],
    );
    let project = picker.sidebar_parent(&first).unwrap();
    picker.observe_focus(Choice::Local, Some(workspace(1, 21).target), None);
    // Each Workspace has one main row and starts folded; the person unfolds the first.
    assert!(picker.toggle_sidebar_context_agents(&first));
    assert!(picker.focus_sidebar_target(&first));
    assert!(picker.toggle_sidebar_group(&project));
    assert_eq!(picker.sidebar_focused_target(), Some(&project));
    assert!(picker.sidebar_context_agents_expanded(&first));
    assert!(!picker.sidebar_context_agents_expanded(&second));
    assert!(!picker.activate_sidebar_workspace(&Selection {
        machine: Choice::Local,
        context: Some(workspace(1, 21).target.into())
    }));
    assert!(picker.toggle_sidebar_group(&project));
    assert!(picker.sidebar_context_agents_expanded(&first));
    assert!(!picker.sidebar_context_agents_expanded(&second));
    assert_eq!(picker.current_context, Some(workspace(1, 21).target));
    assert!(picker.request.is_none());
}

#[test]
fn regroup_into_collapsed_project_uses_new_parent_then_dissolve_moves_under_recents() {
    let mut picker = picker();
    let owner = SidebarTarget::Context {
        machine: Choice::Local,
        target: workspace(1, 21).target,
    };
    let destination = picker
        .sidebar_parent(&SidebarTarget::Context {
            machine: Choice::Local,
            target: workspace(2, 23).target,
        })
        .unwrap();
    assert!(picker.toggle_sidebar_group(&destination));
    assert!(picker.focus_sidebar_target(&owner));
    let mut rows = picker.local_contexts.to_vec();
    rows[1].project_id = workspace(2, 23).project_id;
    picker.observe_local(rows.clone());
    assert_eq!(picker.sidebar_focused_target(), Some(&destination));
    assert_eq!(picker.sidebar_parent(&owner), Some(destination));
    for row in &mut rows {
        row.project_id = None;
        row.project = None;
    }
    picker.observe_local(rows);
    assert!(picker.focus_sidebar_target(&owner));
    let recents = picker.sidebar_parent(&owner).unwrap();
    assert!(matches!(recents, SidebarTarget::Recents { .. }));
    assert_eq!(picker.sidebar_navigation_rows().len(), 5);
    assert_eq!(key(&mut picker, KeyCode::Left), SidebarIntent::None);
    assert_eq!(picker.sidebar_focused_target(), Some(&recents));
    assert!(picker.request.is_none());
}

#[test]
fn recents_heading_folds_like_a_project_without_menu_reorder_or_activation() {
    let mut picker = picker();
    let rows = picker.sidebar_navigation_rows();
    // The Workspace outside any Project follows every Project, under its Session's heading.
    let [.., heading, last] = rows.as_slice() else {
        unreachable!()
    };
    let (recents, ungrouped) = (heading.target(), last.target());
    assert!(matches!(recents, SidebarTarget::Recents { .. }));
    assert_eq!(picker.sidebar_parent(&ungrouped), Some(recents.clone()));
    let active = context(11).target;
    picker.observe_focus(Choice::Local, Some(active.clone()), None);
    assert!(picker.enter_sidebar_navigation());
    assert_eq!(picker.sidebar_focused_target(), Some(&ungrouped));
    assert_eq!(key(&mut picker, KeyCode::Left), SidebarIntent::None);
    assert_eq!(picker.sidebar_focused_target(), Some(&recents));
    assert_eq!(key(&mut picker, KeyCode::Left), SidebarIntent::None);
    assert!(!picker.sidebar_group_expanded(&recents));
    assert!(
        !picker
            .sidebar_navigation_rows()
            .iter()
            .any(|row| row.target() == ungrouped)
    );
    // The heading has no menu, is never a reorder source and never activates.
    assert_eq!(key(&mut picker, KeyCode::F(2)), SidebarIntent::None);
    assert_eq!(
        picker.sidebar_key(KeyEvent::press(KeyCode::Up, Modifiers::CTRL)),
        SidebarIntent::None
    );
    // Re-entering over the folded current Workspace focuses the heading without unfolding it.
    picker.leave_sidebar_navigation();
    assert!(picker.enter_sidebar_navigation());
    assert_eq!(picker.sidebar_focused_target(), Some(&recents));
    assert!(!picker.sidebar_group_expanded(&recents));
    assert_eq!(key(&mut picker, KeyCode::Right), SidebarIntent::None);
    assert!(picker.sidebar_group_expanded(&recents));
    assert_eq!(key(&mut picker, KeyCode::Right), SidebarIntent::None);
    assert_eq!(picker.sidebar_focused_target(), Some(&ungrouped));
    assert_eq!(key(&mut picker, KeyCode::Left), SidebarIntent::None);
    assert_eq!(key(&mut picker, KeyCode::Enter), SidebarIntent::None);
    assert!(!picker.sidebar_group_expanded(&recents));
    assert_eq!(picker.current_context, Some(active));
    assert!(picker.request.is_none());
    // Once every Workspace belongs to a Project, no Recents heading remains.
    picker.observe_local(vec![workspace(1, 21), workspace(2, 23)]);
    assert!(
        !picker
            .sidebar_navigation_rows()
            .iter()
            .any(|row| matches!(row, SidebarRow::Recents { .. }))
    );
    assert!(!picker.sidebar_target_exists(&recents));
}

#[test]
fn sidebar_focus_disclosure_and_menu_preserve_active_context_until_explicit_activation() {
    let mut picker = picker();
    let active = workspace(1, 22).target;
    picker.observe_focus(Choice::Local, Some(active.clone()), None);
    assert!(picker.enter_sidebar_navigation());
    assert_eq!(
        picker.sidebar_focused_target(),
        Some(&SidebarTarget::Context {
            machine: Choice::Local,
            target: active.clone()
        })
    );
    assert_eq!(key(&mut picker, KeyCode::Left), SidebarIntent::None);
    let project = picker.sidebar_focused_target().unwrap().clone();
    assert!(matches!(project, SidebarTarget::Project { .. }));
    assert_eq!(key(&mut picker, KeyCode::Enter), SidebarIntent::None);
    assert!(!picker.sidebar_group_expanded(&project));
    assert_eq!(
        key(&mut picker, KeyCode::F(2)),
        SidebarIntent::OpenMenu(project.clone())
    );
    assert_eq!(picker.current_context, Some(active.clone()));
    assert!(picker.request.is_none());
    assert_eq!(key(&mut picker, KeyCode::Right), SidebarIntent::None);
    assert_eq!(key(&mut picker, KeyCode::Right), SidebarIntent::None);
    let expected = Selection {
        machine: Choice::Local,
        context: Some(workspace(1, 21).target.into()),
    };
    assert_eq!(
        key(&mut picker, KeyCode::Enter),
        SidebarIntent::Activate(expected)
    );
    assert_eq!(picker.current_context, Some(active));
    assert!(
        picker.request.is_none(),
        "the dispatcher alone admits the returned activation"
    );
}

#[test]
fn sidebar_reconciles_removed_children_to_parent_and_removed_projects_to_neighbor() {
    let mut picker = picker();
    picker.enter_sidebar_navigation();
    let removed = SidebarTarget::Context {
        machine: Choice::Local,
        target: workspace(1, 22).target,
    };
    assert!(picker.focus_sidebar_target(&removed));
    picker.observe_local(vec![context(11), workspace(1, 21), workspace(2, 23)]);
    assert!(
        matches!(picker.sidebar_focused_target(), Some(SidebarTarget::Project { project_id, .. }) if project_id.as_str() == format!("{:032x}", 1))
    );
    assert!(!picker.sidebar_target_exists(&removed));
    picker.observe_local(vec![context(11), workspace(2, 23)]);
    assert!(
        matches!(picker.sidebar_focused_target(), Some(SidebarTarget::Project { project_id, .. }) if project_id.as_str() == format!("{:032x}", 2))
    );
    picker.observe_local(Vec::new());
    assert!(picker.sidebar_navigation_active());
    assert!(picker.sidebar_focused_target().is_none());
    assert_eq!(key(&mut picker, KeyCode::Enter), SidebarIntent::None);
    picker.observe_agent_sidebar(false);
    assert!(!picker.sidebar_navigation_active());
    assert_eq!(key(&mut picker, KeyCode::F(2)), SidebarIntent::None);
    assert!(
        picker.enter_sidebar_navigation(),
        "entry can precede the revealed frame"
    );
    assert_eq!(key(&mut picker, KeyCode::Esc), SidebarIntent::None);
    assert!(!picker.sidebar_navigation_active());
}

#[test]
fn removed_workspace_focus_uses_last_project_even_with_a_stale_agent_observation() {
    let mut picker = picker();
    let row = agent(workspace(1, 21).target, 23);
    let focused = SidebarTarget::Agent {
        machine: Choice::Local,
        target: Box::new(row.target.clone()),
    };
    observe_agents(&mut picker, vec![row]);
    let owner = SidebarTarget::Context {
        machine: Choice::Local,
        target: workspace(1, 21).target,
    };
    picker.unfold_sidebar_agents(&owner);
    assert!(picker.focus_sidebar_target(&focused));
    let project = picker.sidebar_parent(&owner).unwrap();
    picker.observe_local(vec![context(11), workspace(1, 22), workspace(2, 23)]);
    assert!(!picker.sidebar_target_exists(&focused));
    assert_eq!(picker.sidebar_focused_target(), Some(&project));
    assert!(picker.request.is_none());
}

#[test]
fn sidebar_navigation_reveal_uses_visible_tree_heights_and_resumes_after_wheel() {
    let mut picker = picker();
    picker.enter_sidebar_navigation();
    key(&mut picker, KeyCode::End);
    // Two Projects, then the Recents heading over the Workspace outside them.
    let heights = [1, 1, 2, 3, 1, 1, 2];
    let last = window(&picker, &heights, 3, 0);
    assert_eq!((last.top, last.end()), (5, 7));
    picker.queue_space_scroll(last, true);
    assert!(picker.settle_sidebar_scroll());
    assert!(window(&picker, &heights, 3, 0).end() < 7);
    key(&mut picker, KeyCode::End);
    assert_eq!(window(&picker, &heights, 3, 0).end(), 7);
    assert!(picker.request.is_none());
}

#[test]
fn entering_on_a_collapsed_active_workspace_focuses_its_parent_without_disclosure() {
    let mut picker = picker();
    let active = workspace(1, 22).target;
    picker.observe_focus(Choice::Local, Some(active.clone()), None);
    let parent = picker
        .sidebar_parent(&SidebarTarget::Context {
            machine: Choice::Local,
            target: active.clone(),
        })
        .unwrap();
    assert!(picker.toggle_sidebar_group(&parent));
    assert!(!picker.sidebar_navigation_active());
    assert!(picker.sidebar_focused_target().is_none());
    let before: Vec<_> = picker
        .sidebar_navigation_rows()
        .iter()
        .map(SidebarRow::target)
        .collect();
    assert!(picker.enter_sidebar_navigation());
    assert_eq!(picker.sidebar_focused_target(), Some(&parent));
    assert!(!picker.sidebar_group_expanded(&parent));
    assert_eq!(
        picker
            .sidebar_navigation_rows()
            .iter()
            .map(SidebarRow::target)
            .collect::<Vec<_>>(),
        before
    );
    assert_eq!(picker.current_context, Some(active));
    assert!(picker.request.is_none());
}

#[test]
fn width_compare_and_set_rejects_equal_rect_staleness_and_preserves_navigation() {
    use crate::{
        client_view::SidebarSurface,
        tui_layout::{DrawnSidebarWidth, SidebarWidth},
    };
    let width = |columns| SidebarWidth::new(columns).unwrap();
    let mut picker = picker();
    let active = workspace(1, 21).target;
    picker.observe_focus(Choice::Local, Some(active.clone()), None);
    picker.enter_sidebar_navigation();
    let parent = picker
        .sidebar_parent(&SidebarTarget::Context {
            machine: Choice::Local,
            target: active.clone(),
        })
        .unwrap();
    picker.toggle_sidebar_group(&parent);
    key(&mut picker, KeyCode::End);
    let focused = picker.sidebar_focused_target().cloned();
    let queued = window(&picker, &[1; 5], 2, 0);
    picker.queue_space_scroll(queued, true);
    assert!(picker.set_sidebar_width(SidebarWidth::DEFAULT, width(60)));
    assert!(picker.spaces.scroll.is_none());
    assert!(picker.sidebar_navigation_active());
    assert_eq!(picker.sidebar_focused_target(), focused.as_ref());
    assert!(!picker.sidebar_group_expanded(&parent));
    assert_eq!(picker.current_context, Some(active));
    assert!(picker.request.is_none());
    assert_eq!(window(&picker, &[1; 5], 2, 0).end(), 5);
    let viewport = Rect::new(0, 0, 60, 12);
    let old = DrawnSidebarWidth::new(viewport, SidebarSurface::Overlay(width(60))).unwrap();
    assert!(picker.set_sidebar_width(old.preferred(), width(40)));
    let current =
        DrawnSidebarWidth::new(viewport, SidebarSurface::Overlay(picker.sidebar_width())).unwrap();
    assert_eq!(old.sidebar, current.sidebar);
    let before = picker.clone();
    assert!(!picker.set_sidebar_width(old.preferred(), width(28)));
    assert!(!picker.set_sidebar_width(width(40), width(40)));
    assert_eq!(picker, before);
    picker.observe_agent_sidebar(false);
    assert!(!picker.set_sidebar_width(width(40), width(30)));
    picker.observe_agent_sidebar(true);
    picker.show();
    assert!(!picker.set_sidebar_width(width(40), width(30)));
}

#[derive(Clone, Copy, Debug)]
enum Event {
    Key(u8),
    Retain(u8),
    Reverse,
    Agents(u8),
    Toggle(u8),
    Filter,
    Hide,
    Enter,
    Regroup(u8),
}

fn replay(events: &[Event]) -> Result<(), &'static str> {
    let mut picker = picker();
    let original = [workspace(1, 21), workspace(1, 22), workspace(2, 23)];
    let active = original[0].target.clone();
    picker.observe_focus(Choice::Local, Some(active.clone()), None);
    picker.enter_sidebar_navigation();
    for event in events {
        match *event {
            Event::Key(index) => {
                key(
                    &mut picker,
                    [
                        KeyCode::Up,
                        KeyCode::Down,
                        KeyCode::Home,
                        KeyCode::End,
                        KeyCode::Left,
                        KeyCode::Right,
                        KeyCode::Enter,
                        KeyCode::F(2),
                        KeyCode::Esc,
                    ][usize::from(index)],
                );
            }
            Event::Retain(mask) => {
                picker.observe_local(
                    original
                        .iter()
                        .enumerate()
                        .filter(|(i, _)| mask & (1 << i) != 0)
                        .map(|(_, row)| row.clone())
                        .collect(),
                );
            }
            Event::Reverse => {
                let mut rows = picker.local_contexts.to_vec();
                rows.reverse();
                picker.observe_local(rows);
            }
            Event::Regroup(group) => {
                let mut rows = picker.local_contexts.to_vec();
                for row in &mut rows {
                    if !matches!(row.target.location, ClientContextLocation::Workspace { .. }) {
                        continue;
                    }
                    row.project_id = (group > 0)
                        .then(|| WorkbenchProjectId::parse(&format!("{group:032x}")).unwrap());
                    row.project = row.project_id.as_ref().map(|_| "same Project".into());
                }
                picker.observe_local(rows);
            }
            Event::Agents(mask) => {
                observe_agents(
                    &mut picker,
                    original
                        .iter()
                        .enumerate()
                        .filter(|(index, _)| mask & (1 << index) != 0)
                        .map(|(index, context)| agent(context.target.clone(), 23 + index as u64))
                        .collect(),
                );
            }
            Event::Toggle(index) => {
                let owners = picker
                    .sidebar_navigation_rows()
                    .iter()
                    .filter_map(|row| match row {
                        SidebarRow::Context {
                            has_agents: true, ..
                        } => Some(row.target()),
                        _ => None,
                    })
                    .collect::<Vec<_>>();
                if let Some(owner) = owners.get(usize::from(index) % owners.len().max(1)) {
                    picker.toggle_sidebar_context_agents(owner);
                }
            }
            Event::Filter => picker.agent_control(crate::machine_picker::agents::Control::State),
            Event::Hide => picker.observe_agent_sidebar(false),
            Event::Enter => {
                picker.observe_agent_sidebar(true);
                picker.enter_sidebar_navigation();
            }
        }
        if picker.request.is_some() || picker.current_context.as_ref() != Some(&active) {
            return Err("browsing activated a context");
        }
        let targets: Vec<_> = picker
            .sidebar_navigation_rows()
            .iter()
            .map(SidebarRow::target)
            .collect();
        if targets
            .iter()
            .enumerate()
            .any(|(i, target)| targets[..i].contains(target))
        {
            return Err("duplicate stable row identity");
        }
        let rows = picker.sidebar_navigation_rows();
        for row in rows
            .iter()
            .filter(|row| matches!(row, SidebarRow::Agent { .. }))
        {
            let target = row.target();
            let Some(parent) = picker.sidebar_parent(&target) else {
                return Err("visible Agent has no Context parent");
            };
            if !targets.contains(&parent)
                || !picker.sidebar_context_agents_expanded(&parent)
                || !picker.sidebar_target_exists(&target)
            {
                return Err("visible Agent escaped its exact current expanded owner");
            }
        }
        if let Some(target) = picker.sidebar_focused_target() {
            if !targets.contains(target) || !picker.sidebar_target_exists(target) {
                return Err("focused target is not visible and current");
            }
        } else if picker.sidebar_navigation_active() && !targets.is_empty() {
            return Err("nonempty keyboard owner lost focus");
        }
    }
    Ok(())
}

#[test]
fn bounded_sidebar_traces_preserve_identity_focus_and_activation_separation() {
    for seed in [1_u64, 7, 29, 101, 733, 4093] {
        let mut random = seed;
        let events: Vec<_> = (0..128)
            .map(|_| {
                random ^= random << 13;
                random ^= random >> 7;
                random ^= random << 17;
                match random % 9 {
                    0 => Event::Retain(((random >> 8) % 8) as u8),
                    1 => Event::Reverse,
                    2 => Event::Agents(((random >> 8) % 8) as u8),
                    3 => Event::Toggle(((random >> 8) % 4) as u8),
                    4 => Event::Filter,
                    5 => Event::Hide,
                    6 => Event::Enter,
                    7 => Event::Regroup(((random >> 8) % 3) as u8),
                    _ => Event::Key(((random >> 8) % 9) as u8),
                }
            })
            .collect();
        if replay(&events).is_err() {
            let mut reduced = events;
            let mut index = 0;
            while index < reduced.len() {
                let mut candidate = reduced.clone();
                candidate.remove(index);
                if replay(&candidate).is_err() {
                    reduced = candidate;
                    index = 0;
                } else {
                    index += 1;
                }
            }
            panic!("seed {seed}, replay {reduced:?}: {:?}", replay(&reduced));
        }
    }
}

#[test]
fn simple_workspace_opens_the_main_and_nested_disclosure_reaches_the_exact_child() {
    use crate::machine_agents::checkpoint::MainTerminal;

    let mut picker = picker();
    let context = workspace(1, 21).target;
    let owner = SidebarTarget::Context {
        machine: Choice::Local,
        target: context.clone(),
    };
    let mut main = agent(context.clone(), 23);
    main.primary = None;
    let mut child = agent(context.clone(), 25);
    child.primary = Some(std::sync::Arc::new(MainTerminal {
        presentation: main.target.member.clone(),
        label: Some("primary".into()),
        program: None,
        mark: None,
    }));
    child.order.pane = 1;
    let mut other = agent(context, 27);
    other.primary = None;
    other.order.tab = 1;
    let target = |row: &crate::machine_agents::Row| SidebarTarget::Agent {
        machine: Choice::Local,
        target: Box::new(row.target.clone()),
    };
    let main_target = target(&main);
    let child_target = target(&child);
    let other_target = target(&other);

    observe_agents(&mut picker, vec![child.clone(), main.clone()]);
    assert!(picker.focus_sidebar_target(&owner));
    assert_eq!(
        key(&mut picker, KeyCode::Enter),
        SidebarIntent::Activate(main_target.selection().unwrap())
    );

    observe_agents_at(&mut picker, vec![other, child, main], 2);
    let listed = picker.sidebar_navigation_rows();
    let rows: Vec<_> = listed.iter().map(SidebarRow::target).collect();
    let index = rows.iter().position(|row| row == &owner).unwrap();
    assert_eq!(
        &rows[index + 1..index + 3],
        &[main_target.clone(), other_target]
    );
    assert!(!rows.contains(&child_target));
    let source = picker.sidebar_source();
    let window = window(&picker, &vec![1; rows.len()], 32, 0);
    let status = source
        .drawn(child_target.clone(), SidebarPart::Status, window)
        .unwrap();
    assert_eq!(status.status_owner(), Some(&main_target));
    assert_eq!(
        picker.sidebar_activation(&status),
        Some(SidebarActivation::Activate(
            child_target.selection().unwrap()
        ))
    );
    assert!(picker.focus_sidebar_target(&main_target));
    key(&mut picker, KeyCode::Right);
    assert!(picker.sidebar_activation(&status).is_none());
    key(&mut picker, KeyCode::Right);
    assert_eq!(picker.sidebar_focused_target(), Some(&child_target));
    key(&mut picker, KeyCode::Left);
    assert_eq!(picker.sidebar_focused_target(), Some(&main_target));
    key(&mut picker, KeyCode::Left);
    assert_eq!(picker.sidebar_main_expanded(&main_target), Some(false));
    key(&mut picker, KeyCode::Left);
    assert_eq!(picker.sidebar_focused_target(), Some(&owner));
}
