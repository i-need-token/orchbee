//! Finds the repositories in reach of where a person stands, read through one settled discovery job
//! on this computer's Worker, which makes their worktrees. It changes nothing and fetches nothing.
use super::{
    LocalTerminalService,
    workspace_git::{Driver, Reply},
    worktree_list::{WORKTREE_JOB_MAXIMUM_REQUESTS, worktree_job_poll_pause},
    worktree_removal_facts::worker_id,
};
use orchbee_capability_node_protocol as node;
use orchbee_server::{RepositoryFolders, WorkbenchAuthority};
use orchbee_workbench_protocol::{
    MAXIMUM_REPOSITORY_NAME_BYTES, ProtocolVersion, RepositoriesFailure as Failure,
    RepositoriesOutcome as Outcome, RepositoriesRequest, RepositoriesResult, SurveyedBranch,
    SurveyedCheckout, SurveyedRepository, WorkbenchDirectoryPath, WorkbenchResponse,
    WorkbenchWorktreeListOutcome, WorkerId, WorkspaceGitFailure, WorktreeReference,
    repository_name, same_directory_spelling, serialize_workbench_response,
};
use std::{
    path::Path,
    time::{Duration, Instant},
};

/// Longer than the Worker lets Git take, so that what Git did answer in time arrives.
const BUDGET: Duration = Duration::from_secs(6);

