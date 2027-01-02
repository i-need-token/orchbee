//! Source discovery holds no Session/registry gate across the read-only Worker job.
use super::{
    LocalTerminalService,
    worktree_list::{ObservedWorktrees, discover_source, parse_worktree_listing},
};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchDirectoryPath, WorkbenchResponse, WorkbenchWorktreeListOutcome,
    WorkbenchWorktreeQuery, WorkbenchWorktreeQueryOutcome as Outcome, WorkbenchWorktreeQueryResult,
    WorkerId, WorktreeEntry, WorktreeEntryText, WorktreeListTooLargeOrigin,
    WorktreeListUnavailableReason, WorktreeQueryFailure as Failure, WorktreeQuerySource,
    WorktreeSource, directory_spelling_within, serialize_workbench_response,
};
use std::time::{Duration, Instant};

/// What Git says about the repository of a folder.
pub(super) struct Repository {
    common_directory: WorkbenchDirectoryPath,
    pub(super) root: WorkbenchDirectoryPath,
    /// The checkout the folder belongs to.
    pub(super) checkout: WorkbenchDirectoryPath,
    entries: Vec<WorktreeEntry>,
}

impl Repository {
    /// Reads what Git answered about `folder`. The innermost checkout listed around it is the one it
    /// belongs to, wherever Git was asked: from inside one that lost its `.git`, Git answers for the
    /// repository around that checkout.
    fn read(
        observed: &ObservedWorktrees,
        folder: &WorkbenchDirectoryPath,
    ) -> Result<Self, Failure> {
        let common_directory = git_path(&observed.common_directory)?;
        let answering = git_path(
            observed
                .source_checkout
                .as_deref()
                .ok_or(Failure::MalformedListing {})?,
        )?;
        let entries =
            parse_worktree_listing(&observed.listing).map_err(|()| Failure::MalformedListing {})?;
        // This operation needs UTF-8 text operands; opaque path bytes cannot supply them.
        let root = entries
            .first()
            .and_then(entry_path)
            .ok_or(Failure::MalformedListing {})?;
        Ok(Self {
            common_directory,
            root,
            checkout: listed_around(&entries, folder).unwrap_or(answering),
            entries,
        })
    }
}

fn entry_path(entry: &WorktreeEntry) -> Option<WorkbenchDirectoryPath> {
    match &entry.path {
        WorktreeEntryText::Utf8(path) => WorkbenchDirectoryPath::parse(path).ok(),
        WorktreeEntryText::Bytes(_) => None,
    }
}

/// The path of the innermost listed checkout that holds `folder`, as Git spells it.
fn listed_around(
    entries: &[WorktreeEntry],
    folder: &WorkbenchDirectoryPath,
) -> Option<WorkbenchDirectoryPath> {
    entries
        .iter()
        .filter_map(entry_path)
        .filter(|path| directory_spelling_within(folder.as_str(), path.as_str()))
        .max_by_key(|path| path.as_str().len())
}

impl LocalTerminalService {
    pub(crate) fn execute_worktree_query(
        &self,
        request: WorkbenchWorktreeQuery,
    ) -> WorkbenchWorktreeQueryResult {
        self.execute_worktree_query_until(request, Instant::now() + Duration::from_secs(5))
    }

