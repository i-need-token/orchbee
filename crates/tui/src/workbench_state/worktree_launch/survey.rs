//! What is in reach of the Workspace that work starts from: the repositories its Server surveyed,
//! or from a Server without `worktree-sets` the one repository whose checkouts it listed. The list
//! of branches, the form and the removal question read this one value.
use super::Discovery;
use super::addressed::AddressedWorktreeSource;
use crate::existing_branch::{ExistingBranch, Opens};
use orchbee_workbench_protocol::{
    AgentStartSelector, BranchOpening, Snapshot, SurveyedCheckout, SurveyedRepository,
    WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchTerminalGeometry, WorkspaceWorktrees,
    WorktreeEntryText, WorktreeIntent, WorktreeQueryEntry, WorktreeReference, WorktreeSelector,
    WorktreeSetRepository, WorktreeSource, WorktreeWorkspaceAssociation, branch_choices,
    repository_name, same_directory_spelling, workspace_worktrees, worktrees_share_folder,
};

#[derive(Clone, Debug)]
pub struct Survey {
    pub(crate) addressed: AddressedWorktreeSource,
    /// The folder work starts from.
    here: WorkbenchDirectoryPath,
    /// What names the folder that worktrees of several repositories share.
    group_name: Option<String>,
    /// Those the folder stands in or holds come first.
    repositories: Vec<SurveyedRepository>,
    /// What an operation names as its source to a Server without `worktree-sets`, which opens,
    /// makes and removes the worktree of one repository at a time.
    single: Option<WorktreeSource>,
}

/// What a create makes, apart from where it starts.
pub(crate) struct Making<'a> {
    pub(crate) branch: WorktreeReference,
    /// The repositories by their places in the survey, each with the base a person gave it.
    pub(crate) repositories: Vec<(usize, Option<WorktreeReference>)>,
    /// The folder that takes the worktrees, or the only one; absent, the Server's rule places it.
    pub(crate) folder: Option<WorkbenchDirectoryPath>,
    pub(crate) agent: Option<&'a str>,
}

impl Survey {
    /// What the Server found where the Workspace stands. `None` where nobody in reach stands in a
    /// repository.
    pub(crate) fn found(
        addressed: AddressedWorktreeSource,
        group_name: Option<String>,
        repositories: Vec<SurveyedRepository>,
    ) -> Option<Self> {
        let first = repositories.first()?;
        Some(Self {
            here: addressed
                .stands_in()
                .unwrap_or_else(|| directory(first))
                .clone(),
            addressed,
            group_name,
            repositories,
            single: None,
        })
    }

    /// What is in reach of `here`, a folder that one of the Workspace's Panels stands in: what the
    /// Server found there, then what it found `around` the Workspace.
    pub(crate) fn beside(
        addressed: AddressedWorktreeSource,
        here: WorkbenchDirectoryPath,
        mut repositories: Vec<SurveyedRepository>,
        around: Option<Self>,
    ) -> Option<Self> {
        let (group_name, around) = around.map_or_else(Default::default, |around| {
            (around.group_name, around.repositories)
        });
        for mut repository in around {
            if !known(&repositories, &repository) {
                // The Panel does not stand in what only the Workspace is beside.
                repository.checkout = None;
                repositories.push(repository);
            }
        }
        (!repositories.is_empty()).then_some(Self {
            addressed,
            here,
            group_name,
            repositories,
            single: None,
        })
    }

