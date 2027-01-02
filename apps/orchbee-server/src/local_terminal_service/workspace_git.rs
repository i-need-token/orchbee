//! Canonical Workspace Git reads fenced around a settled Worker discovery job: the branch of the
//! folder a Workspace stands in, or those of the worktrees its own folder holds.
use super::{
    LocalTerminalService,
    worktree_list::{WORKTREE_JOB_MAXIMUM_REQUESTS, worktree_job_poll_pause},
};
use crate::worker_obcn_carrier::{
    ExchangeWait, WorkerOperationResult, WorkerRequestError, WorkerRequestHandle,
};
use orchbee_capability_node_protocol as node;
use orchbee_workbench_protocol::{
    GitChanges, GitDivergence, ProtocolVersion, WorkbenchResponse, WorkerId,
    WorkspaceGitFailure as Failure, WorkspaceGitOutcome as Outcome, WorkspaceGitRequest,
    WorkspaceGitResult, WorkspaceRepository, WorktreeSource, serialize_workbench_response,
};
use std::time::{Duration, Instant};

pub(super) fn parse_status(
    bytes: &[u8],
) -> Result<(Option<String>, Option<GitDivergence>), Failure> {
    if bytes.len() > 4096 || !bytes.ends_with(b"\n") {
        return Err(Failure::Malformed);
    }
    let text = std::str::from_utf8(bytes).map_err(|_| Failure::Malformed)?;
    let (mut oid, mut head, mut upstream, mut divergence) = (None, None, None, None);
    for line in text.lines() {
        if let Some(value) = line.strip_prefix("# branch.oid ") {
            if oid.replace(value).is_some()
                || (value != "(initial)"
                    && (!matches!(value.len(), 40 | 64)
                        || !value
                            .bytes()
                            .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())))
            {
                return Err(Failure::Malformed);
            }
        } else if let Some(value) = line.strip_prefix("# branch.head ") {
            if head.replace(value).is_some()
                || value.is_empty()
                || value.len() > 1024
                || value.chars().any(char::is_control)
            {
                return Err(Failure::Malformed);
            }
        } else if let Some(value) = line.strip_prefix("# branch.upstream ") {
            if upstream.replace(value).is_some()
                || value.is_empty()
                || value.chars().any(char::is_control)
            {
                return Err(Failure::Malformed);
            }
        } else if let Some(value) = line.strip_prefix("# branch.ab ") {
            let (a, b) = value.split_once(' ').ok_or(Failure::Malformed)?;
            let number = |s: &str, sign| -> Result<u32, Failure> {
                let n = s.strip_prefix(sign).ok_or(Failure::Malformed)?;
                let value = n.parse::<u32>().map_err(|_| Failure::Malformed)?;
                if value.to_string() != n {
                    return Err(Failure::Malformed);
                }
                Ok(value)
            };
            let counts = GitDivergence {
                ahead: number(a, '+')?,
                behind: number(b, '-')?,
            };
            if divergence.replace(counts).is_some() {
                return Err(Failure::Malformed);
            }
        } else {
            return Err(Failure::Malformed);
        }
    }
    let oid = oid.ok_or(Failure::Malformed)?;
    let head = head.ok_or(Failure::Malformed)?;
    let branch = (head != "(detached)").then(|| head.to_owned());
    if divergence.is_some() && (branch.is_none() || upstream.is_none() || oid == "(initial)") {
        return Err(Failure::Malformed);
    }
    Ok((branch, divergence))
}

/// The branch, its divergence from its upstream and the lines its checkout's uncommitted changes
/// add and remove, each absent when unknown.
#[derive(Default)]
struct Observed {
    branch: Option<String>,
    divergence: Option<GitDivergence>,
    changes: Option<GitChanges>,
    /// The worktrees the folder holds, whose shared branch and summed counts the others then are.
    repositories: Vec<WorkspaceRepository>,
}

impl Observed {
    fn one(status: &[u8], changes: Option<node::WorktreeLineChanges>) -> Result<Self, Failure> {
        let (branch, divergence) = parse_status(status)?;
        Ok(Self {
            branch,
            divergence,
            changes: changes.map(line_changes),
            repositories: Vec::new(),
        })
    }