    pub(super) fn execute_worktree_query_until(
        &self,
        request: WorkbenchWorktreeQuery,
        deadline: Instant,
    ) -> WorkbenchWorktreeQueryResult {
        let mut result = WorkbenchWorktreeQueryResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            outcome: self
                .query_worktrees(&request, deadline)
                .unwrap_or_else(|reason| Outcome::Failed { reason }),
        };
        if result.validate().is_err() {
            result.outcome = Outcome::Failed {
                reason: Failure::MalformedListing {},
            };
        } else if serialize_workbench_response(&WorkbenchResponse::WorktreeQuery(result.clone()))
            .is_err()
        {
            result.outcome = Outcome::Failed {
                reason: Failure::TooLarge {
                    origin: WorktreeListTooLargeOrigin::WorkbenchResult,
                },
            };
        }
        result
    }

    fn query_worktrees(
        &self,
        request: &WorkbenchWorktreeQuery,
        deadline: Instant,
    ) -> Result<Outcome, Failure> {
        let (target, handle, base) = {
            let workers = self.workers.lock().map_err(|_| busy())?;
            let mut coordinator = self.coordinator.lock().map_err(|_| busy())?;
            let handle = source_handle(&workers, &coordinator, &request.source);
            let authority = coordinator.worktree_authority().ok_or_else(busy)?;
            if authority.session_id() != &request.session_id {
                return Err(Failure::Denied {});
            }
            let handle = handle.ok_or_else(worker_unavailable)?;
            let worker = WorkerId::parse(&format!(
                "{:032x}",
                u128::from_be_bytes(handle.worker_id().as_bytes())
            ))
            .map_err(|_| worker_unavailable())?;
            let target = authority.worktree_query_target(&request.source, &worker)?;
            let base = coordinator.allocate_identity_block(128).ok_or_else(busy)?;
            (target, handle, base)
        };
        let _permit = self
            .worktree_discovery
            .foreground(deadline)
            .map_err(query_failure)?;
        let generation = handle.generation();
        let worker = handle.worker_id();
        let answer = discover_source(
            handle,
            base,
            target.path.as_str().as_bytes().to_vec(),
            request.trust_repository,
            deadline,
        )
        .map_err(|failure| query_failure(*failure));
        let repository = match answer {
            Ok(observed) => Repository::read(&observed, &target.path)?,
            Err(
                reason @ (Failure::GitFailed { .. }
                | Failure::SpawnFailed { .. }
                | Failure::SpawnUnavailable { .. }),
            ) if !matches!(request.source, WorktreeSource::Directory { .. }) => self
                .repository_around(
                    &request.source,
                    request.trust_repository,
                    &target.path,
                    deadline,
                )
                .ok_or(reason)?,
            Err(reason) => return Err(reason),
        };
        if Instant::now() >= deadline {
            return Err(Failure::Timeout {});
        }
        let workers = self.workers.lock().map_err(|_| busy())?;
        let mut coordinator = self.coordinator.lock().map_err(|_| busy())?;
        let handle = source_handle(&workers, &coordinator, &request.source)
            .ok_or_else(worker_unavailable)?;
        if handle.worker_id() != worker || handle.generation() != generation {
            return Err(worker_unavailable());
        }
        let authority = coordinator.worktree_authority().ok_or_else(busy)?;
        if authority.session_id() != &request.session_id
            || authority
                .worktree_query_target(&request.source, &target.worker_id)
                .as_ref()
                != Ok(&target)
        {
            return Err(Failure::SourceChanged {});
        }
        let entries = authority.worktree_query_entries(
            &target.worker_id,
            &request.source,
            &repository.checkout,
            repository.entries,
        )?;
        if Instant::now() >= deadline {
            return Err(Failure::Timeout {});
        }
        Ok(Outcome::Found {
            session_id: request.session_id.clone(),
            workbench_revision: authority.snapshot().revision,
            worker_id: target.worker_id,
            source: WorktreeQuerySource {
                requested_path: target.path,
                repository_root: repository.root,
                common_directory: repository.common_directory,
                checkout_path: repository.checkout,
                workspace_id: match &request.source {
                    WorktreeSource::Workspace { workspace_id }
                    | WorktreeSource::WorkspaceDirectory { workspace_id, .. } => {
                        Some(workspace_id.clone())
                    }
                    WorktreeSource::Directory { .. } => None,
                },
            },
            entries,
        })
    }

    /// The repository that the folder `folder` of this computer is in, as Git finds it there.
    pub(super) fn repository_at(
        &self,
        handle: crate::worker_obcn_carrier::WorkerRequestHandle,
        folder: &WorkbenchDirectoryPath,
        deadline: Instant,
    ) -> Option<Repository> {
        let base = self.coordinator.lock().ok()?.allocate_identity_block(128)?;
        let asked = folder.as_str().as_bytes().to_vec();
        let observed = discover_source(handle, base, asked, false, deadline).ok()?;
        Repository::read(&observed, folder).ok()
    }

    /// The repository that lists the worktree around `folder`, which the Workspace of `source`
    /// stands in or holds where one does, when Git finds none from inside: a removal that stopped
    /// halfway took the worktree's `.git` or left no folder.
    pub(super) fn repository_around(
        &self,
        source: &WorktreeSource,
        trust: bool,
        folder: &WorkbenchDirectoryPath,
        deadline: Instant,
    ) -> Option<Repository> {
        let workspace_id = match source {
            WorktreeSource::Workspace { workspace_id }
            | WorktreeSource::WorkspaceDirectory { workspace_id, .. } => Some(workspace_id),
            WorktreeSource::Directory { .. } => None,
        };
        let neighbours = self
            .coordinator
            .lock()
            .ok()?
            .worktree_authority()?
            .worktree_neighbours(workspace_id, folder);
        // The checkouts of the repositories that do not know the folder.
        let mut others: Vec<WorkbenchDirectoryPath> = Vec::new();
        for neighbour in neighbours {
            if others
                .iter()
                .any(|other| directory_spelling_within(neighbour.as_str(), other.as_str()))
            {
                continue;
            }
            let (handle, base) = {
                let workers = self.workers.lock().ok()?;
                let mut coordinator = self.coordinator.lock().ok()?;
                (
                    source_handle(&workers, &coordinator, source)?,
                    coordinator.allocate_identity_block(128)?,
                )
            };
            // A neighbour outside every repository, or one Git refuses, only leaves the next.
            let Ok(observed) = discover_source(
                handle,
                base,
                neighbour.as_str().as_bytes().to_vec(),
                trust,
                deadline,
            ) else {
                continue;
            };
            let Ok(repository) = Repository::read(&observed, folder) else {
                continue;
            };
            if listed_around(&repository.entries, folder).is_some() {
                return Some(repository);
            }
            others.extend(repository.entries.iter().filter_map(entry_path));
        }
        None
    }
}

