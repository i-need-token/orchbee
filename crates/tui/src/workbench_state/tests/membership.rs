use super::*;
use crate::workbench_projection::ClientContextLocation;
use orchbee_workbench_protocol::{Project, WorkbenchProjectId, WorkbenchWorkspaceId, Workspace};

#[test]
fn unattached_terminal_can_create_and_precommit_refusal_restores_its_exact_selection() {
    for retryable in [false, true] {
        for tab_count in [1, 2] {
            let mut state = state(tab_count);
            let selected = state.active().unwrap().clone();
            state.phase = if retryable {
                ClientPhase::RetryableAttachUnavailable(selected.clone())
            } else {
                ClientPhase::SelectedWithoutAttachment(selected.clone())
            };
            let original_phase = state.phase_kind();
            let operation =
                create_operation(&state, 4, 30, "new").with_origin(CreateOriginKind::Unattached);
            let key = operation.key().clone();
            assert!(state.begin_create(operation));
            assert!(state.invariant_holds());
            assert_eq!(state.active(), Some(&selected));
            assert!(!state.restore_precommit(&key, Some(geometry(80))));
            assert!(state.restore_precommit(&key, None));
            assert_eq!(state.phase_kind(), original_phase);
            assert_eq!(state.active(), Some(&selected));
            assert!(state.invariant_holds());
            if tab_count > 1 {
                assert!(matches!(
                    state.plan_selection(ClientAction::SelectTab(2)),
                    SelectionPlan::Switch { index: 1 }
                ));
            }
        }
    }
}

#[test]
fn shell_exit_during_create_refusal_cannot_restore_controller_authority() {
    let mut state = ready(1);
    let pane = state.focus_pane_ref().unwrap();
    let operation = create_operation(&state, 4, 30, "new");
    let key = operation.key().clone();
    assert!(state.begin_create(operation));
    assert!(state.settle_pane_fault(&pane, PaneFault::ControlLost));
    assert!(state.invariant_holds());
    assert!(state.restore_precommit(&key, None));
    assert_eq!(state.controller_mode(), Some(&ControllerMode::ReadOnly));
    assert!(state.invariant_holds());
}

fn removal_snapshot(tab_count: usize, revision: u64) -> Snapshot {
    Snapshot {
        navigation: {
            let fixture_context_id = context_id(9);
            let fixture_workspace_id = orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                fixture_context_id.as_str(),
            )
            .unwrap();
            Navigation {
                project_order: Vec::new(),
                directories: Vec::new(),
                workspaces: std::iter::once(orchbee_workbench_protocol::Workspace {
                    layout: None,
                    terminal_directory: None,
                    automatic_label: false,
                    workspace_id: fixture_workspace_id.clone(),
                    terminal_context_id: fixture_context_id.clone(),
                    project_id: None,
                    primary_directory_id: None,
                    label: "Workspace".into(),
                })
                .chain(Vec::new())
                .collect(),
                workspace_order: Vec::new(),
                projects: Vec::new(),
                browser_profiles: Vec::new(),
            }
        },
        protocol_version: ProtocolVersion,
        revision: WorkbenchRevision::new(revision),
        session_id: session_id(1),
        terminal_contexts: vec![TerminalContext {
            groups: Vec::new(),
            tabs: (0..tab_count).map(removal_tab).collect(),
            terminal_context_id: context_id(9),
        }],
    }
}

fn removal_tab(index: usize) -> Tab {
    let seed = 5_000 + u128::try_from(index).unwrap() * 10;
    let label = (index + 1).to_string();
    Tab {
        machine: None,
        automatic_label: false,
        group_id: None,
        label: label.clone(),
        pinned: false,
        root: PanelNode::terminal_panel(
            panel_id(seed + 1),
            Presentation {
                conversation_title: None,
                new_conversation: None,
                machine: None,
                custom_label: None,
                binding: Some(PresentationBinding {
                    terminal_id: terminal_id(seed + 4),
                    worker_id: worker_id(seed + 3),
                }),
                label,
                presentation_id: presentation_id(seed + 2),
                launch_failure: None,
                agent_draft: None,
                agent_not_resumed: None,
                agent_start_failure: None,
                launch_program: None,
            },
            Vec::new(),
        ),
        tab_id: tab_id(seed),
    }
}

