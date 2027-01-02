//! What a person can do with the repositories in reach, worked out alike by every Client: which
//! branches exist already and what opening each one does, and which worktrees are one piece of work.
//! The shared conformance corpus pins these rules for the TypeScript mirror.

use crate::{
    SurveyedCheckout, SurveyedRepository, WorkbenchDirectoryPath, WorkbenchWorkspaceId,
    WorktreeReference, directory_spelling_within, repository_name, same_directory_spelling,
};
use serde::Serialize;
use std::cmp::Reverse;

/// What opening a branch does.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum BranchOpening {
    /// Goes to the Workspace that has it.
    Enter { workspace_id: WorkbenchWorkspaceId },
    /// Opens its one checkout, which is on disk.
    Open { path: WorkbenchDirectoryPath },
    /// Makes the worktrees still missing, in `folder` beside those already there, and opens them
    /// together. `repositories` are the places in the survey of all of them.
    Create {
        repositories: Vec<usize>,
        folder: Option<WorkbenchDirectoryPath>,
    },
}

/// One row of the branches that exist already.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchChoice {
    /// None for a checkout on no branch, which is known by its path.
    pub branch: Option<WorktreeReference>,
    /// The places in the survey of the repositories this row is about.
    pub repositories: Vec<usize>,
    /// The remote that has the branch, where none of these repositories has it itself.
    pub remote: Option<WorktreeReference>,
    /// Its files are on disk, in part at least, and no Workspace has them.
    pub on_disk: bool,
    pub opening: BranchOpening,
}

/// A repository's part in a branch: its checkout, where there is one.
struct Member<'a> {
    repository: usize,
    checkout: Option<&'a SurveyedCheckout>,
}

/// The same branch in the repositories whose worktrees belong together.
struct Group<'a> {
    branch: &'a WorktreeReference,
    /// The folder that holds them beside each other.
    folder: Option<WorkbenchDirectoryPath>,
    members: Vec<Member<'a>>,
}

/// The branches that exist, each once for the repositories whose worktrees of it belong together.
/// Those on disk that no Workspace has come first, and in each part the newest commit leads.
#[must_use]
pub fn branch_choices(repositories: &[SurveyedRepository]) -> Vec<BranchChoice> {
    let mut groups: Vec<Group<'_>> = Vec::new();
    let mut choices = Vec::new();
    for (index, repository) in repositories.iter().enumerate() {
        for checkout in present(repository) {
            let Some(branch) = &checkout.branch else {
                if checkout.workspaces.is_empty() {
                    choices.push(BranchChoice {
                        branch: None,
                        repositories: vec![index],
                        remote: None,
                        on_disk: true,
                        opening: BranchOpening::Open {
                            path: checkout.path.clone(),
                        },
                    });
                }
                continue;
            };
            let folder = own_place(repository, checkout);
            let member = Member {
                repository: index,
                checkout: Some(checkout),
            };
            let beside = groups.iter_mut().find(|group| {
                group.branch == branch
                    && same_folder(group.folder.as_ref(), folder.as_ref())
                    && group.members.iter().all(|other| other.repository != index)
            });
            match beside {
                Some(group) => group.members.push(member),
                None => groups.push(Group {
                    branch,
                    folder,
                    members: vec![member],
                }),
            }
        }
    }
    for (index, repository) in repositories.iter().enumerate() {
        for branch in &repository.branches {
            if present(repository).any(|checkout| checkout.branch.as_ref() == Some(&branch.name)) {
                continue;
            }
            let member = Member {
                repository: index,
                checkout: None,
            };
            // It joins the folder that has the branch for others, else the repositories that have
            // no checkout of it either.
            let joined = groups
                .iter()
                .position(|group| *group.branch == branch.name && group.folder.is_some())
                .or_else(|| {
                    groups.iter().position(|group| {
                        *group.branch == branch.name
                            && group.members.iter().all(|other| other.checkout.is_none())
                    })
                });
            match joined {
                Some(group) => groups[group].members.push(member),
                None => groups.push(Group {
                    branch: &branch.name,
                    folder: None,
                    members: vec![member],
                }),
            }
        }
    }
    choices.extend(
        groups
            .iter()
            .flat_map(|group| openings(group, repositories)),
    );
    choices.sort_by_key(|choice| (!choice.on_disk, Reverse(committed_at(choice, repositories))));
    choices
}