impl LocalTerminalService {
    pub(crate) fn execute_repositories(&self, request: RepositoriesRequest) -> RepositoriesResult {
        let result = RepositoriesResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome: self
                .repositories(&request, Instant::now() + BUDGET)
                .unwrap_or_else(|reason| Outcome::Failed { reason }),
        };
        if result.validate().is_err()
            || serialize_workbench_response(&WorkbenchResponse::Repositories(result.clone()))
                .is_err()
        {
            RepositoriesResult {
                outcome: Outcome::Failed {
                    reason: Failure::Unavailable,
                },
                ..result
            }
        } else {
            result
        }
    }

    fn repositories(
        &self,
        request: &RepositoriesRequest,
        deadline: Instant,
    ) -> Result<Outcome, Failure> {
        let (folders, owner, handle, identities) = {
            let workers = self.workers.lock().map_err(|_| Failure::Unavailable)?;
            let mut coordinator = self.coordinator.lock().map_err(|_| Failure::Unavailable)?;
            let handle = workers
                .request_handle()
                .filter(|handle| handle.is_active())
                .ok_or(Failure::Unavailable)?;
            let owner = worker_id(&handle).ok_or(Failure::Unavailable)?;
            let authority = coordinator
                .worktree_authority()
                .ok_or(Failure::Unavailable)?;
            if authority.session_id() != &request.session_id {
                return Err(Failure::Denied);
            }
            let folders = authority.repository_folders(&request.scope, &owner)?;
            let identities = coordinator
                .allocate_identity_block(128)
                .ok_or(Failure::Unavailable)?;
            (folders, owner, handle, identities)
        };
        let worker = handle.worker_id();
        let generation = handle.generation();
        let scope = self.survey_scope(request, &folders)?;
        let survey = {
            let _permit = self
                .worktree_discovery
                .foreground(deadline)
                .map_err(|outcome| match outcome {
                    WorkbenchWorktreeListOutcome::Timeout {} => Failure::Timeout,
                    _ => Failure::Unavailable,
                })?;
            let mut driver = Driver {
                worker: node::WorkerId::from_bytes(worker.as_bytes())
                    .map_err(|_| Failure::Unavailable)?,
                generation: node::WorkerGeneration::new(generation),
                handle,
                base: identities,
                job: None,
            };
            read(&mut driver, scope, deadline)?
        };
        let workers = self.workers.lock().map_err(|_| Failure::Unavailable)?;
        let mut coordinator = self.coordinator.lock().map_err(|_| Failure::Unavailable)?;
        let handle = workers
            .request_handle()
            .filter(|handle| handle.is_active())
            .ok_or(Failure::Unavailable)?;
        if handle.worker_id() != worker || handle.generation() != generation {
            return Err(Failure::SourceChanged);
        }
        let authority = coordinator
            .worktree_authority()
            .ok_or(Failure::Unavailable)?;
        // Another Workspace's move leaves what was found true.
        if authority.session_id() != &request.session_id
            || authority.repository_folders(&request.scope, &owner)?.own != folders.own
        {
            return Err(Failure::SourceChanged);
        }
        let repositories: Vec<_> = survey
            .repositories
            .iter()
            .filter_map(|found| self.surveyed(authority, &owner, found))
            .collect();
        Ok(Outcome::Found {
            workbench_revision: authority.snapshot().revision,
            group_name: repositories.first().map(|first| {
                authority.worktree_group_name(folders.project_id.as_ref(), &first.root)
            }),
            repositories,
        })
    }

    fn survey_scope(
        &self,
        request: &RepositoriesRequest,
        folders: &RepositoryFolders,
    ) -> Result<node::WorktreeSurveyScope, Failure> {
        let paths = |folders: &[WorkbenchDirectoryPath]| {
            folders
                .iter()
                .map(|folder| node::AbsoluteCwd::new(folder.as_str()))
                .collect::<Result<Vec<_>, _>>()
                .map_err(|_| Failure::Unavailable)
        };
        let reference = |value: &WorktreeReference| node::GitReference::new(value.as_str()).ok();
        node::WorktreeSurveyScope::new(
            paths(&folders.own)?,
            paths(&folders.others)?,
            request.branches_like.as_ref().and_then(reference),
            self.general_base().as_ref().and_then(reference),
            request.trust_repository,
        )
        .map_err(|_| Failure::Unavailable)
    }

    /// `worktrees.base`, which serves every repository that has it and no base of its own.
    fn general_base(&self) -> Option<WorktreeReference> {
        self.configuration
            .with_settings(|settings| settings.worktree_base.clone())
            .flatten()
    }

    /// One repository as Clients read it; none where its name or a path cannot be written there.
    fn surveyed(
        &self,
        authority: &WorkbenchAuthority,
        owner: &WorkerId,
        found: &node::WorktreeSurveyRepository,
    ) -> Option<SurveyedRepository> {
        let root = public(&found.root)?;
        let name = repository_name(&root).to_owned();
        if name.len() > MAXIMUM_REPOSITORY_NAME_BYTES || name.chars().any(char::is_control) {
            return None;
        }
        let listed: Vec<_> = found
            .checkouts
            .iter()
            .filter_map(|checkout| Some((public(&checkout.path)?, checkout)))
            .collect();
        let checkouts = listed
            .iter()
            .map(|(path, checkout)| SurveyedCheckout {
                workspaces: authority.checkout_associations(
                    path,
                    shared_folder(path, checkout, &listed).as_ref(),
                    owner,
                ),
                path: path.clone(),
                branch: checkout.branch.as_ref().and_then(named),
                linked: checkout.linked,
                missing: checkout.missing,
            })
            .collect();
        let standing = found
            .standing
            .and_then(|index| found.checkouts.get(usize::from(index)));
        let configured = self
            .configuration
            .with_settings(|settings| {
                settings
                    .worktree_repositories
                    .iter()
                    .find(|entry| entry.settings.names(root.as_str()))
                    .and_then(|entry| entry.settings.base.clone())
            })
            .flatten();
        let base = configured
            .or_else(|| self.general_base().filter(|_| found.has_base))
            .or_else(|| {
                standing
                    .or_else(|| found.checkouts.iter().find(|checkout| !checkout.linked))
                    .and_then(|checkout| named(checkout.branch.as_ref()?))
            })
            .or_else(|| WorktreeReference::parse("HEAD").ok())?;
        Some(SurveyedRepository {
            name,
            common_directory: public(&found.common_directory)?,
            checkout: standing.and_then(|checkout| public(&checkout.path)),
            base,
            checkouts,
            branches: found
                .branches
                .iter()
                .filter_map(|branch| {
                    Some(SurveyedBranch {
                        name: named(&branch.name)?,
                        local: branch.local,
                        remote: branch.remote.as_ref().and_then(named),
                        committed_at: branch.committed_at,
                    })
                })
                .collect(),
            more_branches: found.more_branches,
            root,
        })
    }
}

