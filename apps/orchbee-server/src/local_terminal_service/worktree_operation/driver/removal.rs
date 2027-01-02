//! Removes the worktrees of a Workspace: looks at each before the Workspace closes, and deletes them
//! one after another once its terminals have ended. A worktree that fails ends the operation, and
//! the Workspace comes back for what is left. Worktrees that no Workspace has go the same way
//! without a Close.

use super::{Driver, absolute, reference};
use orchbee_capability_node_protocol::{
    GitObjectId, WorktreeBranchDeletion as NodeBranchDeletion,
    WorktreeBranchDeletionOutcome as Branch, WorktreeMutation,
    WorktreeMutationCompletion as Completion,
};
use orchbee_workbench_protocol::{
    WorkbenchDirectoryPath, WorktreeBranchDeletion, WorktreeBranchOutcome, WorktreeCheckoutFacts,
    WorktreeGitEffect, WorktreeGitError as GitError, WorktreeGitStage, WorktreeMemberRemoval,
    WorktreeOperationFailure as Failure, WorktreeOperationPhase as Phase,
    WorktreeOperationStatus as Status, WorktreeSetRemoval, WorktreeWorkspaceDisposition,
    repository_name, same_directory_spelling, worktree_folder_name,
};
use std::path::Path;

/// What Git deleted.
struct Deleted {
    path: WorkbenchDirectoryPath,
    branch: Option<WorktreeBranchOutcome>,
    /// The folder that held it has something else in it.
    holder_kept: bool,
}

