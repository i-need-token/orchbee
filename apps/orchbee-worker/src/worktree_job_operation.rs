//! Fences worktree read-job requests by Worker incarnation, converts literal directory
//! operands, and maps retained slot outcomes to protocol receipts. It does not run Git or
//! decide that a cancelled physical owner has settled.

use std::{num::NonZeroU64, path::Path};

use orchbee_capability_node_protocol::{
    OperationId, WorktreeJobAction, WorktreeJobCancelOutcome, WorktreeJobOutcome,
    WorktreeJobPollOutcome, WorktreeJobRequest, WorktreeJobResult, WorktreeJobStage,
    WorktreeJobStartOutcome, WorktreeLineChanges,
};
use orchbee_local_worker_protocol::WorkerId;

use crate::worktree_discovery_job::{
    CancelOutcome, JobId, JobOutcome, PollOutcome, Stage, StartOutcome, WorktreeDiscoverySlot,
};

// Fencing is a typed outcome, never a connection-fatal error: a wrong worker
// or stale generation only rejects this one request.
pub(crate) fn execute(
    request: WorktreeJobRequest,
    worker_id: WorkerId,
    generation: NonZeroU64,
    slot: &WorktreeDiscoverySlot,
) -> WorktreeJobResult {
    let fenced = request.worker_id.as_bytes() != worker_id.as_bytes()
        || request.worker_generation.get() != generation.get();
    let (job_id, outcome) = match request.action {
        WorktreeJobAction::Start {
            directory,
            trust_repository,
        } => {
            let job_id = JobId(request.operation_id.as_bytes());
            let outcome = if fenced {
                WorktreeJobStartOutcome::RejectedFencing
            } else {
                match trust_repository {
                    None => match directory_path(&directory) {
                        Some(path) => map_start(slot.start(job_id, path)),
                        None => WorktreeJobStartOutcome::InvalidDirectory,
                    },
                    Some(trust) => match directory_path(&directory) {
                        Some(path) => map_start(slot.start_source(job_id, path, trust)),
                        None => WorktreeJobStartOutcome::InvalidDirectory,
                    },
                }
            };
            (job_id, WorktreeJobOutcome::Start(outcome))
        }
        WorktreeJobAction::StartStatus { directory } => {
            let job_id = JobId(request.operation_id.as_bytes());
            let outcome = if fenced {
                WorktreeJobStartOutcome::RejectedFencing
            } else {
                match directory_path(&directory) {
                    Some(path) => map_start(slot.start_status(job_id, path)),
                    None => WorktreeJobStartOutcome::InvalidDirectory,
                }
            };
            (job_id, WorktreeJobOutcome::Start(outcome))
        }
        WorktreeJobAction::StartStatusWithChanges { directory } => {
            let job_id = JobId(request.operation_id.as_bytes());
            let outcome = if fenced {
                WorktreeJobStartOutcome::RejectedFencing
            } else {
                match directory_path(&directory) {
                    Some(path) => map_start(slot.start_status_with_changes(job_id, path)),
                    None => WorktreeJobStartOutcome::InvalidDirectory,
                }
            };
            (job_id, WorktreeJobOutcome::Start(outcome))
        }
        WorktreeJobAction::StartRemovalFacts {
            directory,
            repository,
            base,
        } => {
            let job_id = JobId(request.operation_id.as_bytes());
            let outcome = if fenced {
                WorktreeJobStartOutcome::RejectedFencing
            } else {
                match (
                    directory_path(&directory),
                    repository.as_deref().map(directory_path),
                ) {
                    (Some(path), None) => {
                        map_start(slot.start_removal_facts(job_id, path, path, base))
                    }
                    (Some(path), Some(Some(repository))) => {
                        map_start(slot.start_removal_facts(job_id, path, repository, base))
                    }
                    (None, _) | (_, Some(None)) => WorktreeJobStartOutcome::InvalidDirectory,
                }
            };
            (job_id, WorktreeJobOutcome::Start(outcome))
        }
        WorktreeJobAction::StartFolderStatus {
            folder,
            directory,
            counted,
        } => {
            let job_id = JobId(request.operation_id.as_bytes());
            let outcome = if fenced {
                WorktreeJobStartOutcome::RejectedFencing
            } else {
                match (directory_path(&folder), directory_path(&directory)) {
                    (Some(folder), Some(directory)) => {
                        map_start(slot.start_folder_status(job_id, folder, directory, counted))
                    }
                    _ => WorktreeJobStartOutcome::InvalidDirectory,
                }
            };
            (job_id, WorktreeJobOutcome::Start(outcome))
        }
        WorktreeJobAction::StartSurvey(scope) => {
            let job_id = JobId(request.operation_id.as_bytes());
            let outcome = if fenced {
                WorktreeJobStartOutcome::RejectedFencing
            } else {
                map_start(slot.start_survey(job_id, scope))
            };
            (job_id, WorktreeJobOutcome::Start(outcome))
        }
        WorktreeJobAction::Poll { job_id } => poll(slot, fenced, job_id, 0),
        WorktreeJobAction::PollPart { job_id, offset } => poll(slot, fenced, job_id, offset),
        WorktreeJobAction::Cancel { job_id } => {
            let job_id = JobId(job_id.as_bytes());
            let outcome = if fenced {
                WorktreeJobOutcome::Cancel(WorktreeJobCancelOutcome::RejectedFencing)
            } else {
                WorktreeJobOutcome::Cancel(map_cancel(slot.cancel(job_id)))
            };
            (job_id, outcome)
        }
    };
    WorktreeJobResult {
        operation_id: request.operation_id,
        job_id: OperationId::from_bytes(job_id.0).expect("job identities are nonzero"),
        outcome,
    }
}