/// Another window closes the Area of Tabs this window shows: the keys land on the Area beside it
/// at the Tab that Area showed there, not at its first.
#[test]
fn a_removed_area_lands_beside_it_on_the_tab_that_area_showed() {
    let mut snapshot = crate::workbench_state::test_support::two_docked_areas();
    // The Area beside holds a second Tab, the one this window showed there.
    let mut second = crate::workbench_state::test_support::tab(8);
    second.tab_id = tab_id(8_000);
    snapshot.terminal_contexts[1].tabs.push(second.clone());
    let workspace_id = snapshot.navigation.workspaces[0].workspace_id.clone();
    let mut state = ready_with_cache(
        crate::workbench_projection::project_native_context_tabs(
            &snapshot,
            &ClientContextLocation::Workspace {
                workspace_id: workspace_id.clone(),
                terminal_context_id: context_id(2),
            },
        )
        .unwrap(),
    );
    state.prefer_tab(
        &ClientContextLocation::Workspace {
            workspace_id,
            terminal_context_id: context_id(30),
        },
        &second.tab_id,
    );
    snapshot.revision = WorkbenchRevision::new(2);
    snapshot
        .terminal_contexts
        .retain(|context| context.terminal_context_id != context_id(2));
    let workspace = &mut snapshot.navigation.workspaces[0];
    workspace.layout = None;
    workspace.terminal_context_id = context_id(30);
    assert!(state.start_pending_refresh(7));
    let PreparedRefresh::Membership { prepared, .. } =
        state.prepare_refresh(7, WorkbenchSnapshotOutcome::Available { snapshot })
    else {
        panic!("the removed Area has a landing beside it")
    };
    assert_eq!(prepared.selected_tab_id(), Some(&second.tab_id));
}

#[test]
fn removed_workspace_lands_on_first_ordered_empty_workspace() {
    let mut snapshot = super::context_selection::contexts(1, 1);
    let removed = snapshot.navigation.workspaces[1].clone();
    let surviving = snapshot.navigation.workspaces[2].clone();
    let mut state = ready_with_cache(
        crate::workbench_projection::project_native_context_tabs(
            &snapshot,
            &ClientContextLocation::Workspace {
                workspace_id: removed.workspace_id.clone(),
                terminal_context_id: removed.terminal_context_id.clone(),
            },
        )
        .unwrap(),
    );
    let old = state.desired().unwrap().clone();
    let old_pane = state.focus_pane_ref().unwrap();
    assert_eq!(state.controller_mode(), Some(&controlling()));
    snapshot.revision = WorkbenchRevision::new(2);
    snapshot.navigation.workspaces.remove(1);
    snapshot
        .terminal_contexts
        .retain(|context| context.terminal_context_id != removed.terminal_context_id);
    snapshot.navigation.workspace_order = vec![
        surviving.workspace_id.clone(),
        snapshot.navigation.workspaces[0].workspace_id.clone(),
    ];
    assert!(state.start_pending_refresh(7));
    let PreparedRefresh::Membership { prepared, .. } =
        state.prepare_refresh(7, WorkbenchSnapshotOutcome::Available { snapshot })
    else {
        panic!("removed Workspace has a canonical landing")
    };
    assert_eq!(prepared.context_removal().unwrap().generation(), 7);
    assert!(prepared.selected_tab_id().is_none());
    let cleanup = state
        .stage_refresh_membership_cleanup(
            7,
            prepared,
            OperationDeadlines::from_sample(Instant::now()).unwrap(),
        )
        .unwrap();
    let prepared = state
        .prepare_cleaned_membership_candidate(&cleanup, old.anchor())
        .unwrap();
    assert!(matches!(
        state
            .prepare_cleaned_membership_install(&cleanup, prepared, None)
            .unwrap()
            .commit(),
        MembershipInstallDecision::Empty
    ));
    assert_eq!(
        state.cache().location(),
        &ClientContextLocation::Workspace {
            workspace_id: surviving.workspace_id,
            terminal_context_id: surviving.terminal_context_id,
        }
    );
    assert!(state.retained_contexts.is_empty());
    assert_eq!(state.desired(), None);
    assert_eq!(state.attached_key(), None);
    assert_eq!(state.controller_mode(), None);
    assert_eq!(state.focus_pane_ref(), None);
    assert!(state.live_pane_record(&old_pane).is_none());
    assert!(state.invariant_holds());
}