    /// The repository whose checkouts a Server without `worktree-sets` listed for `source`; `None`
    /// where the answer is not about that source.
    pub fn listed(
        addressed: AddressedWorktreeSource,
        source: WorktreeSource,
        discovery: Discovery,
    ) -> Option<Self> {
        let Discovery {
            source: found,
            worker,
            entries,
        } = discovery;
        let own = addressed.cache.directory();
        let answers = match &source {
            WorktreeSource::Workspace { workspace_id } => {
                workspace_id == addressed.workspace_id()
                    && own.is_some_and(|own| own.path == found.requested_path)
            }
            WorktreeSource::WorkspaceDirectory { workspace_id, path } => {
                workspace_id == addressed.workspace_id() && *path == found.requested_path
            }
            WorktreeSource::Directory { .. } => false,
        };
        if !answers
            || found.workspace_id.as_ref() != Some(addressed.workspace_id())
            || own.is_some_and(|own| own.worker_id != worker)
            || entries.is_empty()
        {
            return None;
        }
        let checkouts = entries
            .iter()
            .filter_map(|entry| listed_checkout(entry, &found.checkout_path, &addressed))
            .collect();
        Some(Self {
            here: found.requested_path,
            group_name: None,
            repositories: vec![SurveyedRepository {
                name: repository_name(&found.repository_root).to_owned(),
                root: found.repository_root,
                common_directory: found.common_directory,
                checkout: Some(found.checkout_path),
                base: WorktreeReference::parse("HEAD").ok()?,
                checkouts,
                branches: Vec::new(),
                more_branches: false,
            }],
            single: Some(source),
            addressed,
        })
    }

    /// Whether `snapshot` still holds the Workspace as it stood when this was read.
    pub fn valid(&self, snapshot: &Snapshot) -> bool {
        self.addressed.unchanged(snapshot)
    }

    /// Whether `next`, this very Workspace, stands in a checkout that its folder was read with.
    pub(crate) fn stands_around(&self, next: &AddressedWorktreeSource) -> bool {
        self.repositories
            .iter()
            .filter_map(|repository| repository.checkout.as_ref())
            .any(|checkout| next.stands_under(checkout))
    }

    /// The same facts for `addressed`, this very Workspace, whose first terminal may stand
    /// elsewhere by now.
    pub(crate) fn readdressed(&self, addressed: &AddressedWorktreeSource) -> Self {
        Self {
            addressed: addressed.clone(),
            ..self.clone()
        }
    }

    /// The folder work starts from.
    pub(crate) const fn here(&self) -> &WorkbenchDirectoryPath {
        &self.here
    }

    pub(crate) fn repositories(&self) -> &[SurveyedRepository] {
        &self.repositories
    }

    /// The same survey with only the repositories in `places`.
    pub(super) fn only(&self, places: &[usize]) -> Self {
        Self {
            repositories: places
                .iter()
                .filter_map(|place| self.repositories.get(*place).cloned())
                .collect(),
            addressed: self.addressed.clone(),
            here: self.here.clone(),
            group_name: self.group_name.clone(),
            single: self.single.clone(),
        }
    }

    /// Whether the Server opens, makes and removes the worktrees of several repositories at once.
    pub(crate) const fn sets(&self) -> bool {
        self.single.is_none()
    }

    /// Whether the worktrees of a new branch go into a folder of their own, named after their
    /// repositories.
    pub(crate) fn shares_folder(&self) -> bool {
        self.sets() && worktrees_share_folder(&self.repositories, &self.here)
    }

    /// What names the folder that they share.
    pub(crate) fn group_name(&self) -> Option<&str> {
        self.group_name.as_deref()
    }

    /// Where a new branch is made, as a title names it.
    pub(crate) fn place(&self) -> Option<&str> {
        if self.shares_folder() {
            self.group_name()
        } else {
            self.repositories
                .first()
                .map(|repository| repository.name.as_str())
        }
    }

    /// The worktrees that the Workspace has as its own; from a Server without `worktree-sets`,
    /// which removes a Workspace's own folder and nothing in it, only that folder.
    pub(crate) fn worktrees(&self) -> Option<WorkspaceWorktrees> {
        workspace_worktrees(&self.repositories, self.addressed.own_directory()?)
            .filter(|found| self.sets() || !found.together)
    }

