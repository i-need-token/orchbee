//! Worktrees of several repositories that belong to one Workspace: which ones a create is for, and
//! which ones a removal finds in the Workspace's folder. Both come from one survey, read before the
//! operation is sent; the Server checks them again.
use crate::{
    cli::{
        Failure, FailureKind,
        command_interrupt::ArmedSignals,
        repository_survey::{self, Survey, refusal},
    },
    invocation::{WorktreeRepositoryPlace, WorktreeStartCommand, WorktreeStartKind},
    local_client::LocalClient,
};
use orchbee_connection_handshake::WORKTREE_SETS;
use orchbee_workbench_protocol::{
    MAXIMUM_WORKTREE_SET_MEMBERS, RepositoriesFailure, RepositoriesOutcome, RepositoriesScope,
    Snapshot, SurveyedRepository, WorkbenchDirectoryPath, WorktreeReference, WorktreeSetRepository,
    WorktreeSource, workspace_worktrees,
};
use serde_json::json;
use std::time::Instant;

/// Settles the repositories of a create, each with its own base, and the branch and folder that
/// `--into-workspace` leaves to the Workspace. Empty for a create of the source's own repository.
///
/// # Errors
/// Refuses a name that none or several of the repositories in reach have, and a Workspace whose
/// worktrees no other can join.
pub(super) fn settle(
    command: &mut WorktreeStartCommand,
    source: &WorktreeSource,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    watch: (Instant, &mut ArmedSignals),
) -> Result<Vec<WorktreeSetRepository>, Failure> {
    let WorktreeStartKind::Create {
        branch,
        base,
        path,
        repositories,
        into_workspace,
    } = &mut command.kind
    else {
        return Ok(vec![]);
    };
    if repositories.is_empty() {
        return Ok(vec![]);
    }
    let named_one = repositories
        .iter()
        .any(|repository| matches!(repository.place, WorktreeRepositoryPlace::Name(_)));
    let surveyed = if *into_workspace || named_one {
        let asked = Survey {
            scope: repository_survey::scope(source.clone()),
            branches_like: None,
            trust_repository: command.trust_repository,
        };
        match repository_survey::survey(client, snapshot, asked, watch)? {
            RepositoriesOutcome::Found { repositories, .. } => repositories,
            RepositoriesOutcome::Failed { reason } => {
                return Err(repository_survey::failed(reason));
            }
        }
    } else {
        vec![]
    };
    let base = base.take();
    let joined = if *into_workspace {
        let joined = Joined::new(&surveyed, own_folder(snapshot, source))?;
        *branch = Some(joined.branch.clone());
        *path = Some(joined.folder.clone());
        joined.members
    } else {
        vec![]
    };
    let mut set: Vec<_> = joined
        .iter()
        .map(|index| WorktreeSetRepository {
            directory: start(&surveyed[*index]),
            base: None,
        })
        .collect();
    for repository in std::mem::take(repositories) {
        let directory = match repository.place {
            WorktreeRepositoryPlace::Folder(folder) => folder,
            WorktreeRepositoryPlace::Name(name) => {
                let index = named(&name, &surveyed)?;
                if joined.contains(&index) {
                    continue;
                }
                start(&surveyed[index])
            }
        };
        set.push(WorktreeSetRepository {
            directory,
            base: repository.base.or_else(|| base.clone()),
        });
    }
    if set.len() > MAXIMUM_WORKTREE_SET_MEMBERS {
        return Err(refusal(FailureKind::Rejected, "too-many-repositories"));
    }
    Ok(set)
}