#[test]
fn removed_context_refresh_classifies_removed_and_mints_a_bound_permit() {
    let mut state = ready(1);
    let removed = state.cache().location().clone();
    assert!(state.start_pending_refresh(7));
    let PreparedRefresh::Membership {
        generation,
        prepared,
    } = state.prepare_refresh(
        7,
        WorkbenchSnapshotOutcome::Available {
            snapshot: removal_snapshot(2, 2),
        },
    )
    else {
        panic!("a peer workspace close classifies as a removal candidate")
    };
    assert_eq!(generation, 7);
    let permit = prepared.context_removal().expect("Removed mints a permit");
    assert_eq!(permit.generation(), 7);
    assert_eq!(permit.removed(), &removed);
    assert!(!prepared.preserves_selection());
    assert_eq!(prepared.selected_tab_id(), Some(&tab_id(5000)));
    assert!(state.invariant_holds());
}

#[test]
fn removed_context_with_live_viewers_stages_cleanup_before_landing() {
    let mut state = ready(1);
    let old = state.desired().unwrap().clone();
    assert!(state.start_pending_refresh(3));
    let PreparedRefresh::Membership {
        generation,
        prepared,
    } = state.prepare_refresh(
        3,
        WorkbenchSnapshotOutcome::Available {
            snapshot: removal_snapshot(1, 2),
        },
    )
    else {
        panic!("removal candidate")
    };
    let cleanup = state
        .stage_refresh_membership_cleanup(
            generation,
            prepared,
            OperationDeadlines::from_sample(Instant::now()).unwrap(),
        )
        .unwrap();
    assert!(matches!(state.phase, ClientPhase::ReconcilingMembership(_)));
    let prepared = state
        .prepare_cleaned_membership_candidate(&cleanup, old.anchor())
        .unwrap();
    assert!(prepared.context_removal().is_some());
    let landing = AttachmentKey::new(
        old.generation() + 1,
        prepared.selected_tab_id().unwrap().clone(),
    );
    state
        .prepare_cleaned_membership_install(&cleanup, prepared, Some(landing.clone()))
        .unwrap()
        .commit();
    assert_eq!(state.cache().location(), &{
        let fixture_context_id = context_id(9);
        ClientContextLocation::Workspace {
            workspace_id: orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                fixture_context_id.as_str(),
            )
            .unwrap(),
            terminal_context_id: fixture_context_id,
        }
    });
    assert_eq!(state.desired().map(|pane| pane.anchor()), Some(&landing));
    assert!(state.retained_contexts.is_empty());
    assert!(state.pending_membership.is_none());
    assert!(state.invariant_holds());
}

#[test]
fn removed_context_without_viewers_installs_directly_and_never_reinserts_the_removed_cache() {
    let mut state = state(1);
    state.phase = ClientPhase::SelectedWithoutAttachment(state.active().unwrap().clone());
    let old = state.desired().unwrap().clone();
    assert!(state.start_pending_refresh(4));
    let PreparedRefresh::Membership {
        generation,
        prepared,
    } = state.prepare_refresh(
        4,
        WorkbenchSnapshotOutcome::Available {
            snapshot: removal_snapshot(1, 2),
        },
    )
    else {
        panic!("removal candidate")
    };
    let landing = AttachmentKey::new(
        old.generation() + 1,
        prepared.selected_tab_id().unwrap().clone(),
    );
    state
        .prepare_refresh_membership_install(
            generation,
            prepared,
            Some(landing.clone()),
            Some(OperationDeadlines::from_sample(Instant::now()).unwrap()),
        )
        .unwrap()
        .commit();
    assert_eq!(state.cache().location(), &{
        let fixture_context_id = context_id(9);
        ClientContextLocation::Workspace {
            workspace_id: orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                fixture_context_id.as_str(),
            )
            .unwrap(),
            terminal_context_id: fixture_context_id,
        }
    });
    // The deleted context is never parked back as a stale zombie entry.
    assert!(state.retained_contexts.is_empty());
    assert!(state.invariant_holds());
}

