//! Shared Workspace checkpoint fixtures for unit tests and the Workbench Client's tests.

use crate::machine_agents::{self, test_support::id};
use orchbee_workbench_protocol::{
    Directory, Project, Snapshot, TerminalContext, WorkbenchDirectoryId, WorkbenchDirectoryPath,
    WorkbenchProjectId, WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkerId, Workspace,
};

/// The Agent checkpoint fixture's Session with two Workspaces in one directory, one of them in the
/// `Repo` Project, and an empty Project.
pub fn fixture() -> Snapshot {
    let mut snapshot = machine_agents::test_support::fixture();
    let directory_id = WorkbenchDirectoryId::parse(&id(80)).unwrap();
    let workspaces: Vec<_> = [81, 91]
        .into_iter()
        .map(|n| Workspace {
            layout: None,
            terminal_directory: None,
            automatic_label: false,
            project_id: (n == 81).then(|| WorkbenchProjectId::parse(&id(70)).unwrap()),
            label: "same 工作区".into(),
            primary_directory_id: Some(directory_id.clone()),
            workspace_id: WorkbenchWorkspaceId::parse(&id(n)).unwrap(),
            terminal_context_id: WorkbenchTerminalContextId::parse(&id(n + 1)).unwrap(),
        })
        .collect();
    snapshot
        .terminal_contexts
        .extend(workspaces.iter().map(|w| TerminalContext {
            terminal_context_id: w.terminal_context_id.clone(),
            tabs: Vec::new(),
            groups: Vec::new(),
        }));
    snapshot.navigation.projects.push(Project {
        project_id: WorkbenchProjectId::parse(&id(70)).unwrap(),
        label: "Repo".into(),
    });
    snapshot.navigation.directories = vec![Directory {
        directory_id,
        worker_id: WorkerId::parse(&id(99)).unwrap(),
        path: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
        machine: None,
    }];
    snapshot.navigation.workspaces.extend(workspaces);
    snapshot.navigation.workspace_order = snapshot
        .navigation
        .workspaces
        .iter()
        .map(|workspace| workspace.workspace_id.clone())
        .collect();
    snapshot.navigation.projects.push(Project {
        project_id: WorkbenchProjectId::parse(&id(71)).unwrap(),
        label: "Empty Repo".into(),
    });
    snapshot
}
