//! Makes the worktrees of a create. Each repository is asked first whether its worktree can be made,
//! so that nothing is made in one while another stands in the way. Then they are made one after
//! another, and where one of several fails all the same, those already made are taken back.

use super::{Driver, absolute, git::facts, reference};
use orchbee_capability_node_protocol::{
    AbsoluteCwd, GitObjectId, GitReference, WorktreeBranchDeletion,
    WorktreeBranchDeletionOutcome as BranchOutcome, WorktreeBranchOrigin, WorktreeCheckoutSelector,
    WorktreeCreateFacts, WorktreeMutation, WorktreeMutationCompletion as Completion,
};
use orchbee_local_runtime::WorktreeRepository;
use orchbee_server::WorktreeBegun;
use orchbee_workbench_protocol::{
    WorkbenchDirectoryPath, WorktreeCheckoutFacts, WorktreeCommit, WorktreeGitEffect,
    WorktreeGitError as GitError, WorktreeIntent, WorktreeOperationFailure as Failure,
    WorktreeOperationPhase as Phase, WorktreePathPattern, WorktreeReference, WorktreeSetRepository,
    repository_name, same_directory_spelling,
};

/// What a create makes, as its first phase worked it out.
pub(super) struct Creation {
    branch: String,
    /// The folder that holds the worktrees, where the create named its repositories.
    pub(super) folder: Option<WorkbenchDirectoryPath>,
    pub(super) members: Vec<Member>,
}

/// The worktree of one repository.
pub(super) struct Member {
    /// A folder of the repository, from which Git finds it.
    source: WorkbenchDirectoryPath,
    repository_root: WorkbenchDirectoryPath,
    pub(super) settings: Option<WorktreeRepository>,
    path: WorkbenchDirectoryPath,
    base: Base,
    /// What the repository said about it; none from a Worker that predates the question.
    facts: Option<WorktreeCreateFacts>,
    /// The worktree, once it is there.
    pub(super) checkout: Option<WorktreeCheckoutFacts>,
    /// Whether this create made it, rather than finding it there.
    pub(super) made: bool,
}

/// Where a new branch starts.
struct Base {
    reference: GitReference,
    /// A repository without it starts at `HEAD`.
    optional: bool,
    /// The create says it, so a remote's branch of the same name is not meant.
    named: bool,
}

/// A repository that a create names.
struct Named {
    source: WorkbenchDirectoryPath,
    root: WorkbenchDirectoryPath,
    settings: Option<WorktreeRepository>,
    base: Option<WorktreeReference>,
}