#[test]
fn removal_classification_diverges_on_uncertain_provenance_malformed_navigation_and_wrong_session()
{
    let mut uncertain = ready(1);
    uncertain.provenance[0] = CreateTerminalProvenance::OutcomeUnknown;
    assert!(uncertain.start_pending_refresh(5));
    assert!(matches!(
        uncertain.prepare_refresh(
            5,
            WorkbenchSnapshotOutcome::Available {
                snapshot: removal_snapshot(1, 2)
            }
        ),
        PreparedRefresh::Divergent { generation: 5 }
    ));

    let mut malformed = ready(1);
    assert!(malformed.start_pending_refresh(5));
    let mut broken = removal_snapshot(1, 2);
    broken.navigation.workspaces[0].terminal_context_id = context_id(2);
    assert!(matches!(
        malformed.prepare_refresh(5, WorkbenchSnapshotOutcome::Available { snapshot: broken }),
        PreparedRefresh::Divergent { generation: 5 }
    ));

    let mut wrong_session = ready(1);
    assert!(wrong_session.start_pending_refresh(5));
    let mut wrong = removal_snapshot(1, 2);
    wrong.session_id = session_id(77);
    assert!(matches!(
        wrong_session.prepare_refresh(5, WorkbenchSnapshotOutcome::Available { snapshot: wrong }),
        PreparedRefresh::Divergent { generation: 5 }
    ));

    let mut regressed = ready_with_cache(projected(1, 2));
    assert!(regressed.start_pending_refresh(5));
    assert!(matches!(
        regressed.prepare_refresh(
            5,
            WorkbenchSnapshotOutcome::Available {
                snapshot: removal_snapshot(1, 1)
            }
        ),
        PreparedRefresh::Divergent { generation: 5 }
    ));

    // A relocated-but-alive context is never a removal: the session's
    // context id is absent from the initial_workspace slot yet still carried by a
    // workspace — the removed_context_landing workspace-carrier check must
    // refuse the permit. The snapshot is otherwise structurally valid so
    // this case cannot pass on an unrelated early rejection.
    let mut moved = removal_snapshot(1, 2);
    moved.navigation.workspaces.extend(vec![Workspace {
        layout: None,
        terminal_directory: None,
        automatic_label: false,
        project_id: Some((WorkbenchProjectId::parse(&id(80)).unwrap()).clone()),
        label: "moved workspace".into(),
        primary_directory_id: None,
        workspace_id: WorkbenchWorkspaceId::parse(&id(81)).unwrap(),
        terminal_context_id: context_id(2),
    }]);
    moved.navigation.projects.push(Project {
        project_id: WorkbenchProjectId::parse(&id(80)).unwrap(),
        label: "peer project".into(),
    });
    moved.terminal_contexts.push(TerminalContext {
        groups: Vec::new(),
        tabs: vec![removal_tab(40)],
        terminal_context_id: context_id(2),
    });
    let mut relocated = ready(1);
    assert!(relocated.start_pending_refresh(5));
    assert!(matches!(
        relocated.prepare_refresh(5, WorkbenchSnapshotOutcome::Available { snapshot: moved }),
        PreparedRefresh::Divergent { generation: 5 }
    ));
}

#[test]
fn busy_structural_guards_block_permit_minting() {
    let mut state = ready(1);
    state.open_panel_close_confirmation().unwrap();
    assert!(state.start_pending_refresh(6));
    assert!(matches!(
        state.prepare_refresh(
            6,
            WorkbenchSnapshotOutcome::Available {
                snapshot: removal_snapshot(1, 2)
            }
        ),
        PreparedRefresh::Divergent { generation: 6 }
    ));
}

#[test]
fn candidate_first_create_unavailable_keeps_exact_old_proof_but_is_never_ready() {
    let (mut state, operation) = committed_create_state();
    let cache = state.cache().clone();
    let desired = state.desired().cloned();
    let projection = state.projection_key().cloned();
    let frame = state.focus_accepted_frame().clone();
    let prepared = state.prepare_create_snapshot(
        &operation,
        WorkbenchSnapshotOutcome::Unavailable {
            reason:
                orchbee_workbench_protocol::WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
        },
    );
    assert_eq!(
        state.apply_prepared_create_snapshot(prepared),
        CreateProjectionDecision::ProjectionUnavailable
    );
    assert_eq!(state.cache(), &cache);
    assert_eq!(state.desired(), desired.as_ref());
    assert_eq!(state.projection_key(), projection.as_ref());
    assert_eq!(state.focus_accepted_frame(), frame);
    assert!(state.ready().is_none());
    assert_eq!(
        state.plan_selection(ClientAction::SelectNextTab),
        SelectionPlan::Busy
    );
    assert!(state.phase_allows_refresh());
    assert!(state.invariant_holds());
    let next = create_operation(&state, 3, 21, "3");
    assert!(!state.begin_create(next));
    state.retire(CarrierFailure::Deadline);
    assert!(state.committed_target().is_some());
    assert!(state.invariant_holds());
}