/// Answers a poll, of a survey with the part that begins at `offset`.
fn poll(
    slot: &WorktreeDiscoverySlot,
    fenced: bool,
    job_id: OperationId,
    offset: u32,
) -> (JobId, WorktreeJobOutcome) {
    let job_id = JobId(job_id.as_bytes());
    let outcome = if fenced {
        WorktreeJobPollOutcome::RejectedFencing
    } else {
        map_poll(slot.poll(job_id), offset)
    };
    (job_id, WorktreeJobOutcome::Poll(outcome))
}

fn map_start(outcome: StartOutcome) -> WorktreeJobStartOutcome {
    match outcome {
        StartOutcome::Accepted => WorktreeJobStartOutcome::Accepted,
        StartOutcome::Busy => WorktreeJobStartOutcome::Busy,
        StartOutcome::InvalidDirectory => WorktreeJobStartOutcome::InvalidDirectory,
        StartOutcome::SpawnFailed => WorktreeJobStartOutcome::SpawnThreadFailed,
        StartOutcome::Dead => WorktreeJobStartOutcome::Dead,
    }
}

fn map_poll(outcome: PollOutcome, offset: u32) -> WorktreeJobPollOutcome {
    match outcome {
        PollOutcome::Pending => WorktreeJobPollOutcome::Pending,
        PollOutcome::PhysicalUnknown => WorktreeJobPollOutcome::PhysicalUnknown,
        PollOutcome::Unknown => WorktreeJobPollOutcome::Unknown,
        PollOutcome::Completed(job) => map_job(job, offset),
    }
}

fn map_cancel(outcome: CancelOutcome) -> WorktreeJobCancelOutcome {
    match outcome {
        CancelOutcome::Registered => WorktreeJobCancelOutcome::Registered,
        // Summary-only: the retained terminal outcome stays re-readable via Poll.
        CancelOutcome::AlreadyTerminal(_) => WorktreeJobCancelOutcome::AlreadyTerminal,
        CancelOutcome::PhysicalUnknown => WorktreeJobCancelOutcome::PhysicalUnknown,
        CancelOutcome::Unknown => WorktreeJobCancelOutcome::Unknown,
    }
}

fn map_stage(stage: Stage) -> WorktreeJobStage {
    match stage {
        Stage::Probe => WorktreeJobStage::Probe,
        Stage::List => WorktreeJobStage::List,
    }
}

fn map_job(outcome: JobOutcome, offset: u32) -> WorktreeJobPollOutcome {
    match outcome {
        JobOutcome::StatusCompleted { status, stderr } => {
            WorktreeJobPollOutcome::status_completed(status, stderr)
                .unwrap_or(WorktreeJobPollOutcome::TooLarge { stage: None })
        }
        JobOutcome::StatusWithChangesCompleted {
            status,
            stderr,
            changes,
        } => WorktreeJobPollOutcome::status_with_changes_completed(
            status,
            stderr,
            changes.map(|changes| WorktreeLineChanges {
                added: changes.added,
                removed: changes.removed,
            }),
        )
        .unwrap_or(WorktreeJobPollOutcome::TooLarge { stage: None }),
        JobOutcome::RemovalFactsCompleted(facts) => {
            WorktreeJobPollOutcome::RemovalFactsCompleted(facts)
        }
        JobOutcome::FolderStatusCompleted(members) => {
            WorktreeJobPollOutcome::folder_status_completed(members)
                .unwrap_or(WorktreeJobPollOutcome::TooLarge { stage: None })
        }
        JobOutcome::SurveyCompleted(survey) => WorktreeJobPollOutcome::survey_part(&survey, offset),
        JobOutcome::SourceCompleted {
            common_dir,
            source_checkout,
            listing,
            stderr,
        } => WorktreeJobPollOutcome::source_completed(common_dir, source_checkout, listing, stderr)
            .unwrap_or(WorktreeJobPollOutcome::TooLarge { stage: None }),
        JobOutcome::Completed {
            common_dir,
            listing,
            stderr,
        } => WorktreeJobPollOutcome::completed(common_dir, listing, stderr)
            .unwrap_or(WorktreeJobPollOutcome::TooLarge { stage: None }),
        JobOutcome::GitFailed {
            stage,
            status,
            stderr,
        } => WorktreeJobPollOutcome::git_failed(map_stage(stage), status, stderr)
            .unwrap_or(WorktreeJobPollOutcome::TooLarge { stage: None }),
        JobOutcome::SpawnUnavailable { stage } => WorktreeJobPollOutcome::SpawnUnavailable {
            stage: map_stage(stage),
        },
        JobOutcome::SpawnFailed { stage } => WorktreeJobPollOutcome::SpawnFailed {
            stage: map_stage(stage),
        },
        JobOutcome::TooLarge { stage } => WorktreeJobPollOutcome::TooLarge {
            stage: Some(map_stage(stage)),
        },
        JobOutcome::Timeout => WorktreeJobPollOutcome::Timeout,
        JobOutcome::Cancelled => WorktreeJobPollOutcome::Cancelled,
        JobOutcome::OwnerIo { stage } => WorktreeJobPollOutcome::OwnerIo {
            stage: stage.map(map_stage),
        },
    }
}

#[cfg(unix)]
fn directory_path(bytes: &[u8]) -> Option<&Path> {
    use std::os::unix::ffi::OsStrExt;
    Some(Path::new(std::ffi::OsStr::from_bytes(bytes)))
}
#[cfg(windows)]
fn directory_path(bytes: &[u8]) -> Option<&Path> {
    std::str::from_utf8(bytes).ok().map(Path::new)
}

#[cfg(test)]
mod tests;
