//! What a removal is sent as: a Workspace with its worktrees, or worktrees that no Workspace has, by
//! their folder. It names each of several worktrees, and the branches that go with them, once it has
//! read which ones there are.

use super::{
    branch_removal::{KeptBranch, Reads},
    together,
};
use crate::{
    cli::{Failure, FailureKind, command_interrupt::ArmedSignals, repository_survey, results},
    invocation::{WorktreeRemoval, WorktreeStartCommand},
    local_client::LocalClient,
};
use orchbee_workbench_protocol::{RepositoriesScope, Snapshot, WorktreeIntent, WorktreeSetRemoval};
use std::time::Instant;

pub(super) struct Removal {
    pub(super) intent: WorktreeIntent,
    /// The branches it leaves although it was to delete them; `None` where it judged none of
    /// several.
    pub(super) kept_branches: Option<Vec<KeptBranch>>,
}

/// # Errors
/// Refuses, before any effect, a branch Git may not delete or one whose unmerged commits `--force`
/// did not give up.
pub(super) fn settle(
    command: &WorktreeStartCommand,
    asked: &WorktreeRemoval,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    (deadline, signals): (Instant, &mut ArmedSignals),
) -> Result<Removal, Failure> {
    let workspace_id = match (&asked.folder, &command.workspace) {
        (Some(_), _) => {
            repository_survey::served(client)?;
            None
        }
        (None, Some(target)) => Some(
            results::resolve_workspace(snapshot, target)?
                .workspace_id
                .clone(),
        ),
        (None, None) => return Err(Failure::new(FailureKind::InvalidUsage)),
    };
    let place = match &workspace_id {
        Some(workspace_id) => {
            snapshot
                .navigation
                .workspace_directory(workspace_id)
                .map(|directory| {
                    let scope = RepositoriesScope::Workspace {
                        workspace_id: workspace_id.clone(),
                    };
                    (scope, &directory.path)
                })
        }
        None => asked
            .folder
            .as_ref()
            .map(|path| (RepositoriesScope::Directory { path: path.clone() }, path)),
    };
    let held = match place {
        Some((scope, folder)) => together::held(
            scope,
            folder,
            command.trust_repository,
            client,
            snapshot,
            (deadline, signals),
        )?,
        None => vec![],
    };
    let mut branches = Reads {
        client,
        snapshot,
        workspace_id: workspace_id.as_ref(),
        force: asked.force,
        deadline,
        signals,
    };
    let (mut delete_branch, mut kept_branches) = (None, None);
    let members = if !asked.delete_branch {
        let whole = |path| WorktreeSetRemoval {
            path,
            delete_branch: None,
        };
        held.into_iter().map(whole).collect()
    } else if held.is_empty() {
        delete_branch = Some(branches.deletion(asked.folder.as_ref())?);
        vec![]
    } else {
        let (members, kept) = branches.deletions(held)?;
        kept_branches = Some(kept);
        members
    };
    let intent = match (workspace_id, asked.folder.clone()) {
        (Some(workspace_id), _) => WorktreeIntent::Remove {
            workspace_id,
            force: asked.force,
            trust_repository: command.trust_repository,
            delete_branch,
            leave_confirmed: false,
            members,
        },
        (None, Some(path)) => WorktreeIntent::Delete {
            path,
            force: asked.force,
            trust_repository: command.trust_repository,
            delete_branch,
            members,
        },
        (None, None) => return Err(Failure::new(FailureKind::InvalidUsage)),
    };
    Ok(Removal {
        intent,
        kept_branches,
    })
}
