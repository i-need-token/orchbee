//! A Workspace launch's preparation, receipt and placement, and the client half of the scenario in
//! which the shell's control tick lands it: a host's tests run that over their own composition.

use super::super::control_steps::ClientControl;
use super::super::{
    ClientAction, ModalPresentation, MutationResult, QueuedCommand, RefreshDecision, SetupStatus,
    UiReply, WorkbenchClientUi, WorkerEvent,
};
use super::{ComposedClient, ready};
use crate::time::TestClock;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{CommandLease, CommandMailbox, EventDeadline, UiWaitKey};
use crate::workbench_state::workspace_setup::{SetupEdit, SetupResult, SetupStage};
use orchbee_client_exchange::workbench::workspace_setup::WorkbenchSetupCommit;
use orchbee_workbench_protocol::{
    Project, Snapshot, TerminalContext, WorkbenchAction, WorkbenchDirectoryPath,
    WorkbenchProjectId, WorkbenchRevision, WorkbenchSnapshotOutcome, WorkbenchTerminalContextId,
    WorkbenchWorkspaceId, Workspace,
};

pub(in crate::workbench_client::ui) fn finish_preparation(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
    clock: &dyn crate::workbench_client::mailbox::MailboxClock,
    snapshot: &Snapshot,
    cancelled: bool,
) {
    finish_preparation_with_directory(
        ui,
        mailbox,
        clock,
        snapshot,
        cancelled,
        Some(WorkbenchDirectoryPath::parse("C:/项目 space").unwrap()),
    );
}

pub(in crate::workbench_client::ui) fn finish_preparation_with_directory(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
    clock: &dyn crate::workbench_client::mailbox::MailboxClock,
    snapshot: &Snapshot,
    cancelled: bool,
    cwd: Option<WorkbenchDirectoryPath>,
) {
    let token = ui.view().setup_draft().unwrap().token();
    assert_eq!(
        ui.view().setup_draft().unwrap().stage(),
        SetupStage::PreparingWorkspace
    );
    let lease = mailbox.try_recv().unwrap().unwrap();
    let QueuedCommand::Refresh(marker) = lease.record() else {
        panic!("read-only preparation");
    };
    let preparation = marker.quick_preparation().unwrap().clone();
    assert_eq!(
        mailbox
            .mark_refresh_in_flight(preparation.generation)
            .unwrap(),
        MutationResult::Applied
    );
    if cancelled {
        ui.cancel_setup_draft(token);
    }
    let wait = mailbox
        .publish_event_before(
            WorkerEvent::QuickWorkspacePrepared {
                preparation: Box::new(preparation.clone()),
                cwd,
                home: None,
                outcome: Box::new(WorkbenchSnapshotOutcome::Available {
                    snapshot: snapshot.clone(),
                }),
            },
            EventDeadline::PlacementOnly(preparation.deadlines.forward_cutoff()),
            clock,
        )
        .block_on()
        .unwrap();
    ui.tick();
    assert!(matches!(
        mailbox.take_deposited_reply(&wait).unwrap(),
        Some(UiReply::Refresh(_))
    ));
    mailbox.finish_lease(lease).unwrap();
    assert!(ui.state.as_ref().unwrap().invariant_holds());
}

