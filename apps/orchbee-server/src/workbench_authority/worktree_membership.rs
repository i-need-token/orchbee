//! Canonical Workspace checkout observations, fenced by Directory and Worker identity, and the
//! folder that a Workspace has for the worktrees of several repositories.
use super::{PlanFailure, WorkbenchAuthority, WorktreeOperationPlan, WorktreeSourceTarget};
use orchbee_workbench_protocol::{
    Navigation, WorkbenchDirectoryPath, WorkbenchWorkspaceId, WorkerId, Workspace,
    WorktreeCheckoutFacts, directory_spelling_within, same_directory_spelling,
};
use std::path::Path;

/// The most folders asked for the repository of a worktree that cannot answer itself.
const MAXIMUM_NEIGHBOURS: usize = 8;

#[derive(Clone)]
pub(super) struct Association {
    pub(super) workspace_id: WorkbenchWorkspaceId,
    pub(super) directory: WorktreeSourceTarget,
    /// The checkout the Directory is in, or those it holds.
    pub(super) checkouts: Vec<WorktreeCheckoutFacts>,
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

    /// The Workspace that the worktrees `checkouts` in `folder` belong to: the one that has the
    /// folder, else the only one that stands in one of them. `source` comes before any other.
    pub fn gathering_workspace(
        &self,
        folder: &WorkbenchDirectoryPath,
        checkouts: &[WorktreeCheckoutFacts],
        source: Option<&WorkbenchWorkspaceId>,
        worker: &WorkerId,
    ) -> Option<WorkbenchWorkspaceId> {
        let holders = self.checkout_holders(folder, worker);
        let named = |among: &[WorkbenchWorkspaceId]| {
            source.filter(|source| among.contains(source)).cloned()
        };
        if let Some(holder) = named(&holders).or_else(|| holders.first().cloned()) {
            return Some(holder);
        }
        let mut inside: Vec<_> = checkouts
            .iter()
            .flat_map(|checkout| self.checkout_holders(&checkout.path, worker))
            .collect();
        inside.dedup();
        named(&inside).or_else(|| match inside.as_slice() {
            [only] => Some(only.clone()),
            _ => None,
        })
    }