    /// The branch and the folder that take the worktree of one more repository beside those the
    /// Workspace has; `None` for one whose worktrees share no folder or no branch.
    pub(super) fn addition(&self) -> Option<(WorktreeReference, WorkbenchDirectoryPath)> {
        let WorkspaceWorktrees { branch, folder, .. } = self.worktrees().filter(|_| self.sets())?;
        branch.zip(folder)
    }

    /// Whether the Workspace takes the worktree of one more repository.
    pub(crate) fn takes_another(&self) -> bool {
        self.addition().is_some()
    }

    /// Whether a search by text can find branches that these repositories do not list.
    pub(crate) fn more_branches(&self) -> bool {
        self.sets()
            && self
                .repositories
                .iter()
                .any(|repository| repository.more_branches)
    }

    /// Adds the repositories of a folder the person named, and gives the places of all of them.
    pub(crate) fn add(&mut self, found: Vec<SurveyedRepository>) -> Vec<usize> {
        found
            .into_iter()
            .map(|repository| {
                let place = self
                    .repositories
                    .iter()
                    .position(|known| same_repository(known, &repository));
                place.unwrap_or_else(|| {
                    self.repositories.push(repository);
                    self.repositories.len() - 1
                })
            })
            .collect()
    }

    /// The branches that exist already, in the order every Client lists them.
    pub(crate) fn branches(&self) -> Vec<ExistingBranch> {
        let shares = self.shares_folder();
        branch_choices(&self.repositories)
            .into_iter()
            .map(|choice| {
                let opens = match choice.opening {
                    BranchOpening::Enter { workspace_id } => Opens::Workspace(workspace_id),
                    BranchOpening::Open { path } => Opens::Checkout(path),
                    BranchOpening::Create {
                        repositories,
                        folder,
                    } => Opens::Worktrees {
                        repositories: repositories
                            .iter()
                            .map(|place| directory(&self.repositories[*place]).clone())
                            .collect(),
                        together: shares || (self.sets() && folder.is_some()),
                        folder,
                    },
                };
                ExistingBranch {
                    branch: choice.branch,
                    on_disk: choice.on_disk,
                    opens,
                    repositories: if self.repositories.len() < 2 {
                        Vec::new()
                    } else {
                        choice
                            .repositories
                            .iter()
                            .map(|place| self.repositories[*place].name.clone())
                            .collect()
                    },
                    remote: choice.remote,
                }
            })
            .collect()
    }

    /// The operation that opens the checkout at `path`. Git runs there, so it is its own source.
    pub(crate) fn open(
        &self,
        path: &WorkbenchDirectoryPath,
        geometry: WorkbenchTerminalGeometry,
    ) -> WorktreeIntent {
        WorktreeIntent::Open {
            source: self.source_at(path),
            selector: WorktreeSelector::Path { path: path.clone() },
            label: None,
            geometry,
            trust_repository: false,
        }
    }

    /// The operation that makes worktrees: together, each named after its repository in the folder
    /// they share, or the one of a single repository.
    pub(crate) fn create(
        &self,
        making: Making<'_>,
        together: bool,
        geometry: WorkbenchTerminalGeometry,
    ) -> Option<WorktreeIntent> {
        let agent_start = match making.agent {
            Some(agent) => Some(AgentStartSelector::parse(agent)?),
            None => None,
        };
        let mut members: Vec<_> = making
            .repositories
            .into_iter()
            .map(|(place, base)| {
                Some(WorktreeSetRepository {
                    directory: directory(self.repositories.get(place)?).clone(),
                    base,
                })
            })
            .collect::<Option<_>>()?;
        let (source, base, repositories) = if together {
            (self.source_at(&self.here), None, members)
        } else {
            let only = members.pop().filter(|_| members.is_empty())?;
            (self.source_at(&only.directory), only.base, Vec::new())
        };
        Some(WorktreeIntent::Create {
            source,
            branch: Some(making.branch),
            base,
            path: making.folder,
            repositories,
            // The branch names the Workspace.
            label: None,
            geometry,
            trust_repository: false,
            agent_start,
            agent_choices: None,
            agent_message: None,
        })
    }