pub(in crate::workbench_client::ui) fn launched(
    snapshot: &Snapshot,
    lease: &CommandLease,
) -> (Snapshot, WorkbenchSetupCommit) {
    use orchbee_workbench_protocol::{
        Directory, PanelNode, WorkbenchDirectoryId, WorkbenchTerminalOutcome,
    };
    let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
        panic!("launch")
    };
    let WorkbenchAction::WorkspaceLaunch {
        label,
        automatic_label,
        options,
        geometry,
        placement,
        ..
    } = &marker.0.command.action
    else {
        panic!("launch")
    };
    let project_id = match placement {
        orchbee_workbench_protocol::WorkspacePlacement::Ungrouped {} => None,
        orchbee_workbench_protocol::WorkspacePlacement::Project { project_id } => {
            Some(project_id.clone())
        }
        _ => panic!("fixture supports default or targeted launch"),
    };
    let mut snapshot = snapshot.clone();
    snapshot.revision = WorkbenchRevision::new(snapshot.revision.value() + 1);
    let mut fresh = super::snapshot(2, 1);
    let mut tab = fresh.terminal_contexts[0].tabs.pop().unwrap();
    tab.label = "1".to_owned();
    tab.automatic_label = true;
    let PanelNode::Panel(found_panel) = &mut tab.root else {
        panic!("first shell")
    };
    let Some(found_terminal) = found_panel.content.terminal_mut() else {
        panic!("first shell")
    };
    let panel_id = &mut found_panel.panel_id;
    let primary_presentation = &mut found_terminal.primary_presentation;
    primary_presentation.label = "1".to_owned();
    let commit = orchbee_client_exchange::workbench::workspace_launch::WorkspaceLaunchCommit {
        revision: snapshot.revision,
        project_id,
        workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 271)).unwrap(),
        terminal_context_id: WorkbenchTerminalContextId::parse(&format!("{:032x}", 272)).unwrap(),
        directory_id: WorkbenchDirectoryId::parse(&format!("{:032x}", 273)).unwrap(),
        tab_id: tab.tab_id.clone(),
        panel_id: panel_id.clone(),
        presentation_id: primary_presentation.presentation_id.clone(),
        terminal_outcome: Some(WorkbenchTerminalOutcome::Started {
            geometry: *geometry,
        }),
    };
    snapshot.navigation.directories.push(Directory {
        directory_id: commit.directory_id.clone(),
        path: options.cwd.clone().unwrap(),
        worker_id: primary_presentation
            .binding
            .as_ref()
            .unwrap()
            .worker_id
            .clone(),
        machine: None,
    });
    snapshot.navigation.workspaces.push(Workspace {
        layout: None,
        terminal_directory: None,
        automatic_label: *automatic_label,
        workspace_id: commit.workspace_id.clone(),
        project_id: commit.project_id.clone(),
        terminal_context_id: commit.terminal_context_id.clone(),
        label: label.as_str().to_owned(),
        primary_directory_id: Some(commit.directory_id.clone()),
    });
    if snapshot.navigation.workspace_order.is_empty() {
        snapshot.navigation.workspace_order = snapshot
            .navigation
            .workspaces
            .iter()
            .map(|workspace| workspace.workspace_id.clone())
            .collect();
    } else {
        snapshot
            .navigation
            .workspace_order
            .push(commit.workspace_id.clone());
    }
    snapshot.terminal_contexts.push(TerminalContext {
        terminal_context_id: commit.terminal_context_id.clone(),
        tabs: vec![tab],
        groups: vec![],
    });
    (
        snapshot,
        WorkbenchSetupCommit::WorkspaceLaunched(Box::new(commit)),
    )
}
pub(in crate::workbench_client::ui) fn place(
    mailbox: &CommandMailbox,
    clock: &TestClock,
    lease: &CommandLease,
    commit: WorkbenchSetupCommit,
    snapshot: Snapshot,
) -> UiWaitKey {
    let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
        panic!("setup");
    };
    let known = marker.0.known_commit(commit).unwrap();
    assert!(mailbox.retain_setup_known(&known));
    mailbox
        .publish_setup_result_before(
            marker.0.clone(),
            SetupResult::Committed {
                known: Box::new(known),
                outcome: Box::new(WorkbenchSnapshotOutcome::Available { snapshot }),
            },
            clock,
        )
        .block_on()
        .unwrap()
}

/// Names the Project whose form is open, and installs the Server's answer that made it without a
/// Workspace.
pub(in crate::workbench_client::ui) fn finish_project(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
    clock: &TestClock,
    snapshot: &mut Snapshot,
) -> WorkbenchProjectId {
    let token = ui.view().setup_draft().unwrap().token();
    ui.after_setup_draw(Some(ModalPresentation::Presented(token)));
    ui.edit_setup_draft(token, SetupEdit::Paste("blog"));
    ui.submit_setup_draft(token);
    let lease = mailbox.try_recv().unwrap().unwrap();
    let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
        panic!("one Project")
    };
    assert!(
        matches!(&marker.0.command.action, WorkbenchAction::ProjectCreate { label, project_id: None }
        if label.as_str() == "blog")
    );
    assert_eq!(
        mailbox.mark_setup_in_flight(&marker.0).unwrap(),
        MutationResult::Applied
    );
    let project_id = WorkbenchProjectId::parse(&format!("{:032x}", 900)).unwrap();
    snapshot.revision = WorkbenchRevision::new(snapshot.revision.value() + 1);
    snapshot.navigation.projects.push(Project {
        project_id: project_id.clone(),
        label: "blog".into(),
    });
    let receipt = WorkbenchSetupCommit::ProjectCreated {
        revision: snapshot.revision,
        project_id: project_id.clone(),
        unchanged: false,
    };
    let wait = place(mailbox, clock, &lease, receipt, snapshot.clone());
    ui.tick();
    mailbox.take_deposited_reply(&wait).unwrap().unwrap();
    mailbox.finish_lease(lease).unwrap();
    project_id
}