impl Driver<'_> {
    /// Works out where each worktree goes, and refuses what one of the repositories would refuse.
    pub(super) fn plan_creation(&mut self) -> Result<(), Failure> {
        let WorktreeIntent::Create {
            branch,
            base,
            path,
            repositories,
            ..
        } = self.plan.intent.clone()
        else {
            return Err(Failure::Internal {});
        };
        let branch = branch.map_or_else(
            || format!("worktree/{}", self.plan.operation_id.as_str()),
            |branch| branch.as_str().to_owned(),
        );
        // A create without a path goes where the settings put it, resolved once from the source
        // and kept for every later step.
        let path = path.or_else(|| self.plan.progress.path.clone());
        let creation = if repositories.is_empty() {
            self.plan_one(branch, base, path)?
        } else {
            self.plan_together(branch, base, path, repositories)?
        };
        self.plan.progress.path = creation
            .folder
            .clone()
            .or_else(|| creation.members.first().map(|member| member.path.clone()));
        // What an earlier attempt checked out is observed again.
        self.plan.progress.checkout = None;
        self.creation = Some(creation);
        self.inspect_creation()?;
        self.plan.progress.repository = None;
        Ok(())
    }

    fn plan_one(
        &mut self,
        branch: String,
        base: Option<WorktreeReference>,
        path: Option<WorkbenchDirectoryPath>,
    ) -> Result<Creation, Failure> {
        let source = self.checkout_job(WorktreeMutation::InspectSource)?;
        self.associate_source(source.clone())?;
        let settings = self.settings_of(&source.repository_root);
        let path = match path {
            Some(path) => path,
            None => self
                .pattern(settings.as_ref())
                .resolve(&source.repository_root, &branch)
                .map_err(|_| Failure::Internal {})?,
        };
        let base = self.base(base.as_ref(), settings.as_ref())?;
        Ok(Creation {
            branch,
            folder: None,
            members: vec![Member {
                source: self.plan.source.path.clone(),
                repository_root: source.repository_root,
                settings,
                path,
                base,
                facts: None,
                checkout: None,
                made: false,
            }],
        })
    }

    /// What the settings say about the repository whose main checkout is `root`.
    fn settings_of(&self, root: &WorkbenchDirectoryPath) -> Option<WorktreeRepository> {
        self.service
            .configuration
            .with_settings(|settings| {
                settings
                    .worktree_repositories
                    .iter()
                    .find(|entry| entry.settings.names(root.as_str()))
                    .cloned()
            })
            .flatten()
    }

    fn plan_together(
        &mut self,
        branch: String,
        base: Option<WorktreeReference>,
        path: Option<WorkbenchDirectoryPath>,
        repositories: Vec<WorktreeSetRepository>,
    ) -> Result<Creation, Failure> {
        // The source may be the folder that holds the repositories, for which no Git answers.
        self.recheck_source()?;
        let mut named: Vec<Named> = Vec::new();
        for repository in repositories {
            let directory = repository.directory;
            self.at(Some(repository_name(&directory)));
            let root = match self
                .job_from(&directory, WorktreeMutation::InspectSource)
                .and_then(facts)
            {
                Ok(source) => source.repository_root,
                // The own folder of a bare repository is no checkout. The repository itself
                // answers for it below, or refuses it in Git's words.
                Err(Failure::Git {
                    error: GitError::GitFailed,
                    ..
                }) => directory.clone(),
                Err(reason) => return Err(reason),
            };
            // A repository named twice still gets one worktree.
            if !named
                .iter()
                .any(|known| same_directory_spelling(known.root.as_str(), root.as_str()))
            {
                named.push(Named {
                    settings: self.settings_of(&root),
                    source: directory,
                    root,
                    base: repository.base,
                });
            }
        }
        let first = named.first().ok_or(Failure::Internal {})?;
        // One repository alone goes where its own rule puts it, and then `path` names its worktree.
        let own_rule = match named.as_slice() {
            [only] => only
                .settings
                .as_ref()
                .and_then(|settings| settings.destination.as_ref()),
            _ => None,
        };
        let folder = match (path, own_rule) {
            (Some(path), _) => path,
            (None, Some(rule)) => rule
                .resolve(&first.root, &branch)
                .map_err(|_| Failure::Internal {})?,
            (None, None) => self
                .pattern(None)
                .resolve_group(&first.root, &self.group_name(&first.root)?, &branch)
                .map_err(|_| Failure::Internal {})?,
        };
        let alone = own_rule.is_some();
        let mut taken: Vec<String> = Vec::new();
        let mut members = Vec::new();
        for Named {
            source,
            root,
            settings,
            base: own,
        } in named
        {
            let path = if alone {
                folder.clone()
            } else {
                let name = free_name(repository_name(&root), &taken);
                let path = inside(&folder, &name)?;
                taken.push(name);
                path
            };
            members.push(Member {
                base: self.base(own.as_ref().or(base.as_ref()), settings.as_ref())?,
                source,
                repository_root: root,
                settings,
                path,
                facts: None,
                checkout: None,
                made: false,
            });
        }
        Ok(Creation {
            branch,
            folder: (!alone).then_some(folder),
            members,
        })
    }

    /// Where the settings put a worktree: as the repository's own rule says, else as the general
    /// one does.
    fn pattern(&self, settings: Option<&WorktreeRepository>) -> WorktreePathPattern {
        settings
            .and_then(|settings| settings.destination.clone())
            .or_else(|| {
                self.service
                    .configuration
                    .with_settings(|settings| settings.worktree_destination.clone())
            })
            .unwrap_or_else(WorktreePathPattern::default_pattern)
    }

    fn group_name(&self, first_root: &WorkbenchDirectoryPath) -> Result<String, Failure> {
        let mut coordinator = self
            .service
            .coordinator
            .lock()
            .map_err(|_| Failure::Internal {})?;
        let authority = coordinator
            .worktree_authority()
            .ok_or(Failure::Internal {})?;
        let project = match &self.plan.source_workspace_id {
            Some(workspace_id) => authority
                .snapshot()
                .navigation
                .workspace(workspace_id)
                .and_then(|workspace| workspace.project_id.clone()),
            None => self.plan.project_id.clone(),
        };
        Ok(authority.worktree_group_name(project.as_ref(), first_root))
    }

    /// The base the create names, else the repository's own, else `worktrees.base`, which a
    /// repository may lack.
    fn base(
        &self,
        named: Option<&WorktreeReference>,
        settings: Option<&WorktreeRepository>,
    ) -> Result<Base, Failure> {
        let own = settings.and_then(|settings| settings.settings.base.as_ref());
        if let Some(base) = named.or(own) {
            return Ok(Base {
                reference: reference(base.as_str())?,
                optional: false,
                named: named.is_some(),
            });
        }
        let every = self
            .service
            .configuration
            .with_settings(|settings| settings.worktree_base.clone())
            .flatten();
        Ok(Base {
            reference: reference(every.as_ref().map_or("HEAD", WorktreeReference::as_str))?,
            optional: every.is_some(),
            named: false,
        })
    }

    fn inspect_creation(&mut self) -> Result<(), Failure> {
        let mut creation = self.creation.take().ok_or(Failure::Internal {})?;
        let inspected = self.inspect_each(&mut creation);
        self.creation = Some(creation);
        inspected
    }

    fn inspect_each(&mut self, creation: &mut Creation) -> Result<(), Failure> {
        let together = creation.folder.is_some();
        for member in &mut creation.members {
            self.at(together.then(|| repository_name(&member.repository_root)));
            let inspected = self.job_from(
                &member.source,
                WorktreeMutation::InspectCreate {
                    path: absolute(&member.path)?,
                    branch: reference(&creation.branch)?,
                    base: member.base.reference.clone(),
                    base_optional: member.base.optional,
                    follow_remote: !member.base.named,
                },
            );
            let found = match inspected {
                Ok(Completion::CreateInspected(found)) => found,
                Ok(_) => return Err(Failure::Internal {}),
                // A Worker that predates the question still makes one worktree, as it always did.
                Err(Failure::Unsupported {}) if !together => continue,
                Err(reason) => return Err(reason),
            };
            member.repository_root = public(&found.repository_root)?;
            if found.present
                && !together
                && self.plan.progress.git_effect == WorktreeGitEffect::None
            {
                return Err(Failure::BranchCheckedOut {
                    path: member.path.clone(),
                });
            }
            member.facts = Some(found);
        }
        // What an earlier attempt began is still to be finished only where something of it is left.
        self.plan.together.begun.retain(|begun| {
            creation.members.iter().any(|member| {
                member.path == begun.path
                    && member.facts.as_ref().is_some_and(|facts| facts.present)
            })
        });
        Ok(())
    }

    /// Makes the worktrees that are not there yet.
    pub(super) fn create(&mut self) -> Result<(), Failure> {
        self.recheck_source()?;
        let mut creation = self.creation.take().ok_or(Failure::Internal {})?;
        let made = self.create_each(&mut creation);
        let together = creation.folder.is_some();
        self.creation = Some(creation);
        if let Err(reason) = &made
            && together
            // Nothing is taken back while a job may still run, or without a Worker.
            && !matches!(
                reason,
                Failure::WorkerUnavailable {}
                    | Failure::TransportUnknown {}
                    | Failure::PhysicalUnknown {}
                    | Failure::SessionStopping {}
            )
        {
            self.take_back();
        }
        made
    }

    fn create_each(&mut self, creation: &mut Creation) -> Result<(), Failure> {
        let together = creation.folder.is_some();
        for member in &mut creation.members {
            if member.checkout.is_some() {
                continue;
            }
            if together {
                self.at(Some(repository_name(&member.repository_root)));
                self.advance(Phase::Creating)?;
            }
            let begun = self
                .plan
                .together
                .begun
                .iter()
                .any(|begun| begun.path == member.path);
            let found = member.facts.as_ref();
            let path = absolute(&member.path)?;
            let mutation = if together && !begun && found.is_some_and(|found| found.present) {
                // The repository has its part of the folder already.
                WorktreeMutation::Open(WorktreeCheckoutSelector::Path(path))
            } else {
                if together && !begun {
                    self.begin(member)?;
                }
                member.made = true;
                WorktreeMutation::Create {
                    path,
                    branch: reference(&creation.branch)?,
                    base: member.base.reference.clone(),
                    base_optional: member.base.optional,
                    repeated: if together {
                        begun
                    } else {
                        self.plan.progress.git_effect != WorktreeGitEffect::None
                    },
                    follow_remote: found.is_some() && !member.base.named,
                }
            };
            let checkout = facts(self.job_from(&member.source, mutation)?)?;
            if member.made {
                self.plan.progress.git_effect = WorktreeGitEffect::Changed;
            }
            member.checkout = Some(checkout);
        }
        self.plan.progress.repository = None;
        if !together
            && let Some(checkout) = creation
                .members
                .first()
                .and_then(|member| member.checkout.clone())
        {
            self.observed(checkout);
        }
        Ok(())
    }

    /// Notes what one of several worktrees adds to its repository before Git adds it, so that it
    /// can be taken back.
    fn begin(&mut self, member: &Member) -> Result<(), Failure> {
        let found = member.facts.as_ref().ok_or(Failure::Internal {})?;
        self.plan.together.begun.push(WorktreeBegun {
            repository_root: public(&found.repository_root)?,
            common_directory: public(&found.common_directory)?,
            path: member.path.clone(),
            new_branch: match found.origin {
                WorktreeBranchOrigin::Local => None,
                WorktreeBranchOrigin::Remote | WorktreeBranchOrigin::New => Some(
                    WorktreeCommit::parse(found.tip.as_str()).map_err(|_| Failure::Internal {})?,
                ),
            },
        });
        Ok(())
    }

    /// Takes back what this create made before one of its repositories failed, so that either all
    /// of the worktrees are there or none. What it cannot take back stays known to the next attempt.
    fn take_back(&mut self) {
        let repository = self.plan.progress.repository.take();
        let branch = self
            .creation
            .as_ref()
            .and_then(|creation| reference(&creation.branch).ok());
        let mut left = Vec::new();
        while let Some(begun) = self.plan.together.begun.pop() {
            if !self.take_one_back(&begun, branch.as_ref()) {
                left.push(begun);
            }
        }
        left.reverse();
        self.plan.progress.git_effect = if left.is_empty() {
            WorktreeGitEffect::None
        } else {
            WorktreeGitEffect::MayHaveChanged
        };
        self.plan.together.begun = left;
        self.plan.progress.repository = repository;
        for member in self
            .creation
            .iter_mut()
            .flat_map(|creation| &mut creation.members)
        {
            member.checkout = None;
            member.made = false;
        }
    }

    fn take_one_back(&mut self, begun: &WorktreeBegun, branch: Option<&GitReference>) -> bool {
        let (Ok(path), Ok(expected_common_directory)) =
            (absolute(&begun.path), absolute(&begun.common_directory))
        else {
            return false;
        };
        let delete_branch = begun
            .new_branch
            .as_ref()
            .zip(branch)
            .and_then(|(tip, branch)| {
                Some(WorktreeBranchDeletion {
                    branch: branch.clone(),
                    tip: GitObjectId::new(tip.as_str()).ok()?,
                })
            });
        let asked = delete_branch.is_some();
        let removed = self.job_from(
            &begun.repository_root,
            WorktreeMutation::Remove {
                path,
                expected_common_directory,
                // Only what a hook wrote there since could stand in the way, and that may matter.
                force: false,
                delete_branch,
                with_holder: true,
            },
        );
        matches!(
            removed,
            Ok(Completion::Removed { branch, .. })
                if !asked || matches!(branch, Some(BranchOutcome::Deleted))
        )
    }

    /// Notes the repository the operation is at, for the person who waits for it.
    pub(super) fn at(&mut self, repository: Option<&str>) {
        self.plan.progress.repository = repository
            .filter(|name| name.len() <= orchbee_workbench_protocol::MAXIMUM_REPOSITORY_NAME_BYTES)
            .map(str::to_owned);
    }
}