    fn together(members: Vec<node::WorktreeMemberStatus>) -> Self {
        let repositories: Vec<_> = members
            .into_iter()
            .map(|member| {
                // Git may not answer for one of them, which is there all the same.
                let (branch, divergence) = parse_status(&member.status).unwrap_or_default();
                WorkspaceRepository {
                    folder: member.folder,
                    branch,
                    divergence,
                    changes: member.changes.map(line_changes),
                }
            })
            .collect();
        let shared = repositories
            .first()
            .and_then(|first| first.branch.clone())
            .filter(|branch| {
                repositories
                    .iter()
                    .all(|repository| repository.branch.as_ref() == Some(branch))
            });
        Self {
            branch: shared,
            divergence: repositories
                .iter()
                .filter_map(|repository| repository.divergence.clone())
                .reduce(|sum, one| GitDivergence {
                    ahead: sum.ahead.saturating_add(one.ahead),
                    behind: sum.behind.saturating_add(one.behind),
                }),
            changes: repositories
                .iter()
                .filter_map(|repository| repository.changes)
                .reduce(|sum, one| GitChanges {
                    added: sum.added.saturating_add(one.added),
                    removed: sum.removed.saturating_add(one.removed),
                }),
            repositories,
        }
    }
}

fn line_changes(changes: node::WorktreeLineChanges) -> GitChanges {
    GitChanges {
        added: changes.added,
        removed: changes.removed,
    }
}

/// What a Client's Sidebar shows of a Workspace's branch facts, and so has read.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct ShownGitFacts {
    /// The lines its uncommitted changes add and remove.
    pub(crate) changes: bool,
    /// Each of the worktrees its folder holds.
    pub(crate) repositories: bool,
}

/// How the Worker answered one request.
pub(super) enum Reply {
    Result(node::WorktreeJobResult),
    /// The Worker did nothing for the request, as a Worker that predates it does.
    Declined,
}