/// The worktrees in `folder`, which `scope` stands in, that a removal deletes one by one; none where
/// it deletes the folder itself, as the only worktree there, or where this Server cannot say.
pub(super) fn held(
    scope: RepositoriesScope,
    folder: &WorkbenchDirectoryPath,
    trust_repository: bool,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    watch: (Instant, &mut ArmedSignals),
) -> Result<Vec<WorkbenchDirectoryPath>, Failure> {
    if !client.server_serves(WORKTREE_SETS) {
        return Ok(vec![]);
    }
    let asked = Survey {
        scope,
        branches_like: None,
        trust_repository,
    };
    match repository_survey::survey(client, snapshot, asked, watch)? {
        RepositoriesOutcome::Found { repositories, .. } => {
            Ok(workspace_worktrees(&repositories, folder)
                .filter(|worktrees| worktrees.together)
                .map(|worktrees| {
                    let path = |(repository, checkout): &(usize, usize)| {
                        repositories[*repository].checkouts[*checkout].path.clone()
                    };
                    worktrees.members.iter().map(path).collect()
                })
                .unwrap_or_default())
        }
        // On another machine nothing makes worktrees beside each other, and a folder that is gone
        // holds none: the Server answers for the removal itself.
        RepositoriesOutcome::Failed {
            reason: RepositoriesFailure::Unavailable | RepositoriesFailure::NotFound,
        } => Ok(vec![]),
        RepositoriesOutcome::Failed { reason } => Err(repository_survey::failed(reason)),
    }
}

/// The worktrees a Workspace has, with what another one beside them takes from them.
struct Joined {
    /// The places of their repositories in the survey.
    members: Vec<usize>,
    branch: WorktreeReference,
    folder: WorkbenchDirectoryPath,
}

impl Joined {
    fn new(
        surveyed: &[SurveyedRepository],
        folder: Option<&WorkbenchDirectoryPath>,
    ) -> Result<Self, Failure> {
        let refused = |reason| refusal(FailureKind::Rejected, reason);
        let worktrees = folder
            .and_then(|folder| workspace_worktrees(surveyed, folder))
            .ok_or_else(|| refused("no-worktree"))?;
        Ok(Self {
            members: worktrees
                .members
                .iter()
                .map(|(repository, _)| *repository)
                .collect(),
            folder: worktrees
                .folder
                .ok_or_else(|| refused("no-shared-folder"))?,
            branch: worktrees
                .branch
                .ok_or_else(|| refused("no-shared-branch"))?,
        })
    }
}

fn own_folder<'a>(
    snapshot: &'a Snapshot,
    source: &WorktreeSource,
) -> Option<&'a WorkbenchDirectoryPath> {
    let WorktreeSource::Workspace { workspace_id } = source else {
        return None;
    };
    snapshot
        .navigation
        .workspace_directory(workspace_id)
        .map(|directory| &directory.path)
}

/// Where Git makes a worktree of `repository` from.
fn start(repository: &SurveyedRepository) -> WorkbenchDirectoryPath {
    repository
        .checkout
        .as_ref()
        .unwrap_or(&repository.root)
        .clone()
}

/// The place in the survey of the one repository called exactly `name`.
fn named(name: &str, surveyed: &[SurveyedRepository]) -> Result<usize, Failure> {
    let matches: Vec<_> = (0..surveyed.len())
        .filter(|index| surveyed[*index].name == name)
        .collect();
    let refused = |kind, reason, places: &[usize]| {
        let mut failure = refusal(kind, reason);
        let details = failure.details.get_or_insert_default();
        let candidates: Vec<_> = places
            .iter()
            .map(|index| json!({"name": surveyed[*index].name, "root": surveyed[*index].root}))
            .collect();
        details.insert("repository".to_owned(), json!(name));
        details.insert("candidates".to_owned(), json!(candidates));
        failure
    };
    match matches.as_slice() {
        [only] => Ok(*only),
        [] => {
            let all: Vec<_> = (0..surveyed.len()).collect();
            Err(refused(FailureKind::NotFound, "repository-not-found", &all))
        }
        several => {
            let mut failure = refused(FailureKind::Ambiguous, "repository-ambiguous", several);
            failure
                .details
                .get_or_insert_default()
                .insert("totalCount".to_owned(), json!(several.len()));
            Err(failure)
        }
    }
}

#[cfg(test)]
mod tests;