    /// Returns retained Git facts only while the exact observed Directory still belongs to the Workspace.
    /// None where the Workspace's folder holds several checkouts.
    pub fn worktree_checkout(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> Option<WorktreeCheckoutFacts> {
        match self.worktree_checkouts(workspace_id) {
            [only] => Some(only.clone()),
            _ => None,
        }
    }

    /// As [`Self::worktree_checkout`], with every checkout the Workspace's folder holds.
    pub fn worktree_checkouts(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> &[WorktreeCheckoutFacts] {
        self.worktrees
            .associations
            .iter()
            .find(|entry| {
                entry.workspace_id == *workspace_id && self.worktree_association_current(entry)
            })
            .map_or(&[], |entry| &entry.checkouts)
    }

    /// Folders from which Git may still answer for the worktree at `path` when that folder lost its
    /// `.git` or is gone, the likeliest first: the repository a retained observation names, the
    /// places around the worktree where its repository usually is, and the other Workspaces of its
    /// Project. `workspace_id` is the one that stands in it or holds it, where one does; without it
    /// only the places around are known. None proves anything; the repository that lists the
    /// worktree does.
    pub fn worktree_neighbours(
        &self,
        workspace_id: Option<&WorkbenchWorkspaceId>,
        path: &WorkbenchDirectoryPath,
    ) -> Vec<WorkbenchDirectoryPath> {
        let Some(workspace_id) = workspace_id else {
            return usual_repositories(path);
        };
        let Some(own) = self.workspace_directory_target(workspace_id) else {
            return Vec::new();
        };
        let recorded = self
            .worktree_checkouts(workspace_id)
            .iter()
            .filter(|checkout| {
                directory_spelling_within(path.as_str(), checkout.path.as_str())
                    || directory_spelling_within(checkout.path.as_str(), path.as_str())
            })
            .map(|checkout| checkout.repository_root.clone());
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
        for candidate in recorded.chain(usual_repositories(path)).chain(members) {
            let same = |known: &WorkbenchDirectoryPath| {
                same_directory_spelling(known.as_str(), candidate.as_str())
            };
            if neighbours.len() < MAXIMUM_NEIGHBOURS && !same(path) && !neighbours.iter().any(same)
            {
                neighbours.push(candidate);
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
            checkouts: vec![checkout],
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
            checkouts: vec![checkout],
        });
        true
    }

    /// Gives a Workspace of this computer the folder that holds `checkouts`, the worktrees of
    /// several repositories, as its own, and retains their facts. A terminal that runs in one of
    /// them stays there, and the Workspace is still shown where its first one stands.
    pub fn gather_worktrees(
        &mut self,
        workspace_id: &WorkbenchWorkspaceId,
        folder: &WorkbenchDirectoryPath,
        checkouts: Vec<WorktreeCheckoutFacts>,
    ) -> bool {
        let Some(own) = self.workspace_directory_target(workspace_id) else {
            return false;
        };
        if !same_directory_spelling(own.path.as_str(), folder.as_str())
            && self.move_workspace_directory(workspace_id, folder).is_err()
        {
            return false;
        }
        let Some(directory) = self.workspace_directory_target(workspace_id) else {
            return false;
        };
        self.retain_worktree_association(Association {
            workspace_id: workspace_id.clone(),
            directory,
            checkouts,
        });
        true
    }

    fn move_workspace_directory(
        &mut self,
        workspace_id: &WorkbenchWorkspaceId,
        folder: &WorkbenchDirectoryPath,
    ) -> Result<(), PlanFailure> {
        let mut candidate = self.snapshot().clone();
        let previous = candidate
            .navigation
            .workspace_directory(workspace_id)
            .cloned()
            .ok_or(PlanFailure::Internal)?;
        let (directory_id, last_identity) = self.directory_at(
            &mut candidate.navigation,
            &previous.worker_id,
            folder.with_native_separators(),
            previous.machine,
        )?;
        let workspace = candidate
            .navigation
            .workspaces
            .iter_mut()
            .find(|workspace| workspace.workspace_id == *workspace_id)
            .ok_or(PlanFailure::Internal)?;
        workspace.primary_directory_id = Some(directory_id);
        if candidate.terminal_contexts.iter().any(|context| {
            context.terminal_context_id == workspace.terminal_context_id && !context.tabs.is_empty()
        }) {
            // What was the Workspace's own folder is now only where its first terminal stands.
            workspace.terminal_directory.get_or_insert(previous.path);
        }
        candidate.revision = self.next_revision()?;
        let projection = self.prepare_projection(candidate)?;
        self.projection.commit_prepared(projection);
        if let Some(last_identity) = last_identity {
            self.last_identity = last_identity;
        }
        Ok(())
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
/// `worktrees.path` places a worktree unless the person says otherwise, or around the worktree. One
/// that lies beside those of other repositories has its repository's own name, and that lies beside
/// the others too, or in the folder theirs are in.
fn usual_repositories(path: &WorkbenchDirectoryPath) -> Vec<WorkbenchDirectoryPath> {
    let path = Path::new(path.as_str());
    let beside = |folder: &Path| {
        let name = folder.file_name()?.to_str()?.strip_suffix("-worktrees")?;
        Some(folder.with_file_name(name))
    };
    let folder = path.parent();
    let shared = folder.and_then(Path::parent).zip(path.file_name());
    [
        folder.and_then(beside),
        shared.and_then(|(shared, name)| Some(beside(shared)?.join(name))),
        shared.map(|(shared, name)| shared.with_file_name(name)),
        folder.map(Path::to_owned),
    ]
    .into_iter()
    .flatten()
    .filter_map(|path| WorkbenchDirectoryPath::parse(path.to_str()?).ok())
    .collect()
}