#[test]
fn known_create_candidate_is_validated_before_any_attachment_or_cache_change() {
    let (mut state, operation) = committed_create_state();
    let cache = state.cache().clone();
    let old = state.desired().cloned();
    let attached = state.attached_key().cloned();
    let prepared = state.prepare_create_snapshot(
        &operation,
        WorkbenchSnapshotOutcome::Available {
            snapshot: snapshot(2, 2, Some("2")),
        },
    );
    assert!(matches!(
        prepared,
        create_membership::PreparedCreateSnapshot::Available {
            projection: crate::workbench_projection::ValidatedCreatedProjection {
                created_index: Some(1),
                ..
            },
            ..
        }
    ));
    assert_eq!(state.cache(), &cache);
    assert_eq!(state.desired(), old.as_ref());
    assert_eq!(state.attached_key(), attached.as_ref());
    let prepared = state.prepare_create_snapshot(
        &operation,
        WorkbenchSnapshotOutcome::Available {
            snapshot: snapshot(0, 3, None),
        },
    );
    assert!(matches!(
        prepared,
        create_membership::PreparedCreateSnapshot::Available {
            projection: crate::workbench_projection::ValidatedCreatedProjection {
                created_index: None,
                ..
            },
            ..
        }
    ));
    assert_eq!(state.cache(), &cache);
    assert_eq!(state.attached_key(), attached.as_ref());

    let prepared = state.prepare_create_snapshot(
        &operation,
        WorkbenchSnapshotOutcome::Available {
            snapshot: snapshot(2, 2, Some("2")),
        },
    );
    state.retire(CarrierFailure::Deadline);
    assert_eq!(
        state.apply_prepared_create_snapshot(prepared),
        CreateProjectionDecision::Retire
    );
    assert_eq!(state.cache(), &cache);
}

#[test]
fn empty_create_anchor_retains_known_commit_and_refusal_restores_no_viewer_origin() {
    for committed in [false, true] {
        let mut state = state(1);
        state.phase = ClientPhase::SelectedWithoutAttachment(state.active().unwrap().clone());
        let prepared = state
            .prepare_membership_candidate(projected(0, 2), None, None, None, None)
            .unwrap();
        state
            .prepare_membership_install(prepared, None, None)
            .unwrap()
            .commit();
        let operation = create_operation(&state, 4, 30, "1").with_origin(CreateOriginKind::Empty);
        let key = operation.key().clone();
        assert!(!state.begin_create(operation.clone().with_origin(CreateOriginKind::Ready)));
        assert!(state.begin_create(operation));
        assert!(state.invariant_holds());
        assert_eq!(state.active(), None);
        assert_eq!(state.controller_mode(), None);
        assert_eq!(state.desired(), None);
        assert!(!state.restore_precommit(&key, Some(geometry(80))));
        if committed {
            let candidate = snapshot(1, 3, Some("1"));
            let created = &candidate.terminal_contexts[0].tabs[0];
            let PanelNode::Panel(found_panel) = &created.root else {
                panic!("simple tab");
            };
            let Some(found_terminal) = found_panel.sole_terminal() else {
                panic!("simple tab");
            };
            let panel_id = &found_panel.panel_id;
            let primary_presentation = &found_terminal.primary_presentation;
            assert!(state.retain_create_commit(
                &key,
                WorkbenchTabCreateCommit::Pending {
                    revision: WorkbenchRevision::new(3),
                    terminal_context_id: state.cache().terminal_context_id().unwrap().clone(),
                    tab_id: created.tab_id.clone(),
                    panel_id: panel_id.clone(),
                    presentation_id: primary_presentation.presentation_id.clone(),
                }
            ));
            assert!(state.invariant_holds());
            state.retire(CarrierFailure::OutcomeUnknown);
            assert!(state.invariant_holds());
            assert_eq!(
                state.committed_target().unwrap().operation().origin(),
                CreateOriginKind::Empty
            );
            assert_eq!(state.desired(), None);
        } else {
            assert!(state.restore_precommit(&key, None));
            assert_eq!(state.phase_kind(), ClientPhaseKind::Empty);
            assert!(state.invariant_holds());
        }
    }
}

