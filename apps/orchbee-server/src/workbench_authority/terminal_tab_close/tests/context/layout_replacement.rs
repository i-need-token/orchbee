//! A layout replacement is a Workspace Close that keeps its Workspace: no other Close of that
//! Workspace joins it while it runs, it installs the template's Areas when it publishes, and once
//! closed it no longer names the Workspace, so a later Close of it runs as for any Workspace.
use super::*;
use orchbee_workbench_protocol::{
    AreaNode, PanelOrientation, WorkbenchAreaTemplate, WorkbenchFloatingAreaTemplate,
    WorkbenchLabel, WorkbenchLayoutNode, WorkbenchLayoutPresentation, WorkbenchLayoutTemplate,
    WorkbenchPlacement, WorkbenchTemplateTab, WorkbenchWorkspaceLayoutTemplate,
};

fn tab(label: &str, root: WorkbenchLayoutNode) -> WorkbenchTemplateTab {
    WorkbenchTemplateTab {
        label: WorkbenchLabel::parse(label).unwrap(),
        automatic_label: false,
        layout: WorkbenchLayoutTemplate::new(root).unwrap(),
    }
}

fn terminal(label: &str) -> WorkbenchLayoutNode {
    WorkbenchLayoutNode::Panel {
        primary: WorkbenchLayoutPresentation {
            label: WorkbenchLabel::parse(label).unwrap(),
            custom_label: None,
        },
        children: Vec::new(),
    }
}

/// Two Areas of Tabs beside the File Bar, and a floating one holding a page.
fn template() -> WorkbenchWorkspaceLayoutTemplate {
    WorkbenchWorkspaceLayoutTemplate::new(
        WorkbenchAreaTemplate::Split {
            orientation: PanelOrientation::Horizontal,
            ratio: Default::default(),
            children: Box::new([
                WorkbenchAreaTemplate::Split {
                    orientation: PanelOrientation::Vertical,
                    ratio: Default::default(),
                    children: Box::new([
                        WorkbenchAreaTemplate::Tabs {
                            tabs: vec![
                                tab("build", terminal("build")),
                                tab("test", terminal("test")),
                            ],
                        },
                        WorkbenchAreaTemplate::Tabs {
                            tabs: vec![tab("logs", terminal("logs"))],
                        },
                    ]),
                },
                WorkbenchAreaTemplate::FileBar {},
            ]),
        },
        vec![WorkbenchFloatingAreaTemplate::Tabs {
            tabs: vec![tab(
                "docs",
                WorkbenchLayoutNode::Web {
                    url: None,
                    file_url: None,
                    machine: WorkbenchPlacement::Local,
                },
            )],
        }],
    )
    .unwrap()
}

fn replacement(authority: &WorkbenchAuthority, id: u128) -> WorkbenchCommand {
    let mut close = workspace_close_command(authority, id, 1, 0);
    let WorkbenchAction::WorkspaceClose { workspace_id, .. } = close.action else {
        unreachable!()
    };
    close.action = WorkbenchAction::WorkspaceReplaceLayout {
        workspace_id,
        layout: template(),
        leave_confirmed: false,
    };
    close
}

#[test]
fn a_replacement_installs_its_areas_and_then_frees_its_workspace() {
    let (mut authority, grant) = workspace_fixture(1);
    let now = Instant::now();
    let replace = replacement(&authority, 10000);
    let WorkbenchAction::WorkspaceReplaceLayout { workspace_id, .. } = &replace.action else {
        unreachable!()
    };
    let workspace_id = workspace_id.clone();
    let old_context = authority
        .snapshot()
        .navigation
        .workspace(&workspace_id)
        .unwrap()
        .terminal_context_id
        .clone();
    let accepted = accept_workspace(&mut authority, &grant, replace.clone(), now);
    assert!(matches!(
        accepted.outcome,
        WorkbenchCommandOutcome::WorkspaceCloseAccepted { ref terminal_context_id, .. }
            if *terminal_context_id == old_context
    ));

    // While it runs, no other Close of the Workspace joins it.
    let close = workspace_close_command(&authority, 10001, 1, 0);
    let WorkbenchWorkspaceCloseBegin::Admitted(admission) =
        authority.begin_workspace_close(Some(&grant), close)
    else {
        panic!("Workspace Close admission")
    };
    assert!(matches!(
        admission.resolve_after_confirmation(now, true),
        WorkbenchTabCloseResolution::Ready(WorkbenchCommandResult {
            outcome: WorkbenchCommandOutcome::Unavailable {
                reason: WorkbenchCommandUnavailableReason::TerminalBusy
            },
            ..
        })
    ));

    let closed = drive_close_to_publication(&mut authority, &replace.request_id, now);
    assert!(matches!(closed, WorkbenchTabCloseStatus::Closed { .. }));
    let snapshot = authority.snapshot();
    let workspace = snapshot.navigation.workspace(&workspace_id).unwrap();
    let layout = workspace.layout.as_ref().unwrap();
    let docked = layout.docked_terminal_contexts();
    let floating: Vec<_> = layout.floating_terminal_contexts().collect();
    assert_eq!((docked.len(), floating.len()), (2, 1));
    assert_eq!(&workspace.terminal_context_id, docked[0]);
    assert!(matches!(
        &layout.root,
        AreaNode::Split { children, .. } if matches!(children[1].node, AreaNode::FileBar { .. })
    ));
    let labels = |context: &WorkbenchTerminalContextId| -> Vec<String> {
        snapshot
            .terminal_contexts
            .iter()
            .find(|candidate| &candidate.terminal_context_id == context)
            .unwrap()
            .tabs
            .iter()
            .map(|tab| tab.label.clone())
            .collect()
    };
    assert_eq!(labels(docked[0]), ["build", "test"]);
    assert_eq!(labels(docked[1]), ["logs"]);
    assert_eq!(labels(floating[0]), ["docs"]);
    assert!(
        snapshot
            .terminal_contexts
            .iter()
            .all(|context| context.terminal_context_id != old_context)
    );
    assert!(authority.web_pages().count() == 1);

    // Closed, it names the Workspace no longer: a later Close of it runs as for any Workspace.
    assert!(matches!(
        workspace_status(&authority, &grant, &workspace_id),
        WorkbenchWorkspaceCloseReadOutcome::NotClosing {}
    ));
    let close = workspace_close_command(&authority, 10002, 1, 0);
    primary_workspace(&mut authority, &grant, close);
    assert!(!authority.retired);
}
