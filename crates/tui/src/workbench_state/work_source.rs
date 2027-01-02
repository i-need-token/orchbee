//! The Workspace that new work starts from: its repositories are the ones in reach, its folder and
//! machine the ones another Workspace takes, and its Project the one a new Workspace joins.
use super::WorkbenchClientState;
use crate::workbench_projection::ClientContextLocation;
use orchbee_workbench_protocol::{WorkbenchProjectId, WorkbenchWorkspaceId};

impl WorkbenchClientState {
    /// The Workspace the person is in.
    pub(crate) fn active_workspace(&self) -> Option<&WorkbenchWorkspaceId> {
        match self.cache().location() {
            ClientContextLocation::Workspace { workspace_id, .. } => Some(workspace_id),
            _ => None,
        }
    }

    /// The Workspace that stands for `project`: the one the person is in where it is a member, else
    /// the first one listed; none for a Project without one.
    pub(crate) fn project_source(
        &self,
        project: &WorkbenchProjectId,
    ) -> Option<WorkbenchWorkspaceId> {
        if self.cache().project_id() == Some(project) {
            return self.active_workspace().cloned();
        }
        self.cache()
            .canonical_snapshot()
            .navigation
            .ordered_workspaces()
            .ok()?
            .into_iter()
            .find(|(_, workspace)| workspace.project_id.as_ref() == Some(project))
            .map(|(_, workspace)| workspace.workspace_id.clone())
    }
}