#[test]
fn active_refresh_removal_prepares_membership_instead_of_authority_divergence() {
    let mut state = ready(1);
    assert!(state.start_pending_refresh(1));
    assert!(matches!(
        state.prepare_refresh(
            1,
            WorkbenchSnapshotOutcome::Available {
                snapshot: snapshot(0, 2, None)
            }
        ),
        PreparedRefresh::Membership { .. }
    ));
}

#[test]
fn staged_cleanup_rejects_wrong_identity_and_dropped_install_preserves_all_old_facts() {
    let mut state = ready(1);
    let old = state.desired().unwrap().clone();
    let baseline = state.cache().clone();
    let frame = state.focus_accepted_frame().clone();
    assert!(state.start_pending_refresh(9));
    let PreparedRefresh::Membership { prepared, .. } = state.prepare_refresh(
        9,
        WorkbenchSnapshotOutcome::Available {
            snapshot: snapshot(0, 2, None),
        },
    ) else {
        panic!("membership candidate");
    };
    let cleanup = state
        .stage_refresh_membership_cleanup(
            9,
            prepared,
            OperationDeadlines::from_sample(Instant::now()).unwrap(),
        )
        .unwrap();
    let wrong = AttachmentKey::new(old.generation() + 1, old.tab_id().clone());
    assert!(
        state
            .prepare_cleaned_membership_candidate(&cleanup, &wrong)
            .is_err()
    );
    let prepared = state
        .prepare_cleaned_membership_candidate(&cleanup, old.anchor())
        .unwrap();
    drop(
        state
            .prepare_cleaned_membership_install(&cleanup, prepared, None)
            .unwrap(),
    );
    assert_eq!(state.cache(), &baseline);
    assert_eq!(state.attached_key(), Some(&old));
    assert_eq!(state.focus_accepted_frame(), frame);
    assert!(state.pending_membership.is_some());
    assert!(state.invariant_holds());
    let prepared = state
        .prepare_cleaned_membership_candidate(&cleanup, old.anchor())
        .unwrap();
    assert_eq!(
        state
            .prepare_cleaned_membership_install(&cleanup, prepared, None)
            .unwrap()
            .commit(),
        MembershipInstallDecision::Empty
    );
    assert!(state.pending_membership.is_none());
    assert!(state.invariant_holds());
}

#[test]
fn live_empty_install_keeps_canonical_identity_and_retires_without_a_fictitious_key() {
    let mut state = state(1);
    let selected = state.active().unwrap().clone();
    state.phase = ClientPhase::SelectedWithoutAttachment(selected);
    state.provenance[0] = CreateTerminalProvenance::OutcomeUnknown;
    let expected = projected(0, 2);
    let prepared: PreparedMembershipCandidate = state
        .prepare_membership_candidate(expected.clone(), None, Some(0), None, None)
        .unwrap();
    let plan: PreparedMembershipInstall<'_> = state
        .prepare_membership_install(prepared, None, None)
        .unwrap();
    assert_eq!(plan.commit(), MembershipInstallDecision::Empty);
    assert_eq!(state.cache(), &expected);
    assert_eq!(state.phase_kind(), ClientPhaseKind::Empty);
    assert_eq!(state.active(), None);
    assert_eq!(state.desired(), None);
    assert!(state.invariant_holds());
    assert!(WorkbenchClientState::starting(expected, 8, geometry(80)).is_none());
    state.retire(CarrierFailure::Closed);
    assert!(state.invariant_holds());
}

#[test]
fn attached_member_cannot_be_removed_by_an_install_plan_without_cleanup() {
    let mut state = ready(1);
    let key = state.desired().unwrap().clone();
    let cache = state.cache().clone();
    let prepared = state
        .prepare_membership_candidate(projected(0, 2), None, Some(0), None, None)
        .unwrap();
    assert!(matches!(
        state.prepare_membership_install(prepared, None, None),
        Err(CarrierFailure::Protocol)
    ));
    assert_eq!(state.cache(), &cache);
    assert_eq!(state.desired(), Some(&key));
    assert!(state.ready().is_some());
    assert!(state.invariant_holds());
}

