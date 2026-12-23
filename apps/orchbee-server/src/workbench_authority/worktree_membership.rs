//! Canonical Workspace checkout observations, fenced by Directory and Worker identity.
use super::{WorkbenchAuthority, WorktreeOperationPlan, WorktreeSourceTarget};
use orchbee_workbench_protocol::{
    Navigation, WorkbenchDirectoryPath, WorkbenchWorkspaceId, WorkerId, Workspace,
    WorktreeCheckoutFacts, same_directory_spelling,
};
use std::path::Path;

/// The most folders asked for the repository of a worktree that cannot answer itself.
const MAXIMUM_NEIGHBOURS: usize = 8;

#[derive(Clone)]
pub(super) struct Association {
    pub(super) workspace_id: WorkbenchWorkspaceId,
    pub(super) directory: WorktreeSourceTarget,
    pub(super) checkout: WorktreeCheckoutFacts,
}

/// Whether the sidebar shows `workspace` at `path`: its first terminal's directory, recorded only
/// while it differs from the primary Directory, leads. A Workspace created there that moved away
/// is elsewhere. On Windows an 8.3 short spelling of the same existing folder stands there too.
fn stands_at(
    navigation: &Navigation,
    workspace: &Workspace,
    path: &WorkbenchDirectoryPath,
    worker: &WorkerId,
) -> bool {
    let primary = navigation.workspace_directory(&workspace.workspace_id);
    primary.is_none_or(|directory| directory.worker_id == *worker)
        && workspace
            .terminal_directory
            .as_ref()
            .or(primary.map(|directory| &directory.path))
            .is_some_and(|shown| {
                same_directory_spelling(shown.as_str(), path.as_str())
                    || orchbee_local_runtime::same_existing_folder(shown.as_str(), path.as_str())
            })
}

impl WorkbenchAuthority {
    /// The Workspaces standing at a checkout, which Open reuses and a listing names.
    pub fn checkout_workspaces(
        &self,
        path: &WorkbenchDirectoryPath,
        worker: &WorkerId,
    ) -> Vec<WorkbenchWorkspaceId> {
        let navigation = &self.snapshot().navigation;
        navigation
            .workspaces
            .iter()
            .filter(|workspace| stands_at(navigation, workspace, path, worker))
            .map(|workspace| workspace.workspace_id.clone())
            .collect()
    }

    /// Every Workspace that deleting a checkout would pull a directory from: those standing there,
    /// and those whose own Directory it stays after their first terminal moved away.
    pub fn checkout_holders(
        &self,
        path: &WorkbenchDirectoryPath,
        worker: &WorkerId,
    ) -> Vec<WorkbenchWorkspaceId> {
        let navigation = &self.snapshot().navigation;
        navigation
            .workspaces
            .iter()
            .filter(|workspace| {
                stands_at(navigation, workspace, path, worker)
                    || navigation
                        .workspace_directory(&workspace.workspace_id)
                        .is_some_and(|directory| {
                            directory.worker_id == *worker
                                && same_directory_spelling(directory.path.as_str(), path.as_str())
                        })
            })
            .map(|workspace| workspace.workspace_id.clone())
            .collect()
    }