/// Every launch entry lands through the shell's control tick and enters its Workspace, unless
/// newer focus intent came before the receipt; then the launch settles without moving focus.
pub fn shell_control_tick_lands_all_launch_entries_unless_newer_focus_revokes_them<
    C: ComposedClient,
>(
    compose: impl Fn(WorkbenchClientUi, Option<ClientControl>) -> C,
) {
    use crate::client_view::ClientView;
    use crate::localization::Locale;
    use crate::workbench_state::workspace_setup::quick::QuickWorkspaceRequest;
    use ratatui::layout::Rect;

    for width in [80, 160] {
        for entry in ["create", "quick", "project"] {
            for newer_focus in [false, true] {
                let (ui, mailbox, clock, snapshot) = ready(true);
                let source = ui.state.as_ref().unwrap().cache().location().clone();
                let old = ui.state.as_ref().unwrap().desired().unwrap().clone();
                let mut workbench_client = compose(ui, None);
                let mut view = ClientView::new(width);
                let action = match entry {
                    "create" => ClientAction::RequestWorkspaceCreate.into(),
                    "quick" => ClientAction::RequestQuickWorkspace.into(),
                    _ => crate::workbench_client::InputAction::project_quick_workspace(Box::new(
                        QuickWorkspaceRequest::capture(
                            workbench_client.ui_mut().state.as_ref().unwrap(),
                            Some(&snapshot.navigation.projects[0]),
                            None,
                            clock.now() + crate::workbench_state::OPERATION_TOTAL,
                        )
                        .unwrap(),
                    )),
                };
                let transition = view.decide_action(action.intent());
                let disposition = workbench_client.ui_mut().apply_client_action(action);
                view.commit(transition, disposition);
                finish_preparation(
                    workbench_client.ui_mut(),
                    &mailbox,
                    &clock,
                    &snapshot,
                    false,
                );
                let lease = mailbox.try_recv().unwrap().unwrap();
                let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
                    panic!("one launch")
                };
                assert_eq!(
                    mailbox.mark_setup_in_flight(&marker.0).unwrap(),
                    MutationResult::Applied
                );
                let (committed, receipt) = launched(&snapshot, &lease);
                let WorkbenchSetupCommit::WorkspaceLaunched(expected) = &receipt else {
                    unreachable!()
                };
                let expected = expected.clone();
                if newer_focus {
                    let transition = view.decide_action(ClientAction::SelectNextContext);
                    let disposition = workbench_client
                        .ui_mut()
                        .apply_client_action(ClientAction::SelectNextContext);
                    view.commit(transition, disposition);
                }
                // The real shell tick used to clear default launches because only
                // targeted Project actions armed the ClientView intent marker.
                workbench_client.client_control_tick(
                    &mut view,
                    Rect::new(0, 0, width, 24),
                    Locale::EnUs,
                );
                assert_eq!(view.project_quick_entry_pending(), !newer_focus, "{entry}");
                let wait = place(&mailbox, &clock, &lease, receipt, committed.clone());
                workbench_client.ui_mut().tick();
                let Some(UiReply::Refresh(settlement)) =
                    mailbox.take_deposited_reply(&wait).unwrap()
                else {
                    panic!("launch refresh")
                };
                if newer_focus {
                    assert_eq!(settlement.decision(), &RefreshDecision::Continue);
                    let state = workbench_client.ui_mut().state.as_ref().unwrap();
                    assert_eq!(state.cache().location(), &source);
                    assert_eq!(state.desired(), Some(&old));
                    assert_eq!(state.cache().canonical_snapshot(), &committed);
                    assert_eq!(state.setup_status(), Some(SetupStatus::WorkspaceCreated));
                } else {
                    let RefreshDecision::Cleanup(cleanup) = settlement.decision() else {
                        panic!("{entry} must enter its receipt")
                    };
                    assert_eq!(cleanup.old(), old.anchor());
                    let wait = mailbox
                        .publish_event_before(
                            WorkerEvent::MembershipDetached {
                                cleanup: cleanup.clone(),
                                detached: old.anchor().clone(),
                            },
                            EventDeadline::TotalCleanup(cleanup.deadlines().total()),
                            &clock,
                        )
                        .block_on()
                        .unwrap();
                    workbench_client.ui_mut().tick();
                    let Some(UiReply::Membership(settlement)) =
                        mailbox.take_deposited_reply(&wait).unwrap()
                    else {
                        panic!("membership")
                    };
                    assert!(matches!(
                        settlement.decision(),
                        RefreshDecision::AttachRecovered(_)
                    ));
                    let state = workbench_client.ui_mut().state.as_ref().unwrap();
                    assert!(
                        matches!(state.cache().location(), crate::workbench_projection::ClientContextLocation::Workspace { workspace_id, terminal_context_id }
                        if workspace_id == &expected.workspace_id && terminal_context_id == &expected.terminal_context_id)
                    );
                    assert_eq!(state.desired().unwrap().anchor().tab_id(), &expected.tab_id);
                    assert_eq!(state.desired().unwrap().panel(), &expected.panel_id);
                }
                mailbox.finish_lease(lease).unwrap();
            }
        }
    }
}