#[test]
fn inactive_removal_reindexes_the_exact_ready_member_without_changing_its_proof() {
    let mut state = ready(2);
    let desired = state.desired().unwrap().clone();
    let frame = state.focus_accepted_frame().clone();
    let geometry = state.focus_last_accepted_geometry().clone();
    let prepared = state
        .prepare_membership_candidate(projected(1, 2), Some(desired.tab_id()), Some(0), None, None)
        .unwrap();
    assert_eq!(
        state
            .prepare_membership_install(prepared, Some(desired.anchor().clone()), None)
            .unwrap()
            .commit(),
        MembershipInstallDecision::Preserved
    );
    assert_eq!(state.desired(), Some(&desired));
    assert_eq!(state.focus_accepted_frame(), frame);
    assert_eq!(state.focus_last_accepted_geometry(), geometry);
    assert!(state.ready().is_some());
    assert!(state.invariant_holds());
}

#[test]
fn dropping_a_prepared_state_install_leaves_its_entire_visible_baseline_unchanged() {
    let mut state = ready(2);
    let desired = state.desired().cloned();
    let cache = state.cache().clone();
    let prepared = state
        .prepare_membership_candidate(
            projected(1, 2),
            desired.as_ref().map(|pane| pane.anchor().tab_id()),
            Some(0),
            None,
            None,
        )
        .unwrap();
    drop(
        state
            .prepare_membership_install(
                prepared,
                desired.as_ref().map(|pane| pane.anchor().clone()),
                None,
            )
            .unwrap(),
    );
    assert_eq!(state.cache(), &cache);
    assert_eq!(state.desired(), desired.as_ref());
    assert!(state.ready().is_some());
    assert!(state.invariant_holds());
}

/// The Server's answer to a Create of Tab "2" beside the fixture's first Tab, whose root is `root`.
fn created_tab_two(root: PanelNode) -> (Snapshot, WorkbenchTabCreateCommit) {
    let mut candidate = snapshot(2, 2, Some("2"));
    candidate.terminal_contexts[0].tabs[0].root = root;
    let created = &candidate.terminal_contexts[0].tabs[1];
    let PanelNode::Panel(found_panel) = &created.root else {
        unreachable!()
    };
    let Some(found_terminal) = found_panel.sole_terminal() else {
        unreachable!()
    };
    let panel_id = &found_panel.panel_id;
    let primary_presentation = &found_terminal.primary_presentation;
    let commit = WorkbenchTabCreateCommit::Pending {
        revision: WorkbenchRevision::new(2),
        terminal_context_id: context_id(2),
        tab_id: created.tab_id.clone(),
        panel_id: panel_id.clone(),
        presentation_id: primary_presentation.presentation_id.clone(),
    };
    (candidate, commit)
}

/// A Create whose focus parks before submission keeps its operation: a definite refusal restores
/// the parked selection without geometry, and a commit installs its Tab.
#[test]
fn a_create_whose_focus_parks_before_submission_keeps_its_operation() {
    for committed in [false, true] {
        let mut state = ready(1);
        let focus = state.focus_pane_ref().unwrap();
        let root = state.cache().canonical_snapshot().terminal_contexts[0].tabs[0]
            .root
            .clone();
        let operation = create_operation(&state, 4, 30, "2");
        let key = operation.key().clone();
        assert!(state.begin_create(operation));
        assert!(state.settle_pane_fault(&focus, PaneFault::ViewerLost));
        assert_eq!(state.phase_kind(), ClientPhaseKind::Creating);
        assert!(state.invariant_holds());
        if committed {
            let (candidate, commit) = created_tab_two(root);
            assert!(state.retain_create_commit(&key, commit));
            let PreparedCreateSnapshot::Available {
                baseline,
                committed,
                projection,
            } = state.prepare_create_snapshot(
                &key,
                WorkbenchSnapshotOutcome::Available {
                    snapshot: candidate,
                },
            )
            else {
                panic!("the created Tab projects")
            };
            let candidate = state
                .prepare_create_membership_candidate(&baseline, &committed, projection)
                .unwrap();
            // The parked focus holds no viewer, so the Tab installs without a cleanup.
            assert!(!state.has_attachments());
            let desired = create_projection::create_candidate_key(&committed, &candidate);
            let decision = state
                .prepare_create_membership_install(
                    &key,
                    candidate,
                    desired,
                    committed.operation().deadlines(),
                )
                .unwrap()
                .commit();
            assert_eq!(
                decision,
                MembershipInstallDecision::SelectedWithoutAttachment
            );
            assert_eq!(state.cache().tabs().len(), 2);
        } else {
            assert!(!state.restore_precommit(&key, Some(geometry(80))));
            assert!(state.restore_precommit(&key, None));
            assert!(state.focused_viewer_lost());
            assert_eq!(state.focus_pane_ref(), Some(focus));
        }
        assert!(state.invariant_holds(), "committed: {committed}");
    }
}