/// The Workspace that has a group's worktrees, and apart from it what is still to be opened.
fn openings(group: &Group<'_>, repositories: &[SurveyedRepository]) -> Vec<BranchChoice> {
    let (open, rest): (Vec<_>, Vec<_>) = group.members.iter().partition(|member| {
        member
            .checkout
            .is_some_and(|checkout| !checkout.workspaces.is_empty())
    });
    let row = |members: &[&Member<'_>], on_disk, opening| BranchChoice {
        branch: Some(group.branch.clone()),
        repositories: members.iter().map(|member| member.repository).collect(),
        remote: only_remote(members, group.branch, repositories),
        on_disk,
        opening,
    };
    let mut rows = Vec::new();
    if let Some(there) = open
        .iter()
        .find_map(|member| member.checkout?.workspaces.first())
    {
        let workspace_id = there.workspace_id.clone();
        rows.push(row(&open, false, BranchOpening::Enter { workspace_id }));
    }
    let on_disk = rest.iter().any(|member| member.checkout.is_some());
    let opening = match (open.as_slice(), rest.as_slice()) {
        (_, []) => return rows,
        ([], [only]) if on_disk => BranchOpening::Open {
            path: only
                .checkout
                .expect("the one on disk has a checkout")
                .path
                .clone(),
        },
        _ => {
            let mut all: Vec<_> = group
                .members
                .iter()
                .map(|member| member.repository)
                .collect();
            all.sort_unstable();
            BranchOpening::Create {
                repositories: all,
                folder: group.folder.clone(),
            }
        }
    };
    rows.push(row(&rest, on_disk, opening));
    rows
}

fn only_remote(
    members: &[&Member<'_>],
    name: &WorktreeReference,
    repositories: &[SurveyedRepository],
) -> Option<WorktreeReference> {
    let mut remote = None;
    for member in members {
        let branch = repositories[member.repository]
            .branches
            .iter()
            .find(|branch| branch.name == *name)?;
        if member.checkout.is_some() || branch.local {
            return None;
        }
        remote = remote.or_else(|| branch.remote.clone());
    }
    remote
}

/// When the newest commit of the branch was made among the repositories of `choice`.
fn committed_at(choice: &BranchChoice, repositories: &[SurveyedRepository]) -> Option<u64> {
    let name = choice.branch.as_ref()?;
    choice
        .repositories
        .iter()
        .filter_map(|index| {
            let branches = &repositories[*index].branches;
            branches.iter().find(|branch| branch.name == *name)
        })
        .map(|branch| branch.committed_at)
        .max()
}

/// The worktrees that a Workspace has.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceWorktrees {
    /// Each by the places in the survey of its repository and, in that, of the checkout.
    pub members: Vec<(usize, usize)>,
    /// The branch checked out in every one of them.
    pub branch: Option<WorktreeReference>,
    /// The folder they lie in beside each other, where worktrees of more repositories can join them.
    pub folder: Option<WorkbenchDirectoryPath>,
    /// The Workspace's own folder is that one, rather than the only worktree in it.
    pub together: bool,
}

