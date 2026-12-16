//! Strict retained navigation without physical Worker authority or historical shapes. A Directory
//! of this computer restores onto its local Worker; one a remote node serves keeps its machine and
//! the Worker id the Session chose for that node.
use std::collections::BTreeMap;

use orchbee_workbench_protocol::{
    BrowserProfile, Directory, Navigation, Project, WorkbenchDirectoryId, WorkbenchDirectoryPath,
    WorkbenchMachineId, WorkbenchProjectId, WorkbenchWorkspaceId, WorkerId, Workspace,
};
use serde::{Deserialize, Serialize};

use super::super::{identity, project_identity_above};
use super::WorkbenchCheckpointError;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StoredNavigation {
    projects: Vec<Project>,
    project_order: Vec<WorkbenchProjectId>,
    directories: Vec<StoredDirectory>,
    workspaces: Vec<Workspace>,
    workspace_order: Vec<WorkbenchWorkspaceId>,
    /// The Session's named browser profiles, those being deleted included. Written only while one
    /// exists, which only version 4 spells.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    browser_profiles: Vec<BrowserProfile>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredDirectory {
    directory_id: WorkbenchDirectoryId,
    path: WorkbenchDirectoryPath,
    /// The remote node that serves the Directory; omitted for this computer.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    node: Option<StoredNode>,
}

/// A remote node, as a Directory it serves names it.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredNode {
    machine: WorkbenchMachineId,
    worker_id: WorkerId,
}

impl StoredDirectory {
    fn restore(&self, worker: &WorkerId) -> Directory {
        Directory {
            directory_id: self.directory_id.clone(),
            path: self.path.clone(),
            worker_id: self
                .node
                .as_ref()
                .map_or(worker, |node| &node.worker_id)
                .clone(),
            machine: self.node.as_ref().map(|node| node.machine.clone()),
        }
    }
}

impl StoredNavigation {
    pub(super) fn capture(
        mut navigation: Navigation,
        worker: &WorkerId,
    ) -> Result<Self, WorkbenchCheckpointError> {
        if navigation.workspace_order.is_empty() {
            navigation.workspace_order = navigation
                .workspaces
                .iter()
                .map(|workspace| workspace.workspace_id.clone())
                .collect();
        }
        let directories = navigation
            .directories
            .into_iter()
            .map(|directory| {
                let node = match directory.machine {
                    Some(machine) => Some(StoredNode {
                        machine,
                        worker_id: directory.worker_id,
                    }),
                    None if directory.worker_id != *worker => {
                        return Err(WorkbenchCheckpointError::ForeignWorker);
                    }
                    None => None,
                };
                Ok(StoredDirectory {
                    directory_id: directory.directory_id,
                    path: directory.path,
                    node,
                })
            })
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Self {
            projects: navigation.projects,
            project_order: navigation.project_order,
            directories,
            workspaces: navigation.workspaces,
            workspace_order: navigation.workspace_order,
            browser_profiles: navigation.browser_profiles,
        })
    }

    /// The checkpoint step to random Project identities: each Project takes a fresh one, rising in
    /// the registry's identity order so that order and an implicit display order stay as they were,
    /// and the Project order and every member Workspace follow it.
    pub(super) fn give_projects_random_identities(
        &mut self,
        seed: &[u8],
    ) -> Result<(), WorkbenchCheckpointError> {
        let mut given = BTreeMap::new();
        let mut last = 0;
        for (index, project) in (1..).zip(&mut self.projects) {
            last = project_identity_above(last, seed, index)
                .map_err(|_failure| WorkbenchCheckpointError::InvalidIdentity)?;
            let fresh = WorkbenchProjectId::parse(&identity(last))
                .map_err(|_error| WorkbenchCheckpointError::InvalidIdentity)?;
            given.insert(project.project_id.clone(), fresh.clone());
            project.project_id = fresh;
        }
        let follow = |project_id: &mut WorkbenchProjectId| {
            given
                .get(project_id)
                .cloned()
                .map(|fresh| *project_id = fresh)
                .ok_or(WorkbenchCheckpointError::InvalidDocument)
        };
        self.project_order.iter_mut().try_for_each(follow)?;
        self.workspaces
            .iter_mut()
            .filter_map(|workspace| workspace.project_id.as_mut())
            .try_for_each(follow)
    }

    /// Whether it keeps a browser profile, which only version 4 spells.
    pub(super) fn has_browser_profiles(&self) -> bool {
        !self.browser_profiles.is_empty()
    }

    /// Whether a Workspace has a layout, which version 3 and later spell.
    pub(super) fn has_layouts(&self) -> bool {
        self.workspaces
            .iter()
            .any(|workspace| workspace.layout.is_some())
    }

    pub(super) fn restore(
        &self,
        worker: &WorkerId,
    ) -> Result<Navigation, WorkbenchCheckpointError> {
        if self.workspace_order.len() != self.workspaces.len() {
            return Err(WorkbenchCheckpointError::InvalidDocument);
        }
        Ok(Navigation {
            project_order: self.project_order.clone(),
            projects: self.projects.clone(),
            directories: self
                .directories
                .iter()
                .map(|directory| directory.restore(worker))
                .collect(),
            workspaces: self.workspaces.clone(),
            workspace_order: self.workspace_order.clone(),
            browser_profiles: self.browser_profiles.clone(),
        })
    }
}