fn git_path(bytes: &[u8]) -> Result<WorkbenchDirectoryPath, Failure> {
    let bytes = bytes
        .strip_suffix(b"\n")
        .ok_or(Failure::MalformedListing {})?;
    let bytes = bytes.strip_suffix(b"\r").unwrap_or(bytes);
    if bytes.contains(&b'\n') || bytes.contains(&b'\r') {
        return Err(Failure::MalformedListing {});
    }
    let path = std::str::from_utf8(bytes).map_err(|_| Failure::MalformedListing {})?;
    WorkbenchDirectoryPath::parse(path).map_err(|_| Failure::MalformedListing {})
}
/// The Worker that reads `source`: a Workspace's is the Worker of its primary Directory, on
/// whichever node it runs, and a bare directory is this computer's.
fn source_handle(
    workers: &crate::worker_registry::WorkerRegistry,
    coordinator: &crate::session_coordinator::SessionCoordinator,
    source: &WorktreeSource,
) -> Option<crate::worker_obcn_carrier::WorkerRequestHandle> {
    match source {
        WorktreeSource::Workspace { workspace_id }
        | WorktreeSource::WorkspaceDirectory { workspace_id, .. } => {
            super::workspace_handle(workers, coordinator, workspace_id)
        }
        WorktreeSource::Directory { .. } => workers.request_handle(),
    }
}
fn busy() -> Failure {
    Failure::Unavailable {
        reason: WorktreeListUnavailableReason::ServerBusy,
    }
}
fn worker_unavailable() -> Failure {
    Failure::Unavailable {
        reason: WorktreeListUnavailableReason::WorkerUnavailable,
    }
}
fn query_failure(outcome: WorkbenchWorktreeListOutcome) -> Failure {
    match outcome {
        WorkbenchWorktreeListOutcome::Found { .. }
        | WorkbenchWorktreeListOutcome::MalformedListing {} => Failure::MalformedListing {},
        WorkbenchWorktreeListOutcome::NotFound {} => Failure::NotFound {},
        WorkbenchWorktreeListOutcome::Denied {} => Failure::Denied {},
        WorkbenchWorktreeListOutcome::Unavailable { reason } => Failure::Unavailable { reason },
        WorkbenchWorktreeListOutcome::GitFailed { stage, status } => {
            Failure::GitFailed { stage, status }
        }
        WorkbenchWorktreeListOutcome::SpawnUnavailable { stage } => {
            Failure::SpawnUnavailable { stage }
        }
        WorkbenchWorktreeListOutcome::SpawnFailed { stage } => Failure::SpawnFailed { stage },
        WorkbenchWorktreeListOutcome::TooLarge { origin } => Failure::TooLarge { origin },
        WorkbenchWorktreeListOutcome::Timeout {} => Failure::Timeout {},
        WorkbenchWorktreeListOutcome::OwnerIo { stage } => Failure::OwnerIo { stage },
        WorkbenchWorktreeListOutcome::TransportLoss {} => Failure::TransportLoss {},
    }
}

#[cfg(all(test, windows))]
mod tests;