/// The worktrees of a Workspace whose own folder is `directory`: that folder itself, or those of
/// different repositories right below it. A folder that also holds a main checkout was not made for
/// them, so the worktrees in it are not the Workspace's.
#[must_use]
pub fn workspace_worktrees(
    repositories: &[SurveyedRepository],
    directory: &WorkbenchDirectoryPath,
) -> Option<WorkspaceWorktrees> {
    let linked = || {
        repositories
            .iter()
            .enumerate()
            .flat_map(|(index, repository)| {
                let checkouts = repository.checkouts.iter().enumerate();
                checkouts
                    .filter(|(_, checkout)| checkout.linked && !checkout.missing)
                    .map(move |(place, checkout)| ((index, place), repository, checkout))
            })
    };
    let made_for_worktrees = |folder: &WorkbenchDirectoryPath| {
        !repositories.iter().any(|repository| {
            holder(&repository.root).is_some_and(|root| same_folder(Some(&root), Some(folder)))
        })
    };
    let own = linked().find(|(_, _, checkout)| {
        same_directory_spelling(checkout.path.as_str(), directory.as_str())
    });
    if let Some((member, repository, checkout)) = own {
        return Some(WorkspaceWorktrees {
            members: vec![member],
            branch: checkout.branch.clone(),
            folder: own_place(repository, checkout).filter(made_for_worktrees),
            together: false,
        });
    }
    let beside: Vec<_> = linked()
        .filter(|(_, _, checkout)| {
            holder(&checkout.path).is_some_and(|folder| same_folder(Some(&folder), Some(directory)))
        })
        .collect();
    let (_, _, first) = beside.first()?;
    let once = beside
        .windows(2)
        .all(|pair| matches!(pair, [((before, _), ..), ((after, _), ..)] if before != after));
    (once && made_for_worktrees(directory)).then(|| WorkspaceWorktrees {
        members: beside.iter().map(|(member, ..)| *member).collect(),
        branch: beside
            .iter()
            .all(|(_, _, checkout)| checkout.branch == first.branch)
            .then(|| first.branch.clone())
            .flatten(),
        folder: Some(directory.clone()),
        together: true,
    })
}

/// Whether the worktrees of a new branch share a folder, each named after its repository: where
/// more than one repository is in reach, or `source` is the folder that holds the only one, as it
/// would hold others beside it.
#[must_use]
pub fn worktrees_share_folder(
    repositories: &[SurveyedRepository],
    source: &WorkbenchDirectoryPath,
) -> bool {
    let [only] = repositories else {
        return !repositories.is_empty();
    };
    let holds_it = only.checkouts.iter().any(|checkout| {
        let place = if checkout.linked {
            own_place(only, checkout)
        } else {
            holder(&checkout.path)
        };
        same_folder(place.as_ref(), Some(source))
    });
    holds_it
        && !only
            .checkouts
            .iter()
            .any(|checkout| is_in(source, checkout))
}

/// Whether `source` is in a checkout of one of the repositories or right above one, so that Git is
/// there for whoever stands in it, rather than in reach through others of the Project only.
#[must_use]
pub fn stands_in_repository(
    repositories: &[SurveyedRepository],
    source: &WorkbenchDirectoryPath,
) -> bool {
    repositories.iter().flat_map(present).any(|checkout| {
        is_in(source, checkout) || same_folder(holder(&checkout.path).as_ref(), Some(source))
    })
}

fn is_in(source: &WorkbenchDirectoryPath, checkout: &SurveyedCheckout) -> bool {
    directory_spelling_within(source.as_str(), checkout.path.as_str())
}

fn present(repository: &SurveyedRepository) -> impl Iterator<Item = &SurveyedCheckout> {
    repository
        .checkouts
        .iter()
        .filter(|checkout| !checkout.missing)
}

/// The folder that holds a worktree named after its repository, as those made together are.
fn own_place(
    repository: &SurveyedRepository,
    checkout: &SurveyedCheckout,
) -> Option<WorkbenchDirectoryPath> {
    (checkout.linked && repository_name(&checkout.path).eq_ignore_ascii_case(&repository.name))
        .then(|| holder(&checkout.path))
        .flatten()
}

/// The folder right above `path`.
fn holder(path: &WorkbenchDirectoryPath) -> Option<WorkbenchDirectoryPath> {
    let separators = ['/', '\\'];
    let text = path.as_str().trim_end_matches(separators);
    let cut = text.rfind(separators)?;
    // The root keeps its separator.
    WorkbenchDirectoryPath::parse(&text[..cut])
        .or_else(|_| WorkbenchDirectoryPath::parse(&text[..=cut]))
        .ok()
}

fn same_folder(
    left: Option<&WorkbenchDirectoryPath>,
    right: Option<&WorkbenchDirectoryPath>,
) -> bool {
    left.zip(right)
        .is_some_and(|(left, right)| same_directory_spelling(left.as_str(), right.as_str()))
}
