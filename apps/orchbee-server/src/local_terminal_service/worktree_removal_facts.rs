//! What removing a linked checkout would discard, read through one settled Worker discovery job on
//! the Worker that would remove it. It changes nothing and fetches nothing.
use super::{
    LocalTerminalService,
    workspace_git::{Driver, Reply},
    worktree_list::{WORKTREE_JOB_MAXIMUM_REQUESTS, worktree_job_poll_pause},
};
use crate::worker_obcn_carrier::WorkerRequestHandle;
use orchbee_capability_node_protocol as node;
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchDirectoryPath, WorkbenchResponse, WorkbenchWorktreeListOutcome,
    WorkerId, WorkspaceGitFailure, WorktreeCommit, WorktreeQueryFailure, WorktreeReference,
    WorktreeRemovalBranch, WorktreeRemovalFactsFailure as Failure,
    WorktreeRemovalFactsOutcome as Outcome, WorktreeRemovalFactsRequest,
    WorktreeRemovalFactsResult, WorktreeSource, WorktreeUncommittedFiles, same_directory_spelling,
    serialize_workbench_response,
};
use std::{
    path::Path,
    time::{Duration, Instant},
};

/// Status, the branch listing and the commit counts each take a bounded share of it.
const BUDGET: Duration = Duration::from_secs(6);

impl LocalTerminalService {
    pub(crate) fn execute_worktree_removal_facts(
        &self,
        request: WorktreeRemovalFactsRequest,
    ) -> WorktreeRemovalFactsResult {
        let result = WorktreeRemovalFactsResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            workspace_id: request.workspace_id.clone(),
            outcome: self
                .removal_facts(&request, Instant::now() + BUDGET)
                .unwrap_or_else(|reason| Outcome::Failed { reason }),
        };
        if result.validate().is_err()
            || serialize_workbench_response(&WorkbenchResponse::WorktreeRemovalFacts(
                result.clone(),
            ))
            .is_err()
        {
            WorktreeRemovalFactsResult {
                outcome: Outcome::Failed {
                    reason: Failure::Unavailable,
                },
                ..result
            }
        } else {
            result
        }
    }

    fn removal_facts(
        &self,
        request: &WorktreeRemovalFactsRequest,
        deadline: Instant,
    ) -> Result<Outcome, Failure> {
        let source = match (&request.workspace_id, &request.checkout) {
            (Some(workspace_id), _) => WorktreeSource::Workspace {
                workspace_id: workspace_id.clone(),
            },
            (None, Some(checkout)) => WorktreeSource::Directory {
                path: checkout.clone(),
            },
            (None, None) => return Err(Failure::NotFound),
        };
        let (target, asked, owner, handle, root) = {
            let workers = self.workers.lock().map_err(|_| Failure::Unavailable)?;
            let mut coordinator = self.coordinator.lock().map_err(|_| Failure::Unavailable)?;
            // The local Worker removes a checkout, so it reads what that removal would discard.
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
            let target = match authority.worktree_query_target(&source, &owner) {
                Ok(target) => target,
                Err(WorktreeQueryFailure::NotFound {}) => return Err(Failure::NotFound),
                Err(_) => return Err(Failure::Unavailable),
            };
            let asked = match &request.checkout {
                Some(checkout)
                    if request.workspace_id.is_some() && !lies_in(checkout, &target.path) =>
                {
                    return Err(Failure::NotFound);
                }
                Some(checkout) => checkout.clone(),
                None => target.path.clone(),
            };
            let known = request
                .workspace_id
                .as_ref()
                .map_or(&[][..], |workspace_id| {
                    authority.worktree_checkouts(workspace_id)
                });
            let root = match known {
                [only] => Some(only),
                several => several
                    .iter()
                    .find(|known| same_directory_spelling(known.path.as_str(), asked.as_str())),
            }
            .map(|checkout| checkout.repository_root.clone());
            (target, asked, owner, handle, root)
        };
        let _permit =
            self.worktree_discovery
                .foreground(deadline)
                .map_err(|outcome| match outcome {
                    WorkbenchWorktreeListOutcome::Timeout {} => Failure::Timeout,
                    _ => Failure::Unavailable,
                })?;
        let worker = handle.worker_id();
        let generation = handle.generation();
        // No association records a worktree that no Workspace has, so Git says whose it is.
        let root = root.or_else(|| {
            request
                .workspace_id
                .is_none()
                .then(|| self.repository_at(handle.clone(), &asked, deadline))
                .flatten()
                .map(|repository| repository.root)
        });
        // The base that the repository's own settings name, else the one for every repository;
        // without either, or where the repository lacks it, the Worker compares with the remote's
        // default.
        let configured = self
            .configuration
            .with_settings(|settings| {
                root.and_then(|root| {
                    settings
                        .worktree_repositories
                        .iter()
                        .find(|entry| entry.settings.names(root.as_str()))
                        .and_then(|entry| entry.settings.base.clone())
                })
                .or_else(|| settings.worktree_base.clone())
            })
            .flatten();
        let base = configured.and_then(|base| node::GitReference::new(base.as_str()).ok());
        let mut facts = self.read(&handle, asked.as_str(), None, base.clone(), deadline)?;
        if facts.is_none() {
            // What a removal that stopped halfway left of a checkout cannot say whose it is.
            let repository = self
                .repository_around(&source, false, &asked, deadline)
                .ok_or(Failure::Unavailable)?;
            let checkout = repository.checkout.as_str();
            let root = Some(repository.root.as_str());
            facts = self.read(&handle, checkout, root, base, deadline)?;
        }
        let (uncommitted, branch) = observed(facts.ok_or(Failure::Unavailable)?)?;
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
        // Only the Workspace's own directory fences the facts: another Workspace's change leaves
        // them true, and those of a folder alone need no fence.
        if authority.session_id() != &request.session_id
            || authority.worktree_query_target(&source, &owner).ok() != Some(target)
        {
            return Err(Failure::SourceChanged);
        }
        Ok(Outcome::Observed {
            workbench_revision: authority.snapshot().revision,
            uncommitted,
            branch,
        })
    }

    /// Runs the job for `checkout`, whose repository Git finds from `repository` or, without it,
    /// from the checkout itself; none where Git finds no such checkout.
    fn read(
        &self,
        handle: &WorkerRequestHandle,
        checkout: &str,
        repository: Option<&str>,
        base: Option<node::GitReference>,
        deadline: Instant,
    ) -> Result<Option<node::WorktreeRemovalFacts>, Failure> {
        let identities = self
            .coordinator
            .lock()
            .ok()
            .and_then(|mut coordinator| coordinator.allocate_identity_block(128))
            .ok_or(Failure::Unavailable)?;
        let mut driver = Driver {
            worker: node::WorkerId::from_bytes(handle.worker_id().as_bytes())
                .map_err(|_| Failure::Unavailable)?,
            generation: node::WorkerGeneration::new(handle.generation()),
            handle: handle.clone(),
            base: identities,
            job: None,
        };
        let action = node::WorktreeJobAction::start_removal_facts(
            checkout.as_bytes().to_vec(),
            repository.map(|repository| repository.as_bytes().to_vec()),
            base,
        )
        .map_err(|_| Failure::Unavailable)?;
        settle(&mut driver, action, deadline)
    }
}