/// A committed Create whose projection waits for a later lease parks the focus it still shows and
/// installs its Tab in that lease.
#[test]
fn a_committed_create_awaiting_its_projection_parks_and_installs_later() {
    let mut state = ready(1);
    let focus = state.focus_pane_ref().unwrap();
    let root = state.cache().canonical_snapshot().terminal_contexts[0].tabs[0]
        .root
        .clone();
    let operation = create_operation(&state, 2, 30, "2");
    let key = operation.key().clone();
    assert!(state.begin_create(operation));
    let (candidate, commit) = created_tab_two(root);
    assert!(state.retain_create_commit(&key, commit));
    assert_eq!(
        state.settle_create_snapshot(&key, WorkbenchSnapshotOutcome::Denied {}),
        CreateProjectionDecision::ProjectionUnavailable
    );
    assert!(state.settle_pane_fault(&focus, PaneFault::ViewerLost));
    assert_eq!(state.phase_kind(), ClientPhaseKind::ProjectionUnavailable);
    assert!(state.invariant_holds());
    assert!(state.start_pending_refresh(1));
    let PreparedRefresh::CreateMembership {
        generation,
        operation,
        prepared,
    } = state.prepare_refresh(
        1,
        WorkbenchSnapshotOutcome::Available {
            snapshot: candidate,
        },
    )
    else {
        panic!("Create recovery must use the common membership candidate")
    };
    assert!(!state.has_attachments());
    let committed = state.committed_target().unwrap().clone();
    let desired = create_projection::create_candidate_key(&committed, &prepared);
    let decision = state
        .prepare_create_refresh_install(
            generation,
            &operation,
            prepared,
            desired,
            OperationDeadlines::from_sample(Instant::now()).unwrap(),
        )
        .unwrap()
        .commit();
    assert_eq!(
        decision,
        MembershipInstallDecision::SelectedWithoutAttachment
    );
    assert_eq!(state.cache().tabs().len(), 2);
    assert!(state.invariant_holds());
}

/// A Create from a parked focus whose sibling still has a viewer cleans that sibling up under the
/// old anchor and installs its Tab.
#[test]
fn a_create_from_a_parked_focus_cleans_up_its_live_sibling() {
    let mut state = ready_with_cache(project_preferred_workspace(&split_panel_baseline()).unwrap());
    attach_nonfirst_leaf(&mut state);
    let focus = state.focus_pane_ref().unwrap();
    assert!(state.settle_pane_fault(&focus, PaneFault::ViewerLost));
    let operation = create_operation(&state, 4, 30, "2").with_origin(CreateOriginKind::Unattached);
    let key = operation.key().clone();
    assert!(state.begin_create(operation));
    let (candidate, commit) = created_tab_two(
        split_panel_baseline().terminal_contexts[0].tabs[0]
            .root
            .clone(),
    );
    assert!(state.retain_create_commit(&key, commit));
    let PreparedCreateSnapshot::Available {
        baseline,
        committed,
        projection,
    } = state.prepare_create_snapshot(
        &key,
        WorkbenchSnapshotOutcome::Available {
            snapshot: candidate,
        },
    )
    else {
        panic!("the created Tab projects")
    };
    let candidate = state
        .prepare_create_membership_candidate(&baseline, &committed, projection)
        .unwrap();
    assert!(state.has_attachments());
    let desired = create_projection::create_candidate_key(&committed, &candidate);
    let cleanup = state
        .stage_create_membership_cleanup(&key, candidate, committed.operation().deadlines())
        .unwrap();
    assert!(state.invariant_holds(), "the staged sibling cleanup");
    let prepared = state
        .prepare_cleaned_membership_candidate(&cleanup, cleanup.old())
        .unwrap();
    let decision = state
        .prepare_cleaned_membership_install(&cleanup, prepared, desired)
        .unwrap()
        .commit();
    assert_eq!(
        decision,
        MembershipInstallDecision::SelectedWithoutAttachment
    );
    assert_eq!(state.cache().tabs().len(), 2);
    assert!(state.invariant_holds());
}