/// One Worker discovery job's requests, whose job a drop cancels.
pub(super) struct Driver {
    pub(super) handle: WorkerRequestHandle,
    pub(super) worker: node::WorkerId,
    pub(super) generation: node::WorkerGeneration,
    pub(super) base: u128,
    /// The started job until its terminal poll.
    pub(super) job: Option<node::OperationId>,
}
impl Driver {
    fn request(
        &mut self,
        action: node::WorktreeJobAction,
    ) -> Result<node::WorktreeJobRequest, Failure> {
        self.base = self.base.checked_add(1).ok_or(Failure::Unavailable)?;
        let operation_id = node::OperationId::from_bytes(self.base.to_be_bytes())
            .map_err(|_| Failure::Unavailable)?;
        Ok(node::WorktreeJobRequest {
            operation_id,
            worker_id: self.worker,
            worker_generation: self.generation,
            action,
        })
    }
    pub(super) fn call(
        &mut self,
        action: node::WorktreeJobAction,
        deadline: Instant,
    ) -> Result<Reply, Failure> {
        if Instant::now() >= deadline {
            return Err(Failure::Timeout);
        }
        let request = self.request(action)?;
        let started = matches!(
            request.action,
            node::WorktreeJobAction::StartStatus { .. }
                | node::WorktreeJobAction::StartStatusWithChanges { .. }
                | node::WorktreeJobAction::StartRemovalFacts { .. }
                | node::WorktreeJobAction::StartFolderStatus { .. }
                | node::WorktreeJobAction::StartSurvey(_)
        )
        .then_some(request.operation_id);
        let exchange = self
            .handle
            .admit_worktree_job(request)
            .map_err(|_| Failure::Unavailable)?;
        // Job identity is the start operation identity even if the accepted
        // reply arrives after our deadline. Retain it only after admission.
        if let Some(job) = started {
            self.job = Some(job);
        }
        let result = match exchange.recv_deadline(deadline) {
            ExchangeWait::Ready(result) => match *result {
                Ok(result) => result,
                Err(WorkerRequestError::Declined) => {
                    if started.is_some() {
                        self.job = None;
                    }
                    return Ok(Reply::Declined);
                }
                Err(_) => return Err(Failure::Unavailable),
            },
            ExchangeWait::Elapsed => return Err(Failure::Timeout),
            ExchangeWait::Lost(_) => return Err(Failure::Unavailable),
        };
        match result {
            WorkerOperationResult::WorktreeJob(result) => Ok(Reply::Result(result)),
            _ => Err(Failure::Unavailable),
        }
    }
    /// Starts the status job for the worktrees that `folder` holds, or else for `path`, with line
    /// counts when `counted`, as far as the Worker knows such requests.
    fn start(
        &mut self,
        folder: Option<&str>,
        path: &str,
        counted: bool,
        deadline: Instant,
    ) -> Result<node::OperationId, Failure> {
        let bytes = |path: &str| path.as_bytes().to_vec();
        // A Worker cannot read a request it predates, and does nothing for it.
        let requests = [
            folder.map(|folder| {
                node::WorktreeJobAction::start_folder_status(bytes(folder), bytes(path), counted)
            }),
            counted.then(|| node::WorktreeJobAction::start_status_with_changes(bytes(path))),
            Some(node::WorktreeJobAction::start_status(bytes(path))),
        ];
        for action in requests.into_iter().flatten() {
            let action = action.map_err(|_| Failure::Unavailable)?;
            match self.call(action, deadline)? {
                Reply::Result(result)
                    if result.outcome
                        == node::WorktreeJobOutcome::Start(
                            node::WorktreeJobStartOutcome::Accepted,
                        ) =>
                {
                    self.job = Some(result.job_id);
                    return Ok(result.job_id);
                }
                Reply::Result(_) => break,
                Reply::Declined => {}
            }
        }
        self.job = None;
        Err(Failure::Unavailable)
    }
    fn poll(
        &mut self,
        job: node::OperationId,
        deadline: Instant,
    ) -> Result<node::WorktreeJobOutcome, Failure> {
        match self.call(node::WorktreeJobAction::Poll { job_id: job }, deadline)? {
            Reply::Result(result) => Ok(result.outcome),
            Reply::Declined => Err(Failure::Unavailable),
        }
    }
    fn read(
        &mut self,
        folder: Option<&str>,
        path: &str,
        counted: bool,
        deadline: Instant,
    ) -> Result<Observed, Failure> {
        let job = self.start(folder, path, counted, deadline)?;
        let started = Instant::now();
        for _ in 1..WORKTREE_JOB_MAXIMUM_REQUESTS {
            if Instant::now() >= deadline {
                return Err(Failure::Timeout);
            }
            match self.poll(job, deadline)? {
                node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::Pending) => {
                    std::thread::sleep(worktree_job_poll_pause(started, deadline))
                }
                node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::StatusCompleted {
                    status,
                    ..
                }) => {
                    self.job = None;
                    return Observed::one(&status, None);
                }
                node::WorktreeJobOutcome::Poll(
                    node::WorktreeJobPollOutcome::StatusWithChangesCompleted {
                        status,
                        changes,
                        ..
                    },
                ) => {
                    self.job = None;
                    return Observed::one(&status, changes);
                }
                node::WorktreeJobOutcome::Poll(
                    node::WorktreeJobPollOutcome::FolderStatusCompleted(members),
                ) => {
                    self.job = None;
                    return Ok(Observed::together(members));
                }
                node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::Timeout) => {
                    self.job = None;
                    return Err(Failure::Timeout);
                }
                // Git exits 128 outside a repository: the directory has no branch facts.
                node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::GitFailed {
                    status: Some(128),
                    ..
                }) => {
                    self.job = None;
                    return Ok(Observed::default());
                }
                node::WorktreeJobOutcome::Poll(node::WorktreeJobPollOutcome::GitFailed {
                    ..
                }) => {
                    self.job = None;
                    return Err(Failure::Unavailable);
                }
                // This observer is scoped to one Worktree intent and its corresponding progress or retained receipt.
                _ => return Err(Failure::Unavailable),
            }
        }
        Err(Failure::Timeout)
    }
}
impl Drop for Driver {
    fn drop(&mut self) {
        if let Some(job_id) = self.job.take()
            && let Ok(request) = self.request(node::WorktreeJobAction::Cancel { job_id })
        {
            // Same high-lane FIFO as the admitted start/polls; no blocking
            // admission or reply wait in Drop. A lost/full carrier leaves
            // the existing Worker TTL as the physical cleanup owner.
            let _admitted = self.handle.admit_worktree_job(request);
        }
    }
}
impl LocalTerminalService {
    /// Reads a Workspace's branch facts, as many of them as the Client shows.
    pub(crate) fn execute_workspace_git(
        &self,
        request: WorkspaceGitRequest,
        shown: ShownGitFacts,
    ) -> WorkspaceGitResult {
        self.execute_workspace_git_until(request, shown, Instant::now() + Duration::from_secs(5))
    }
    pub(super) fn execute_workspace_git_until(
        &self,
        request: WorkspaceGitRequest,
        shown: ShownGitFacts,
        deadline: Instant,
    ) -> WorkspaceGitResult {
        let result = WorkspaceGitResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            workspace_id: request.workspace_id.clone(),
            outcome: self
                .workspace_git(&request, shown, deadline)
                .unwrap_or_else(|reason| Outcome::Failed { reason }),
        };
        if result.validate().is_err()
            || serialize_workbench_response(&WorkbenchResponse::WorkspaceGit(result.clone()))
                .is_err()
        {
            WorkspaceGitResult {
                outcome: Outcome::Failed {
                    reason: Failure::Malformed,
                },
                ..result
            }
        } else {
            result
        }
    }
    fn workspace_git(
        &self,
        request: &WorkspaceGitRequest,
        shown: ShownGitFacts,
        deadline: Instant,
    ) -> Result<Outcome, Failure> {
        let source = WorktreeSource::Workspace {
            workspace_id: request.workspace_id.clone(),
        };
        let (path, canonical, owner, handle, base, revision) = {
            let workers = self.workers.lock().map_err(|_| Failure::Unavailable)?;
            let mut coordinator = self.coordinator.lock().map_err(|_| Failure::Unavailable)?;
            // A Workspace on a remote machine is read where it stands, through its node's Worker.
            let handle = super::workspace_handle(&workers, &coordinator, &request.workspace_id)
                .filter(|h| h.is_active())
                .ok_or(Failure::Unavailable)?;
            let worker = WorkerId::parse(&format!(
                "{:032x}",
                u128::from_be_bytes(handle.worker_id().as_bytes())
            ))
            .map_err(|_| Failure::Unavailable)?;
            // The first terminal's live directory leads, so a later `cd` into a checkout is
            // observed without changing the Workspace's canonical directory.
            let live = coordinator
                .workspace_terminal_directory(&request.workspace_id)
                .filter(|(owner, _)| owner == &worker)
                .map(|(_, path)| path);
            let authority = coordinator
                .worktree_authority()
                .ok_or(Failure::Unavailable)?;
            if authority.session_id() != &request.session_id {
                return Err(Failure::Denied);
            }
            let canonical = match authority.worktree_query_target(&source, &worker) {
                Ok(target) => Some(target),
                Err(orchbee_workbench_protocol::WorktreeQueryFailure::NotFound {})
                    if authority
                        .snapshot()
                        .navigation
                        .workspace(&request.workspace_id)
                        .is_some() =>
                {
                    None
                }
                Err(orchbee_workbench_protocol::WorktreeQueryFailure::NotFound {}) => {
                    return Err(Failure::NotFound);
                }
                Err(_) => return Err(Failure::Unavailable),
            };
            let path = live
                .or_else(|| canonical.as_ref().map(|target| target.path.clone()))
                .ok_or(Failure::Unavailable)?;
            let revision = authority.snapshot().revision;
            let base = coordinator
                .allocate_identity_block(128)
                .ok_or(Failure::Unavailable)?;
            (path, canonical, worker, handle, base, revision)
        };
        // Sidebar observations are opportunistic: no queued status readers can
        // replace another discovery receipt or overtake a waiting foreground read.
        let _permit = self
            .worktree_discovery
            .background()
            .ok_or(Failure::Unavailable)?;
        let worker = handle.worker_id();
        let generation = handle.generation();
        let mut driver = Driver {
            worker: node::WorkerId::from_bytes(worker.as_bytes())
                .map_err(|_| Failure::Unavailable)?,
            generation: node::WorkerGeneration::new(generation),
            handle,
            base,
            job: None,
        };
        // The folder of several worktrees is the Workspace's own, wherever its terminals go.
        let folder = canonical
            .as_ref()
            .filter(|_| shown.repositories)
            .map(|target| target.path.as_str());
        let observed = driver.read(folder, path.as_str(), shown.changes, deadline)?;
        if Instant::now() >= deadline {
            return Err(Failure::Timeout);
        }
        let workers = self.workers.lock().map_err(|_| Failure::Unavailable)?;
        let mut coordinator = self.coordinator.lock().map_err(|_| Failure::Unavailable)?;
        let handle = super::workspace_handle(&workers, &coordinator, &request.workspace_id)
            .filter(|h| h.is_active())
            .ok_or(Failure::Unavailable)?;
        if handle.worker_id() != worker || handle.generation() != generation {
            return Err(Failure::SourceChanged);
        }
        let authority = coordinator
            .worktree_authority()
            .ok_or(Failure::Unavailable)?;
        if authority.session_id() != &request.session_id
            || authority.snapshot().revision != revision
            || authority.worktree_query_target(&source, &owner).ok() != canonical
        {
            return Err(Failure::SourceChanged);
        }
        Ok(Outcome::Observed {
            workbench_revision: revision,
            branch: observed.branch,
            divergence: observed.divergence,
            changes: observed.changes,
            repositories: observed.repositories,
        })
    }
}

#[cfg(test)]
mod tests;