/// The keyboard follows what a person starts: a new Project gives it to the row that makes its
/// first Workspace, in a sidebar shown for that, and work that leads to a Workspace gives it to the
/// terminal there.
pub fn the_keyboard_goes_to_a_new_projects_only_row_and_to_the_terminal_of_an_entered_workspace<
    C: ComposedClient,
>(
    compose: impl Fn(WorkbenchClientUi, Option<ClientControl>) -> C,
) {
    use crate::client_view::{ClientView, SidebarSurface};
    use crate::localization::Locale;
    use crate::machine_picker::{Choice, SidebarTarget};
    use ratatui::layout::Rect;

    for width in [50, 80, 160] {
        let (ui, mailbox, clock, mut snapshot) = ready(false);
        let mut client = compose(ui, None);
        let mut view = ClientView::new(width);
        view.machines.available = true;
        let turn = |client: &mut C, view: &mut ClientView| {
            client.client_control_tick(view, Rect::new(0, 0, width, 24), Locale::EnUs);
            let visible = view.sidebar_surface() != SidebarSurface::Hidden;
            view.machines.observe_agent_sidebar(visible);
            let navigation = client.ui().view().sidebar_navigation();
            view.machines
                .observe_native_navigation(Choice::Local, navigation);
        };
        let transition = view.decide_action(ClientAction::RequestProjectCreate);
        let disposition = client
            .ui_mut()
            .apply_client_action(ClientAction::RequestProjectCreate);
        view.commit(transition, disposition);
        let project = finish_project(client.ui_mut(), &mailbox, &clock, &mut snapshot);
        // The sidebar lists the Project only from the end of the first turn on.
        turn(&mut client, &mut view);
        assert!(!view.machines.sidebar_navigation_active());
        turn(&mut client, &mut view);
        assert!(
            matches!(view.machines.sidebar_focused_target(), Some(SidebarTarget::FirstWorkspace { project_id, .. })
            if *project_id == project)
        );
        assert_ne!(view.sidebar_surface(), SidebarSurface::Hidden);

        let beside = matches!(view.sidebar_surface(), SidebarSurface::Docked(_));
        let workspace = &snapshot.navigation.workspaces[0].workspace_id;
        assert!(client.ui_mut().enter_workspace(workspace));
        turn(&mut client, &mut view);
        assert!(!view.machines.sidebar_navigation_active());
        assert_eq!(
            view.sidebar_surface() != SidebarSurface::Hidden,
            beside,
            "a sidebar that covers the terminal closes"
        );
    }
}
