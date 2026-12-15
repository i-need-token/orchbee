//! A Session whose Workspaces a sidebar worktree action addresses.

use super::{AddressedWorktreeSource, SidebarWorktreeTarget};
use crate::workbench_state::test_support::snapshot;
use orchbee_workbench_protocol::{
    Directory, PanelNode, Project, Snapshot, TerminalContext, WorkbenchDirectoryId,
    WorkbenchDirectoryPath, WorkbenchProjectId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
    Workspace,
};

/// The protocol id string of `n`.
pub fn id(n: u128) -> String {
    format!("{n:032x}")
}
/// The Project id `id(n)`.
pub fn project(n: u128) -> WorkbenchProjectId {
    WorkbenchProjectId::parse(&id(n)).unwrap()
}
/// The Workspace id `id(n)`.
pub fn workspace(n: u128) -> WorkbenchWorkspaceId {
    WorkbenchWorkspaceId::parse(&id(n)).unwrap()
}
/// The directory path `value`.
pub fn path(value: &str) -> WorkbenchDirectoryPath {
    WorkbenchDirectoryPath::parse(value).unwrap()
}
/// A Session whose two Workspaces in one Project, with the same label, each stand in their own
/// repository directory; the first holds two Tabs.
pub fn fixture() -> Snapshot {
    let mut value = snapshot(4, 1, None);
    let mut tabs = std::mem::take(&mut value.terminal_contexts[0].tabs);
    value.terminal_contexts[0].tabs.push(tabs.remove(0));
    for n in [70, 71] {
        value.navigation.projects.push(Project {
            project_id: project(n),
            label: "same label".into(),
        });
    }
    for n in 0..2 {
        let directory = WorkbenchDirectoryId::parse(&id(90 + n)).unwrap();
        let context = WorkbenchTerminalContextId::parse(&id(82 + n)).unwrap();
        let mut members = vec![tabs.remove(0)];
        if n == 0 {
            members.push(tabs.remove(0));
        }
        let PanelNode::Panel(found_panel) = &members[0].root else {
            unreachable!()
        };
        let Some(found_terminal) = found_panel.sole_terminal() else {
            unreachable!()
        };
        let primary_presentation = &found_terminal.primary_presentation;
        value.navigation.directories.push(Directory {
            directory_id: directory.clone(),
            worker_id: primary_presentation
                .binding
                .as_ref()
                .unwrap()
                .worker_id
                .clone(),
            path: path(if n == 0 {
                "C:/first-repository"
            } else {
                "C:/second-repository"
            }),
            machine: None,
        });
        value.navigation.workspaces.push(Workspace {
            layout: None,
            terminal_directory: None,
            automatic_label: false,
            workspace_id: workspace(80 + n),
            terminal_context_id: context.clone(),
            project_id: Some(project(70)),
            primary_directory_id: Some(directory),
            label: "duplicate Workspace label".into(),
        });
        value.terminal_contexts.push(TerminalContext {
            terminal_context_id: context,
            tabs: members,
            groups: Vec::new(),
        });
    }
    value.navigation.workspace_order = value
        .navigation
        .workspaces
        .iter()
        .map(|workspace| workspace.workspace_id.clone())
        .collect();
    value
}
/// The source the sidebar addresses as `target` in `snapshot`.
pub fn captured(snapshot: &Snapshot, target: &SidebarWorktreeTarget) -> AddressedWorktreeSource {
    AddressedWorktreeSource::capture(snapshot, target).unwrap()
}