    /// The operation that opens the worktrees of `branch`, a row of this list, or `None` where that
    /// row goes to a Workspace.
    pub(crate) fn opening(
        &self,
        row: &ExistingBranch,
        geometry: WorkbenchTerminalGeometry,
    ) -> Option<WorktreeIntent> {
        match &row.opens {
            Opens::Workspace(_) => None,
            Opens::Checkout(path) => Some(self.open(path, geometry)),
            Opens::Worktrees {
                repositories,
                folder,
                together,
            } => {
                let repositories = repositories
                    .iter()
                    .map(|path| {
                        let place = self
                            .repositories
                            .iter()
                            .position(|repository| directory(repository) == path)?;
                        Some((place, None))
                    })
                    .collect::<Option<_>>()?;
                let making = Making {
                    branch: row.branch.clone()?,
                    repositories,
                    folder: folder.clone(),
                    agent: None,
                };
                self.create(making, *together, geometry)
            }
        }
    }

    /// What an operation that runs in `directory` names as its source. The Workspace stays the one
    /// beside which the Server places a new Workspace.
    fn source_at(&self, directory: &WorkbenchDirectoryPath) -> WorktreeSource {
        self.single
            .clone()
            .unwrap_or_else(|| WorktreeSource::WorkspaceDirectory {
                workspace_id: self.addressed.workspace_id().clone(),
                path: directory.clone(),
            })
    }
}

/// Where a repository's work starts: the checkout the person stands in, else its main one.
fn directory(repository: &SurveyedRepository) -> &WorkbenchDirectoryPath {
    repository.checkout.as_ref().unwrap_or(&repository.root)
}

fn same_repository(one: &SurveyedRepository, other: &SurveyedRepository) -> bool {
    same_directory_spelling(
        one.common_directory.as_str(),
        other.common_directory.as_str(),
    )
}

fn known(repositories: &[SurveyedRepository], repository: &SurveyedRepository) -> bool {
    repositories
        .iter()
        .any(|known| same_repository(known, repository))
}

/// A listed checkout as a survey describes one, or `None` for one that nothing can open. That of
/// the folder work starts from belongs to the Workspace also where the list names none for it.
fn listed_checkout(
    entry: &WorktreeQueryEntry,
    checkout: &WorkbenchDirectoryPath,
    addressed: &AddressedWorktreeSource,
) -> Option<SurveyedCheckout> {
    let WorktreeEntryText::Utf8(path) = &entry.checkout.path else {
        return None;
    };
    let path = WorkbenchDirectoryPath::parse(path)
        .ok()
        .filter(|_| !entry.checkout.bare)?;
    let branch = match &entry.checkout.branch {
        Some(WorktreeEntryText::Utf8(branch)) => {
            WorktreeReference::parse(branch.strip_prefix("refs/heads/").unwrap_or(branch)).ok()
        }
        _ => None,
    };
    let mut workspaces = entry.workspaces.clone();
    if workspaces.is_empty() && same_directory_spelling(path.as_str(), checkout.as_str()) {
        workspaces.extend(association(addressed));
    }
    Some(SurveyedCheckout {
        path,
        branch,
        linked: entry.linked,
        missing: false,
        workspaces,
    })
}

fn association(addressed: &AddressedWorktreeSource) -> Option<WorktreeWorkspaceAssociation> {
    let workspace = addressed
        .cache
        .canonical_snapshot()
        .navigation
        .workspace(addressed.workspace_id())?;
    Some(WorktreeWorkspaceAssociation {
        project_id: workspace.project_id.clone(),
        workspace_id: workspace.workspace_id.clone(),
        label: WorkbenchLabel::parse(&workspace.label).ok()?,
    })
}