fn public(path: &AbsoluteCwd) -> Result<WorkbenchDirectoryPath, Failure> {
    WorkbenchDirectoryPath::parse(path.as_str()).map_err(|_| Failure::Internal {})
}

/// `name`, or the first of `name-2`, `name-3` and so on that differs from the names `taken`.
fn free_name(name: &str, taken: &[String]) -> String {
    let is_free = |candidate: &str| {
        !taken
            .iter()
            .any(|taken| taken.to_lowercase() == candidate.to_lowercase())
    };
    let numbered = (2..=taken.len() + 2).map(|number| format!("{name}-{number}"));
    std::iter::once(name.to_owned())
        .chain(numbered)
        .find(|candidate| is_free(candidate))
        .unwrap_or_else(|| name.to_owned())
}

/// The path of `name` in `folder`, with the folder's own separator.
fn inside(folder: &WorkbenchDirectoryPath, name: &str) -> Result<WorkbenchDirectoryPath, Failure> {
    let folder = folder.as_str();
    let separator = if folder.contains('\\') { '\\' } else { '/' };
    let folder = folder.strip_suffix(['/', '\\']).unwrap_or(folder);
    WorkbenchDirectoryPath::parse(&format!("{folder}{separator}{name}"))
        .map_err(|_| Failure::Internal {})
}
