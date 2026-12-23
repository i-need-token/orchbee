//! The removal of a sidebar Workspace's linked checkout.

use super::super::{Launcher, Origin, Plan, WorktreeMode, WorktreeSource, addressed};
use super::{confirm, discovery, path};
use crate::workbench_projection::project_preferred_workspace;
use crate::workbench_state::test_support::ready_with_cache;
use orchbee_workbench_protocol::{
    WorkbenchLabel, WorkbenchWorkspaceId, WorkbenchWorktreeOutcome, WorktreeGitEffect,
    WorktreeGitError, WorktreeGitStage, WorktreeOperationFailure, WorktreeOperationStatus,
    WorktreeProgress, WorktreeWorkspaceAssociation, WorktreeWorkspaceDisposition,
};

/// A launcher removing the linked checkout of the sidebar's second Workspace, with the origin and
/// discovery it was opened from.
pub(crate) fn fixture() -> (Launcher, Origin, addressed::SidebarDiscovery) {
    let mut snapshot = addressed::test_support::fixture();
    snapshot.navigation.directories[0].path = path("C:/trees/猫");
    snapshot.navigation.workspaces[1].label = "Task 猫".into();
    let state = ready_with_cache(project_preferred_workspace(&snapshot).unwrap());
    let origin = state.worktree_origin().unwrap();
    let workspace = &snapshot.navigation.workspaces[1];
    let addressed = addressed::AddressedWorktreeSource::capture(
        &snapshot,
        &addressed::SidebarWorktreeTarget::Workspace(workspace.workspace_id.clone()),
    )
    .unwrap();
    let mut discovery = discovery();
    discovery.worker = addressed.primary.as_ref().unwrap().worker_id().clone();
    discovery.source.workspace_id = Some(workspace.workspace_id.clone());
    discovery.entries[1]
        .workspaces
        .push(WorktreeWorkspaceAssociation {
            workspace_id: workspace.workspace_id.clone(),
            project_id: workspace.project_id.clone(),
            label: WorkbenchLabel::parse(&workspace.label).unwrap(),
        });
    let sidebar = addressed::SidebarDiscovery {
        addressed,
        observed: Some(path("C:/repo")),
        source: WorktreeSource::WorkspaceDirectory {
            workspace_id: workspace.workspace_id.clone(),
            path: path("C:/repo"),
        },
        discovery,
    };
    assert!(sidebar.valid(&snapshot));
    let mut launcher = Launcher::default();
    assert!(launcher.open_sidebar(origin.clone(), sidebar.clone(), WorktreeMode::Remove, None));
    (launcher, origin, sidebar)
}
/// The confirmed plan that removes the linked checkout of the sidebar's second Workspace.
pub fn plan() -> Plan {
    let (mut launcher, origin, _) = fixture();
    confirm(&mut launcher, &origin).unwrap()
}
/// Removal attempt `attempt`, refused because the checkout has uncommitted changes.
pub fn failure(attempt: u32, resumable: bool) -> WorkbenchWorktreeOutcome {
    WorkbenchWorktreeOutcome::Available {
        project_id: None,
        attempt,
        status: Box::new(WorktreeOperationStatus::Failed {
            reason: WorktreeOperationFailure::Git {
                stage: WorktreeGitStage::DirtyCheck,
                error: WorktreeGitError::Dirty,
                status: None,
                diagnostics: Vec::new(),
            },
            progress: WorktreeProgress {
                path: Some(path("C:/trees/猫")),
                checkout: None,
                workspace: WorktreeWorkspaceDisposition::Open {
                    workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 80)).unwrap(),
                },
                git_effect: WorktreeGitEffect::None,
                files: None,
                restoration: None,
            },
            resumable,
        }),
    }
}
