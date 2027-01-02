//! Where the repositories in reach of a place are looked for, and which Workspaces have the
//! checkouts found there.
use super::WorkbenchAuthority;
use orchbee_workbench_protocol::{
    MAXIMUM_REPOSITORY_NAME_BYTES, RepositoriesFailure as Failure, RepositoriesScope as Scope,
    WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchProjectId, WorkerId, Workspace,
    WorktreeWorkspaceAssociation, repository_name, same_directory_spelling, worktree_folder_name,
};
use std::path::Path;

/// The folders whose repositories are in reach, each once.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct RepositoryFolders {
    /// Where one stands, which names the checkout a new branch starts from, then the Workspace's own
    /// folder where its first terminal has left it.
    pub own: Vec<WorkbenchDirectoryPath>,
    /// Where the other Workspaces of the Project stand.
    pub others: Vec<WorkbenchDirectoryPath>,
    pub project_id: Option<WorkbenchProjectId>,
}

impl WorkbenchAuthority {
    /// The folders that `scope` covers on the machine of `worker`.
    pub fn repository_folders(
        &self,
        scope: &Scope,
        worker: &WorkerId,
    ) -> Result<RepositoryFolders, Failure> {
        let navigation = &self.snapshot().navigation;
        let mut folders = RepositoryFolders::default();
        let stood_in = match scope {
            Scope::Directory { path } => {
                folders.own.push(path.clone());
                return Ok(folders);
            }
            Scope::Workspace { workspace_id } => {
                let workspace = navigation
                    .workspace(workspace_id)
                    .ok_or(Failure::NotFound)?;
                folders.project_id.clone_from(&workspace.project_id);
                add(
                    &mut folders.own,
                    self.workspace_folders_on(workspace, worker),
                );
                if folders.own.is_empty() {
                    return Err(Failure::Unavailable);
                }
                Some(workspace_id)
            }
            Scope::Project { project_id } => {
                navigation.project(project_id).ok_or(Failure::NotFound)?;
                folders.project_id = Some(project_id.clone());
                None
            }
        };
        let ordered = navigation
            .ordered_workspaces()
            .map_err(|_| Failure::Unavailable)?;
        for (project, workspace) in ordered {
            if project
                .is_some_and(|project| Some(&project.project_id) == folders.project_id.as_ref())
                && stood_in != Some(&workspace.workspace_id)
            {
                add(
                    &mut folders.others,
                    self.workspace_folders_on(workspace, worker),
                );
            }
        }
        Ok(folders)
    }

    /// Where a Workspace on the machine of `worker` stands, which its first terminal's directory
    /// says before its own.
    fn workspace_folders_on(
        &self,
        workspace: &Workspace,
        worker: &WorkerId,
    ) -> Vec<WorkbenchDirectoryPath> {
        let own = self
            .snapshot()
            .navigation
            .workspace_directory(&workspace.workspace_id);
        if own.is_some_and(|own| own.worker_id != *worker) {
            return Vec::new();
        }
        workspace
            .terminal_directory
            .iter()
            .chain(own.map(|own| &own.path))
            .cloned()
            .collect()
    }

    /// What `{repo}` of `worktrees.path` stands for where the worktrees of several repositories
    /// share a folder: the name of `project` as a folder's, else that of the folder which holds the
    /// first repository, whose main checkout is `first_root`.
    pub fn worktree_group_name(
        &self,
        project: Option<&WorkbenchProjectId>,
        first_root: &WorkbenchDirectoryPath,
    ) -> String {
        let fits = |name: &str| !name.is_empty() && name.len() <= MAXIMUM_REPOSITORY_NAME_BYTES;
        project
            .and_then(|project| self.snapshot().navigation.project(project))
            .map(|project| worktree_folder_name(&project.label))
            .filter(|name| fits(name))
            .or_else(|| {
                let holder = Path::new(first_root.as_str()).parent()?.file_name()?;
                holder.to_str().filter(|name| fits(name)).map(str::to_owned)
            })
            .unwrap_or_else(|| repository_name(first_root).to_owned())
    }

    /// The Workspaces that stand in the checkout at `path`, and those that have `holder`, the folder
    /// in which it lies beside the worktrees of other repositories.
    pub fn checkout_associations(
        &self,
        path: &WorkbenchDirectoryPath,
        holder: Option<&WorkbenchDirectoryPath>,
        worker: &WorkerId,
    ) -> Vec<WorktreeWorkspaceAssociation> {
        let mut there = self.checkout_workspaces(path, worker);
        if let Some(holder) = holder {
            there.extend(self.checkout_holders(holder, worker));
        }
        self.snapshot()
            .navigation
            .workspaces
            .iter()
            .filter(|workspace| there.contains(&workspace.workspace_id))
            .map(association)
            .collect()
    }
}

/// Adds the folders that are not in `known` yet.
fn add(known: &mut Vec<WorkbenchDirectoryPath>, folders: Vec<WorkbenchDirectoryPath>) {
    for folder in folders {
        if !known
            .iter()
            .any(|known| same_directory_spelling(known.as_str(), folder.as_str()))
        {
            known.push(folder);
        }
    }
}

pub(super) fn association(workspace: &Workspace) -> WorktreeWorkspaceAssociation {
    WorktreeWorkspaceAssociation {
        project_id: workspace.project_id.clone(),
        workspace_id: workspace.workspace_id.clone(),
        label: WorkbenchLabel::parse(&workspace.label).expect("validated Workspace label"),
    }
}