    /// Returns retained Git facts only while the exact observed Directory still belongs to the Workspace.
    pub fn worktree_checkout(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> Option<WorktreeCheckoutFacts> {
        self.worktrees
            .associations
            .iter()
            .find(|entry| {
                entry.workspace_id == *workspace_id && self.worktree_association_current(entry)
            })
            .map(|entry| entry.checkout.clone())
    }

    /// Folders from which Git may still answer for the worktree in the folder of `workspace_id`
    /// when that folder lost its `.git` or is gone, the likeliest first: the repository a retained
    /// observation names, the places around the folder where its repository usually is, and the
    /// other Workspaces of its Project. None proves anything; the repository that lists the
    /// worktree does.
    pub fn worktree_neighbours(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> Vec<WorkbenchDirectoryPath> {
        let Some(own) = self.workspace_directory_target(workspace_id) else {
            return Vec::new();
        };
        let recorded = self
            .worktree_checkout(workspace_id)
            .map(|checkout| checkout.repository_root);
        let navigation = &self.snapshot().navigation;
        let project = navigation
            .workspace(workspace_id)
            .and_then(|workspace| workspace.project_id.as_ref());
        let members = navigation
            .workspaces
            .iter()
            .filter(|workspace| project.is_some() && workspace.project_id.as_ref() == project)
            .filter_map(|workspace| self.workspace_directory_target(&workspace.workspace_id))
            .filter(|directory| directory.worker_id == own.worker_id)
            .map(|directory| directory.path);
        let mut neighbours: Vec<WorkbenchDirectoryPath> = Vec::new();
        for path in recorded
            .into_iter()
            .chain(usual_repositories(&own.path))
            .chain(members)
        {
            let same = |known: &WorkbenchDirectoryPath| {
                same_directory_spelling(known.as_str(), path.as_str())
            };
            if neighbours.len() < MAXIMUM_NEIGHBOURS
                && !same(&own.path)
                && !neighbours.iter().any(same)
            {
                neighbours.push(path);
            }
        }
        neighbours
    }

    pub(super) fn worktree_association_current(&self, association: &Association) -> bool {
        self.workspace_directory_target(&association.workspace_id)
            .as_ref()
            == Some(&association.directory)
    }

    pub(super) fn workspace_directory_target(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> Option<WorktreeSourceTarget> {
        let directory = self
            .snapshot()
            .navigation
            .workspace_directory(workspace_id)?;
        Some(WorktreeSourceTarget {
            directory_id: Some(directory.directory_id.clone()),
            path: directory.path.clone(),
            worker_id: directory.worker_id.clone(),
        })
    }

    /// Retains the actual source checkout, including a Workspace rooted in a checkout subdirectory.
    /// A directory the first terminal merely stands in says nothing about the Workspace's own.
    pub fn associate_worktree_source(
        &mut self,
        plan: &WorktreeOperationPlan,
        checkout: WorktreeCheckoutFacts,
    ) -> bool {
        if !self.worktree_source_matches(plan) {
            return false;
        }
        let (Some(workspace_id), Some(_)) = (&plan.source_workspace_id, &plan.source.directory_id)
        else {
            return true;
        };
        self.retain_worktree_association(Association {
            workspace_id: workspace_id.clone(),
            directory: plan.source.clone(),
            checkout,
        });
        true
    }

    /// Proves the Workspace stands at the target checkout, and retains the checkout's facts when it
    /// is the Workspace's own Directory. A first terminal that merely stands there can leave at any
    /// time and says nothing about the Workspace's own checkout.
    pub fn associate_worktree(
        &mut self,
        plan: &WorktreeOperationPlan,
        workspace_id: &WorkbenchWorkspaceId,
        checkout: WorktreeCheckoutFacts,
    ) -> bool {
        let navigation = &self.snapshot().navigation;
        if !navigation.workspace(workspace_id).is_some_and(|workspace| {
            stands_at(
                navigation,
                workspace,
                &checkout.path,
                &plan.source.worker_id,
            )
        }) {
            return false;
        }
        let Some(directory) = self
            .workspace_directory_target(workspace_id)
            .filter(|directory| {
                same_directory_spelling(directory.path.as_str(), checkout.path.as_str())
            })
        else {
            return true;
        };
        self.retain_worktree_association(Association {
            workspace_id: workspace_id.clone(),
            directory,
            checkout,
        });
        true
    }

    fn retain_worktree_association(&mut self, association: Association) {
        let mut current = std::mem::take(&mut self.worktrees.associations);
        current.retain(|entry| {
            entry.workspace_id != association.workspace_id
                && self.worktree_association_current(entry)
        });
        current.push(association);
        self.worktrees.associations = current;
    }
}

/// Where the repository of the worktree at `path` usually is: beside a folder named after it, as
/// `worktrees.path` places a worktree unless the person says otherwise, or around the worktree.
fn usual_repositories(path: &WorkbenchDirectoryPath) -> Vec<WorkbenchDirectoryPath> {
    let Some(folder) = Path::new(path.as_str()).parent() else {
        return Vec::new();
    };
    let beside = folder
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(|name| name.strip_suffix("-worktrees"))
        .map(|repository| folder.with_file_name(repository));
    beside
        .into_iter()
        .chain([folder.to_owned()])
        .filter_map(|path| WorkbenchDirectoryPath::parse(path.to_str()?).ok())
        .collect()
}