fn public(path: &node::AbsoluteCwd) -> Option<WorkbenchDirectoryPath> {
    WorkbenchDirectoryPath::parse(path.as_str()).ok()
}

fn named(reference: &node::GitReference) -> Option<WorktreeReference> {
    WorktreeReference::parse(reference.as_str()).ok()
}

/// The folder that holds the worktree at `path`, where it is the only one of its repository there:
/// the others in it are then the same piece of work in other repositories.
fn shared_folder(
    path: &WorkbenchDirectoryPath,
    checkout: &node::WorktreeSurveyCheckout,
    listed: &[(WorkbenchDirectoryPath, &node::WorktreeSurveyCheckout)],
) -> Option<WorkbenchDirectoryPath> {
    let folder = holder(path).filter(|_| checkout.linked)?;
    let there = listed.iter().filter(|(other, checkout)| {
        checkout.linked && holder(other).is_some_and(|other| same_directory_spelling(other, folder))
    });
    (there.count() == 1)
        .then(|| WorkbenchDirectoryPath::parse(folder).ok())
        .flatten()
}

fn holder(path: &WorkbenchDirectoryPath) -> Option<&str> {
    Path::new(path.as_str()).parent()?.to_str()
}

/// The job's driver maps its own failures, of which only a timeout is not unavailability.
fn failure(failure: WorkspaceGitFailure) -> Failure {
    match failure {
        WorkspaceGitFailure::Timeout => Failure::Timeout,
        _ => Failure::Unavailable,
    }
}

fn read(
    driver: &mut Driver,
    scope: node::WorktreeSurveyScope,
    deadline: Instant,
) -> Result<node::WorktreeSurvey, Failure> {
    if scope.own().is_empty() && scope.others().is_empty() {
        return Ok(node::WorktreeSurvey::default());
    }
    let started = driver
        .call(node::WorktreeJobAction::StartSurvey(scope), deadline)
        .map_err(failure)?;
    let job_id = match started {
        Reply::Result(result)
            if result.outcome
                == node::WorktreeJobOutcome::Start(node::WorktreeJobStartOutcome::Accepted) =>
        {
            driver.job = Some(result.job_id);
            result.job_id
        }
        // A Worker older than the read cannot decode it and did nothing for it.
        Reply::Result(_) | Reply::Declined => {
            driver.job = None;
            return Err(Failure::Unavailable);
        }
    };
    let started = Instant::now();
    let mut bytes = Vec::new();
    for _ in 1..WORKTREE_JOB_MAXIMUM_REQUESTS {
        let action = match u32::try_from(bytes.len()) {
            Ok(0) => node::WorktreeJobAction::Poll { job_id },
            Ok(offset) => node::WorktreeJobAction::PollPart { job_id, offset },
            Err(_) => return Err(Failure::Unavailable),
        };
        let Reply::Result(result) = driver.call(action, deadline).map_err(failure)? else {
            return Err(Failure::Unavailable);
        };
        match result.outcome {
            node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::Pending) => {
                std::thread::sleep(worktree_job_poll_pause(started, deadline));
            }
            node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::SurveyPart {
                total,
                part,
            }) => {
                // The Worker is done with it, and keeps what it found until the next job.
                driver.job = None;
                bytes.extend_from_slice(&part);
                let total = usize::try_from(total).map_err(|_| Failure::Unavailable)?;
                if bytes.len() == total {
                    return node::WorktreeSurvey::decode(&bytes).map_err(|_| Failure::Unavailable);
                }
                if part.is_empty() || bytes.len() > total {
                    return Err(Failure::Unavailable);
                }
            }
            node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::Timeout) => {
                driver.job = None;
                return Err(Failure::Timeout);
            }
            // This read consumes its own job's receipt; any other answer proves nothing about it.
            _ => return Err(Failure::Unavailable),
        }
    }
    Err(Failure::Timeout)
}