impl Driver<'_> {
    /// Looks at every worktree of the removal, and refuses one with changes before any terminal
    /// closes.
    pub(super) fn inspect_removals(&mut self) -> Result<(), Failure> {
        let members = self.removal_members()?;
        if members.is_empty() {
            let path = self
                .plan
                .progress
                .path
                .clone()
                .ok_or(Failure::Internal {})?;
            let known = self.plan.progress.checkout.clone();
            return match self.look_at(&path, known)? {
                Some(checkout) => self.inspected_for_removal(checkout),
                None => Ok(()),
            };
        }
        let folder = self.plan.source.path.clone();
        for member in members {
            if self.removed(&member) {
                continue;
            }
            let name = name_in(&folder, &member.path).ok_or(Failure::SourceChanged {})?;
            self.at(Some(&name));
            let known = self.found(&member);
            let Some(checkout) = self.look_at(&member.path, known.clone())? else {
                continue;
            };
            if known.is_some_and(|known| known.common_directory != checkout.common_directory) {
                return Err(Failure::SourceChanged {});
            }
            self.refuse_changes(&checkout)?;
            let found = &mut self.plan.together.found;
            found.retain(|known| known.path != member.path);
            found.push(WorktreeCheckoutFacts {
                path: member.path,
                ..checkout
            });
        }
        self.plan.progress.repository = None;
        Ok(())
    }

    /// What is at `path`, or none where something else had Git forget it since this operation saw
    /// it: unless a Workspace is still open there, the Worker's Remove settles or refuses what is
    /// left of its folder.
    fn look_at(
        &mut self,
        path: &WorkbenchDirectoryPath,
        known: Option<WorktreeCheckoutFacts>,
    ) -> Result<Option<WorktreeCheckoutFacts>, Failure> {
        let seen = known.is_some();
        match self.inspect_removal(path, known) {
            Ok(checkout) => Ok(Some(checkout)),
            Err(Failure::Git {
                error: GitError::CheckoutNotFound,
                ..
            }) if seen
                && !matches!(
                    self.plan.progress.workspace,
                    WorktreeWorkspaceDisposition::Open { .. }
                ) =>
            {
                Ok(None)
            }
            Err(reason) => Err(reason),
        }
    }

    /// Retains a registered checkout's facts and applies the dirty guard before any close.
    fn inspected_for_removal(&mut self, checkout: WorktreeCheckoutFacts) -> Result<(), Failure> {
        if let Some(previous) = &self.plan.progress.checkout
            && previous.common_directory != checkout.common_directory
        {
            return Err(Failure::SourceChanged {});
        }
        if matches!(
            self.plan.progress.workspace,
            WorktreeWorkspaceDisposition::Open { .. }
        ) {
            // The repository is still known then when a removal has taken the checkout's `.git`.
            self.associate_source(checkout.clone())?;
        }
        self.observed(checkout.clone());
        self.refuse_changes(&checkout)
    }

    fn refuse_changes(&self, checkout: &WorktreeCheckoutFacts) -> Result<(), Failure> {
        if self.forced()? || !checkout.dirty {
            return Ok(());
        }
        Err(Failure::Git {
            stage: WorktreeGitStage::DirtyCheck,
            error: GitError::Dirty,
            status: None,
            diagnostics: vec![],
        })
    }

    /// Deletes what is left of the worktrees, and reports the removal once the Workspace is closed.
    pub(super) fn remove(&mut self) -> Result<Status, Failure> {
        if !self.plan.removal_complete {
            let branch = if self.removal_members()?.is_empty() {
                self.remove_one()?
            } else {
                self.remove_each()?;
                None
            };
            if !self
                .service
                .coordinator
                .lock()
                .map_err(|_| Failure::Internal {})?
                .worktree_authority()
                .ok_or(Failure::Internal {})?
                .complete_worktree_removal(self.plan, branch)
            {
                return Err(Failure::Internal {});
            }
            self.service.close_maintenance.notify();
        }
        let removal = self.plan.intent.removal().ok_or(Failure::Internal {})?;
        let workspace_id = removal.workspace_id.cloned();
        if workspace_id.is_some() {
            self.wait_close(false)?;
        }
        let path = self
            .plan
            .progress
            .path
            .clone()
            .ok_or(Failure::Internal {})?;
        let branch = self.plan.removed_branch.clone();
        let members = self.plan.together.removed.clone();
        let folder_kept = self.plan.together.folder_kept;
        Ok(match workspace_id {
            Some(workspace_id) => Status::Removed {
                path,
                workspace_id,
                branch,
                members,
                folder_kept,
            },
            None => Status::Deleted {
                path,
                branch,
                members,
                folder_kept,
            },
        })
    }

    fn remove_one(&mut self) -> Result<Option<WorktreeBranchOutcome>, Failure> {
        let checkout = self
            .plan
            .progress
            .checkout
            .clone()
            .ok_or(Failure::Internal {})?;
        self.require_exclusive(&self.removal_paths())?;
        let delete_branch = self
            .plan
            .intent
            .removal()
            .ok_or(Failure::Internal {})?
            .delete_branch
            .cloned();
        let holder = made_for_it(&checkout);
        let deleted = self.delete(&checkout, delete_branch.as_ref(), holder)?;
        if deleted.path != checkout.path {
            self.plan.progress.git_effect = WorktreeGitEffect::MayHaveChanged;
            return Err(Failure::PhysicalUnknown {});
        }
        self.plan.progress.git_effect = WorktreeGitEffect::Changed;
        Ok(deleted.branch)
    }

    fn remove_each(&mut self) -> Result<(), Failure> {
        let members = self.removal_members()?;
        let left: Vec<_> = members
            .into_iter()
            .filter(|member| !self.removed(member))
            .collect();
        self.require_exclusive(&self.removal_paths())?;
        let folder = self.plan.source.path.clone();
        for (index, member) in left.iter().enumerate() {
            let checkout = self.found(member).ok_or(Failure::Internal {})?;
            self.at(name_in(&folder, &member.path).as_deref());
            self.advance(Phase::Removing)?;
            let last = index + 1 == left.len();
            let deleted = self.delete(&checkout, member.delete_branch.as_ref(), last)?;
            self.plan.progress.git_effect = WorktreeGitEffect::Changed;
            self.plan.together.removed.push(WorktreeMemberRemoval {
                path: member.path.clone(),
                branch: deleted.branch,
            });
            self.plan.together.folder_kept = deleted.holder_kept;
        }
        self.plan.progress.repository = None;
        Ok(())
    }

    /// Deletes one worktree, its branch where that is asked for, and `with_holder` the folder that
    /// held it once nothing is left in it. The terminals come back where the worktree stays.
    fn delete(
        &mut self,
        checkout: &WorktreeCheckoutFacts,
        delete_branch: Option<&WorktreeBranchDeletion>,
        with_holder: bool,
    ) -> Result<Deleted, Failure> {
        let force = self.forced()?;
        let delete_branch = delete_branch
            .map(|deletion| {
                Ok::<_, Failure>(NodeBranchDeletion {
                    branch: reference(deletion.branch.as_str())?,
                    tip: GitObjectId::new(deletion.tip.as_str())
                        .map_err(|_| Failure::Internal {})?,
                })
            })
            .transpose()?;
        let asked = delete_branch.is_some();
        let mutation = |with_holder: bool| {
            Ok::<_, Failure>(WorktreeMutation::Remove {
                path: absolute(&checkout.path)?,
                expected_common_directory: absolute(&checkout.common_directory)?,
                force,
                delete_branch: delete_branch.clone(),
                with_holder,
            })
        };
        let mut removed = self.job_from(&checkout.repository_root, mutation(with_holder)?);
        if with_holder && matches!(removed, Err(Failure::Unsupported {})) {
            // A Worker that predates the folder's deletion did nothing for the request.
            removed = self.job_from(&checkout.repository_root, mutation(false)?);
        }
        match removed {
            Ok(Completion::Removed {
                path,
                branch,
                holder_kept,
            }) => Ok(Deleted {
                path: WorkbenchDirectoryPath::parse(path.as_str())
                    .map_err(|_| Failure::Internal {})?,
                // The checkout is gone either way; a Worker that left out the requested branch's
                // outcome proved nothing about it.
                branch: asked.then_some(match branch {
                    Some(Branch::Deleted) => WorktreeBranchOutcome::Deleted {},
                    Some(Branch::Moved) => WorktreeBranchOutcome::Moved {},
                    Some(Branch::Failed { diagnostics }) => {
                        WorktreeBranchOutcome::Failed { diagnostics }
                    }
                    Some(Branch::Unknown) | None => WorktreeBranchOutcome::Unknown {},
                }),
                holder_kept,
            }),
            Ok(
                Completion::Checkout(..) | Completion::CreateInspected(..) | Completion::Failed(..),
            ) => Err(Failure::Internal {}),
            Err(reason) => {
                if matches!(reason, Failure::Git { .. } | Failure::FileInUse { .. }) {
                    self.restore_failed_remove(checkout);
                }
                Err(reason)
            }
        }
    }

    /// Every folder the removal is to delete.
    pub(super) fn removal_paths(&self) -> Vec<&WorkbenchDirectoryPath> {
        let members = self.plan.together.found.iter().map(|found| &found.path);
        self.plan.progress.path.iter().chain(members).collect()
    }

    fn removal_members(&self) -> Result<Vec<WorktreeSetRemoval>, Failure> {
        let removal = self.plan.intent.removal().ok_or(Failure::Internal {})?;
        Ok(removal.members.to_vec())
    }

    /// Whether the removal takes what is not committed with it.
    fn forced(&self) -> Result<bool, Failure> {
        Ok(self
            .plan
            .intent
            .removal()
            .ok_or(Failure::Internal {})?
            .force)
    }

    fn removed(&self, member: &WorktreeSetRemoval) -> bool {
        self.plan
            .together
            .removed
            .iter()
            .any(|removed| removed.path == member.path)
    }

    fn found(&self, member: &WorktreeSetRemoval) -> Option<WorktreeCheckoutFacts> {
        self.plan
            .together
            .found
            .iter()
            .find(|found| found.path == member.path)
            .cloned()
    }
}

/// The name of the folder at `path` where it lies directly in `folder`.
fn name_in(folder: &WorkbenchDirectoryPath, path: &WorkbenchDirectoryPath) -> Option<String> {
    let path = Path::new(path.as_str());
    path.parent()
        .and_then(Path::to_str)
        .filter(|parent| same_directory_spelling(parent, folder.as_str()))?;
    path.file_name()?.to_str().map(str::to_owned)
}

/// Whether the folder that holds `checkout` was made for it, as a create of several repositories'
/// worktrees makes one: it is named after the branch, and the worktree after its repository.
fn made_for_it(checkout: &WorktreeCheckoutFacts) -> bool {
    let path = Path::new(checkout.path.as_str());
    let named = |path: &Path| path.file_name()?.to_str().map(str::to_lowercase);
    let Some(branch) = &checkout.branch else {
        return false;
    };
    named(path)
        .is_some_and(|name| name == repository_name(&checkout.repository_root).to_lowercase())
        && path
            .parent()
            .and_then(named)
            .is_some_and(|name| name == worktree_folder_name(branch.as_str()).to_lowercase())
}