pub(super) fn worker_id(handle: &WorkerRequestHandle) -> Option<WorkerId> {
    WorkerId::parse(&format!(
        "{:032x}",
        u128::from_be_bytes(handle.worker_id().as_bytes())
    ))
    .ok()
}

/// Whether `checkout` lies directly in `folder`.
fn lies_in(checkout: &WorkbenchDirectoryPath, folder: &WorkbenchDirectoryPath) -> bool {
    Path::new(checkout.as_str())
        .parent()
        .and_then(Path::to_str)
        .is_some_and(|holder| same_directory_spelling(holder, folder.as_str()))
}

/// The job's driver maps its own failures, of which only a timeout is not unavailability.
fn failure(failure: WorkspaceGitFailure) -> Failure {
    match failure {
        WorkspaceGitFailure::Timeout => Failure::Timeout,
        _ => Failure::Unavailable,
    }
}

fn settle(
    driver: &mut Driver,
    action: node::WorktreeJobAction,
    deadline: Instant,
) -> Result<Option<node::WorktreeRemovalFacts>, Failure> {
    let job = match driver.call(action, deadline).map_err(failure)? {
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
    for _ in 1..WORKTREE_JOB_MAXIMUM_REQUESTS {
        if Instant::now() >= deadline {
            return Err(Failure::Timeout);
        }
        let reply = driver
            .call(node::WorktreeJobAction::Poll { job_id: job }, deadline)
            .map_err(failure)?;
        let Reply::Result(result) = reply else {
            return Err(Failure::Unavailable);
        };
        match result.outcome {
            node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::Pending) => {
                std::thread::sleep(worktree_job_poll_pause(started, deadline));
            }
            node::WorktreeJobOutcome::Poll(
                node::WorktreeJobPollOutcome::RemovalFactsCompleted(facts),
            ) => {
                driver.job = None;
                return Ok(Some(facts));
            }
            node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::Timeout) => {
                driver.job = None;
                return Err(Failure::Timeout);
            }
            // Outside a repository, in one that has no such checkout, or in a folder that is gone.
            node::WorktreeJobOutcome::Poll(
                node::WorktreeJobPollOutcome::GitFailed { .. }
                | node::WorktreeJobPollOutcome::SpawnFailed { .. },
            ) => {
                driver.job = None;
                return Ok(None);
            }
            // This read consumes its own job's receipt; any other answer proves nothing about it.
            _ => return Err(Failure::Unavailable),
        }
    }
    Err(Failure::Timeout)
}

fn observed(
    facts: node::WorktreeRemovalFacts,
) -> Result<(WorktreeUncommittedFiles, Option<WorktreeRemovalBranch>), Failure> {
    let uncommitted = match facts.uncommitted {
        node::WorktreeUncommittedFiles::Counted { changed, untracked } => {
            WorktreeUncommittedFiles::Counted { changed, untracked }
        }
        node::WorktreeUncommittedFiles::Many => WorktreeUncommittedFiles::Many {},
        node::WorktreeUncommittedFiles::Unknown => WorktreeUncommittedFiles::Unknown {},
    };
    let reference = |value: &str| WorktreeReference::parse(value).map_err(|_| Failure::Unavailable);
    let branch = facts
        .branch
        .map(|branch| {
            let target = branch
                .target
                .as_ref()
                .map(|target| reference(target.as_str()))
                .transpose()?;
            Ok::<_, Failure>(WorktreeRemovalBranch {
                name: reference(branch.name.as_str())?,
                tip: WorktreeCommit::parse(branch.tip.as_str())
                    .map_err(|_| Failure::Unavailable)?,
                merged: branch.merged && target.is_some(),
                target,
                unique_commits: branch.unique_commits,
                deletable: branch.deletable,
            })
        })
        .transpose()?;
    Ok((uncommitted, branch))
}
