//! Encodes retained worktree read-job actions and bounded start, poll, and cancellation
//! results with closed tags. Job identity, thread lifetime, Git execution, and cancellation
//! settlement remain with the Worker.

use std::num::NonZeroU64;

use super::PayloadReader;
use crate::{
    AbsoluteCwd, GitObjectId, GitReference, OperationId, ProtocolError, WorkerGeneration, WorkerId,
    WorktreeSurveyScope,
    worktree_job::{
        WorktreeJobAction, WorktreeJobActionKind, WorktreeJobCancelOutcome, WorktreeJobOutcome,
        WorktreeJobPollOutcome, WorktreeJobRequest, WorktreeJobResult, WorktreeJobStage,
        WorktreeJobStartOutcome, WorktreeLineChanges, WorktreeMemberStatus, WorktreeRemovalBranch,
        WorktreeRemovalFacts, WorktreeUncommittedFiles,
    },
};

const REQUEST_KIND: u8 = 15;
const RESULT_KIND: u8 = 16;
const ACTION_START: u8 = 1;
const ACTION_POLL: u8 = 2;
const ACTION_CANCEL: u8 = 3;
const ACTION_START_STATUS: u8 = 5;
const ACTION_START_STATUS_WITH_CHANGES: u8 = 6;
const ACTION_START_REMOVAL_FACTS: u8 = 7;
const ACTION_START_FOLDER_STATUS: u8 = 8;
const ACTION_START_SURVEY: u8 = 9;
const ACTION_POLL_PART: u8 = 10;

const START_ACCEPTED: u8 = 1;
const START_BUSY: u8 = 2;
const START_INVALID_DIRECTORY: u8 = 3;
const START_SPAWN_THREAD_FAILED: u8 = 4;
const START_DEAD: u8 = 5;
const START_UNSUPPORTED: u8 = 6;

const POLL_PENDING: u8 = 1;
const POLL_COMPLETED: u8 = 2;
const POLL_GIT_FAILED: u8 = 3;
const POLL_SPAWN_UNAVAILABLE: u8 = 4;
const POLL_SPAWN_FAILED: u8 = 5;
const POLL_TOO_LARGE: u8 = 6;
const POLL_TIMEOUT: u8 = 7;
const POLL_CANCELLED: u8 = 8;
const POLL_OWNER_IO: u8 = 9;
const POLL_UNKNOWN: u8 = 10;
const POLL_PHYSICAL_UNKNOWN: u8 = 11;
const POLL_SOURCE_COMPLETED: u8 = 13;
const POLL_STATUS_COMPLETED: u8 = 14;
const POLL_STATUS_WITH_CHANGES_COMPLETED: u8 = 15;
const POLL_REMOVAL_FACTS_COMPLETED: u8 = 16;
const POLL_FOLDER_STATUS_COMPLETED: u8 = 17;
const POLL_SURVEY_PART: u8 = 18;

const UNCOMMITTED_COUNTED: u8 = 1;
const UNCOMMITTED_MANY: u8 = 2;
const UNCOMMITTED_UNKNOWN: u8 = 3;

const CANCEL_REGISTERED: u8 = 1;
const CANCEL_ALREADY_TERMINAL: u8 = 2;

const REJECTED_FENCING: u8 = 12;

pub(super) fn encode_request(request: &WorktreeJobRequest) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(64);
    bytes.push(REQUEST_KIND);
    bytes.extend_from_slice(&request.operation_id.as_bytes());
    bytes.extend_from_slice(&request.worker_id.as_bytes());
    bytes.extend_from_slice(&request.worker_generation.get().to_be_bytes());
    match &request.action {
        WorktreeJobAction::Start {
            directory,
            trust_repository,
        } => {
            bytes.push(ACTION_START);
            bytes.push(match trust_repository {
                None => 0,
                Some(false) => 1,
                Some(true) => 2,
            });
            bytes.extend_from_slice(&(directory.len() as u16).to_be_bytes());
            bytes.extend_from_slice(directory);
        }
        WorktreeJobAction::StartStatus { directory } => {
            bytes.push(ACTION_START_STATUS);
            bytes.extend_from_slice(&(directory.len() as u16).to_be_bytes());
            bytes.extend_from_slice(directory);
        }
        WorktreeJobAction::StartStatusWithChanges { directory } => {
            bytes.push(ACTION_START_STATUS_WITH_CHANGES);
            bytes.extend_from_slice(&(directory.len() as u16).to_be_bytes());
            bytes.extend_from_slice(directory);
        }
        WorktreeJobAction::StartRemovalFacts {
            directory,
            repository,
            base,
        } => {
            bytes.push(ACTION_START_REMOVAL_FACTS);
            write_field(&mut bytes, directory);
            bytes.push(u8::from(repository.is_some()));
            if let Some(repository) = repository {
                write_field(&mut bytes, repository);
            }
            bytes.push(u8::from(base.is_some()));
            if let Some(base) = base {
                write_field(&mut bytes, base.as_str().as_bytes());
            }
        }
        WorktreeJobAction::StartFolderStatus {
            folder,
            directory,
            counted,
        } => {
            bytes.push(ACTION_START_FOLDER_STATUS);
            bytes.push(u8::from(*counted));
            write_field(&mut bytes, folder);
            write_field(&mut bytes, directory);
        }
        WorktreeJobAction::StartSurvey(scope) => {
            bytes.push(ACTION_START_SURVEY);
            write_scope(&mut bytes, scope);
        }
        WorktreeJobAction::Poll { job_id } => {
            bytes.push(ACTION_POLL);
            bytes.extend_from_slice(&job_id.as_bytes());
        }
        WorktreeJobAction::PollPart { job_id, offset } => {
            bytes.push(ACTION_POLL_PART);
            bytes.extend_from_slice(&job_id.as_bytes());
            bytes.extend_from_slice(&offset.to_be_bytes());
        }
        WorktreeJobAction::Cancel { job_id } => {
            bytes.push(ACTION_CANCEL);
            bytes.extend_from_slice(&job_id.as_bytes());
        }
    }
    bytes
}

pub(super) fn decode_request(bytes: &[u8]) -> Result<WorktreeJobRequest, ProtocolError> {
    let mut reader = PayloadReader::after_kind(bytes, REQUEST_KIND)?;
    let operation_id = OperationId::from_bytes(reader.read_array()?)?;
    let worker_id = WorkerId::from_bytes(reader.read_array()?)?;
    let worker_generation = WorkerGeneration::new(
        NonZeroU64::new(reader.read_u64()?).ok_or(ProtocolError::InvalidPayload)?,
    );
    let action = match reader.read_u8()? {
        ACTION_START_STATUS => {
            let length = usize::from(reader.read_u16()?);
            WorktreeJobAction::start_status(reader.read_slice(length)?.to_vec())?
        }
        ACTION_START_STATUS_WITH_CHANGES => {
            let length = usize::from(reader.read_u16()?);
            WorktreeJobAction::start_status_with_changes(reader.read_slice(length)?.to_vec())?
        }
        ACTION_START_REMOVAL_FACTS => {
            let directory = read_field(&mut reader)?.to_vec();
            let repository = match reader.read_u8()? {
                0 => None,
                1 => Some(read_field(&mut reader)?.to_vec()),
                _ => return Err(ProtocolError::InvalidPayload),
            };
            let base = match reader.read_u8()? {
                0 => None,
                1 => Some(read_reference(&mut reader)?),
                _ => return Err(ProtocolError::InvalidPayload),
            };
            WorktreeJobAction::start_removal_facts(directory, repository, base)?
        }
        ACTION_START => {
            let trust = match reader.read_u8()? {
                0 => None,
                1 => Some(false),
                2 => Some(true),
                _ => return Err(ProtocolError::InvalidPayload),
            };
            let length = usize::from(reader.read_u16()?);
            WorktreeJobAction::start(reader.read_slice(length)?.to_vec(), trust)?
        }
        ACTION_START_FOLDER_STATUS => {
            let counted = read_bool(&mut reader)?;
            let folder = read_field(&mut reader)?.to_vec();
            let directory = read_field(&mut reader)?.to_vec();
            WorktreeJobAction::start_folder_status(folder, directory, counted)?
        }
        ACTION_START_SURVEY => WorktreeJobAction::StartSurvey(read_scope(&mut reader)?),
        ACTION_POLL => WorktreeJobAction::Poll {
            job_id: OperationId::from_bytes(reader.read_array()?)?,
        },
        ACTION_POLL_PART => WorktreeJobAction::PollPart {
            job_id: OperationId::from_bytes(reader.read_array()?)?,
            offset: reader.read_u32()?,
        },
        ACTION_CANCEL => WorktreeJobAction::Cancel {
            job_id: OperationId::from_bytes(reader.read_array()?)?,
        },
        _ => return Err(ProtocolError::InvalidPayload),
    };
    reader.finish()?;
    Ok(WorktreeJobRequest {
        operation_id,
        worker_id,
        worker_generation,
        action,
    })
}

pub(super) fn encode_result(result: &WorktreeJobResult) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(64);
    bytes.push(RESULT_KIND);
    bytes.extend_from_slice(&result.operation_id.as_bytes());
    bytes.push(match result.outcome.action_kind() {
        WorktreeJobActionKind::Start => ACTION_START,
        WorktreeJobActionKind::Poll => ACTION_POLL,
        WorktreeJobActionKind::Cancel => ACTION_CANCEL,
    });
    bytes.extend_from_slice(&result.job_id.as_bytes());
    match &result.outcome {
        WorktreeJobOutcome::Start(outcome) => bytes.push(match outcome {
            WorktreeJobStartOutcome::Accepted => START_ACCEPTED,
            WorktreeJobStartOutcome::Busy => START_BUSY,
            WorktreeJobStartOutcome::InvalidDirectory => START_INVALID_DIRECTORY,
            WorktreeJobStartOutcome::SpawnThreadFailed => START_SPAWN_THREAD_FAILED,
            WorktreeJobStartOutcome::Dead => START_DEAD,
            WorktreeJobStartOutcome::Unsupported => START_UNSUPPORTED,
            WorktreeJobStartOutcome::RejectedFencing => REJECTED_FENCING,
        }),
        WorktreeJobOutcome::Poll(outcome) => encode_poll_outcome(&mut bytes, outcome),
        WorktreeJobOutcome::Cancel(outcome) => bytes.push(match outcome {
            WorktreeJobCancelOutcome::Registered => CANCEL_REGISTERED,
            WorktreeJobCancelOutcome::AlreadyTerminal => CANCEL_ALREADY_TERMINAL,
            WorktreeJobCancelOutcome::Unknown => POLL_UNKNOWN,
            WorktreeJobCancelOutcome::PhysicalUnknown => POLL_PHYSICAL_UNKNOWN,
            WorktreeJobCancelOutcome::RejectedFencing => REJECTED_FENCING,
        }),
    }
    bytes
}

fn encode_poll_outcome(bytes: &mut Vec<u8>, outcome: &WorktreeJobPollOutcome) {
    match outcome {
        WorktreeJobPollOutcome::Pending => bytes.push(POLL_PENDING),
        WorktreeJobPollOutcome::SourceCompleted {
            common_dir,
            source_checkout,
            listing,
            stderr,
        } => {
            bytes.push(POLL_SOURCE_COMPLETED);
            for field in [common_dir, source_checkout, listing, stderr] {
                bytes.extend_from_slice(&(field.len() as u16).to_be_bytes());
                bytes.extend_from_slice(field);
            }
        }
        WorktreeJobPollOutcome::StatusCompleted { status, stderr } => {
            bytes.push(POLL_STATUS_COMPLETED);
            for field in [status, stderr] {
                bytes.extend_from_slice(&(field.len() as u16).to_be_bytes());
                bytes.extend_from_slice(field);
            }
        }
        WorktreeJobPollOutcome::StatusWithChangesCompleted {
            status,
            stderr,
            changes,
        } => {
            bytes.push(POLL_STATUS_WITH_CHANGES_COMPLETED);
            for field in [status, stderr] {
                bytes.extend_from_slice(&(field.len() as u16).to_be_bytes());
                bytes.extend_from_slice(field);
            }
            write_changes(bytes, changes.as_ref());
        }
        WorktreeJobPollOutcome::FolderStatusCompleted(members) => {
            bytes.push(POLL_FOLDER_STATUS_COMPLETED);
            bytes.push(u8::try_from(members.len()).expect("members that fit one result"));
            for member in members {
                write_field(bytes, member.folder.as_bytes());
                write_field(bytes, &member.status);
                write_changes(bytes, member.changes.as_ref());
            }
        }
        WorktreeJobPollOutcome::SurveyPart { total, part } => {
            bytes.push(POLL_SURVEY_PART);
            bytes.extend_from_slice(&total.to_be_bytes());
            write_field(bytes, part);
        }
        WorktreeJobPollOutcome::RemovalFactsCompleted(facts) => {
            bytes.push(POLL_REMOVAL_FACTS_COMPLETED);
            encode_removal_facts(bytes, facts);
        }
        WorktreeJobPollOutcome::Completed {
            common_dir,
            listing,
            stderr,
        } => {
            bytes.push(POLL_COMPLETED);
            for field in [common_dir, listing, stderr] {
                bytes.extend_from_slice(&(field.len() as u16).to_be_bytes());
                bytes.extend_from_slice(field);
            }
        }
        WorktreeJobPollOutcome::GitFailed {
            stage,
            status,
            stderr,
        } => {
            bytes.push(POLL_GIT_FAILED);
            bytes.push(stage.code());
            bytes.push(u8::from(status.is_some()));
            if let Some(status) = status {
                bytes.extend_from_slice(&status.to_be_bytes());
            }
            bytes.extend_from_slice(&(stderr.len() as u16).to_be_bytes());
            bytes.extend_from_slice(stderr);
        }
        WorktreeJobPollOutcome::SpawnUnavailable { stage } => {
            bytes.push(POLL_SPAWN_UNAVAILABLE);
            bytes.push(stage.code());
        }
        WorktreeJobPollOutcome::SpawnFailed { stage } => {
            bytes.push(POLL_SPAWN_FAILED);
            bytes.push(stage.code());
        }
        WorktreeJobPollOutcome::TooLarge { stage } => {
            bytes.push(POLL_TOO_LARGE);
            bytes.push(stage.map_or(0, WorktreeJobStage::code));
        }
        WorktreeJobPollOutcome::Timeout => bytes.push(POLL_TIMEOUT),
        WorktreeJobPollOutcome::Cancelled => bytes.push(POLL_CANCELLED),
        WorktreeJobPollOutcome::OwnerIo { stage } => {
            bytes.push(POLL_OWNER_IO);
            bytes.push(stage.map_or(0, WorktreeJobStage::code));
        }
        WorktreeJobPollOutcome::Unknown => bytes.push(POLL_UNKNOWN),
        WorktreeJobPollOutcome::PhysicalUnknown => bytes.push(POLL_PHYSICAL_UNKNOWN),
        WorktreeJobPollOutcome::RejectedFencing => bytes.push(REJECTED_FENCING),
    }
}

fn encode_removal_facts(bytes: &mut Vec<u8>, facts: &WorktreeRemovalFacts) {
    match facts.uncommitted {
        WorktreeUncommittedFiles::Counted { changed, untracked } => {
            bytes.push(UNCOMMITTED_COUNTED);
            bytes.extend_from_slice(&changed.to_be_bytes());
            bytes.extend_from_slice(&untracked.to_be_bytes());
        }
        WorktreeUncommittedFiles::Many => bytes.push(UNCOMMITTED_MANY),
        WorktreeUncommittedFiles::Unknown => bytes.push(UNCOMMITTED_UNKNOWN),
    }
    bytes.push(u8::from(facts.branch.is_some()));
    if let Some(branch) = &facts.branch {
        write_field(bytes, branch.name.as_str().as_bytes());
        write_field(bytes, branch.tip.as_str().as_bytes());
        bytes.push(u8::from(branch.target.is_some()));
        if let Some(target) = &branch.target {
            write_field(bytes, target.as_str().as_bytes());
        }
        bytes.push(u8::from(branch.merged));
        bytes.push(u8::from(branch.unique_commits.is_some()));
        if let Some(count) = branch.unique_commits {
            bytes.extend_from_slice(&count.to_be_bytes());
        }
        bytes.push(u8::from(branch.deletable));
    }
}

fn decode_removal_facts(
    reader: &mut PayloadReader<'_>,
) -> Result<WorktreeRemovalFacts, ProtocolError> {
    let uncommitted = match reader.read_u8()? {
        UNCOMMITTED_COUNTED => WorktreeUncommittedFiles::Counted {
            changed: reader.read_u32()?,
            untracked: reader.read_u32()?,
        },
        UNCOMMITTED_MANY => WorktreeUncommittedFiles::Many,
        UNCOMMITTED_UNKNOWN => WorktreeUncommittedFiles::Unknown,
        _ => return Err(ProtocolError::InvalidPayload),
    };
    let branch = if read_bool(reader)? {
        let name = read_reference(reader)?;
        let tip = GitObjectId::new(read_text(reader)?)?;
        let target = if read_bool(reader)? {
            Some(read_reference(reader)?)
        } else {
            None
        };
        let merged = read_bool(reader)?;
        let unique_commits = if read_bool(reader)? {
            Some(reader.read_u32()?)
        } else {
            None
        };
        Some(WorktreeRemovalBranch {
            name,
            tip,
            target,
            merged,
            unique_commits,
            deletable: read_bool(reader)?,
        })
    } else {
        None
    };
    Ok(WorktreeRemovalFacts {
        uncommitted,
        branch,
    })
}

pub(super) fn decode_result(bytes: &[u8]) -> Result<WorktreeJobResult, ProtocolError> {
    let mut reader = PayloadReader::after_kind(bytes, RESULT_KIND)?;
    let operation_id = OperationId::from_bytes(reader.read_array()?)?;
    let action = reader.read_u8()?;
    let job_id = OperationId::from_bytes(reader.read_array()?)?;
    let outcome = match action {
        ACTION_START => WorktreeJobOutcome::Start(match reader.read_u8()? {
            START_ACCEPTED => WorktreeJobStartOutcome::Accepted,
            START_BUSY => WorktreeJobStartOutcome::Busy,
            START_INVALID_DIRECTORY => WorktreeJobStartOutcome::InvalidDirectory,
            START_SPAWN_THREAD_FAILED => WorktreeJobStartOutcome::SpawnThreadFailed,
            START_DEAD => WorktreeJobStartOutcome::Dead,
            START_UNSUPPORTED => WorktreeJobStartOutcome::Unsupported,
            REJECTED_FENCING => WorktreeJobStartOutcome::RejectedFencing,
            _ => return Err(ProtocolError::InvalidPayload),
        }),
        ACTION_POLL => WorktreeJobOutcome::Poll(decode_poll_outcome(&mut reader)?),
        ACTION_CANCEL => WorktreeJobOutcome::Cancel(match reader.read_u8()? {
            CANCEL_REGISTERED => WorktreeJobCancelOutcome::Registered,
            CANCEL_ALREADY_TERMINAL => WorktreeJobCancelOutcome::AlreadyTerminal,
            POLL_UNKNOWN => WorktreeJobCancelOutcome::Unknown,
            POLL_PHYSICAL_UNKNOWN => WorktreeJobCancelOutcome::PhysicalUnknown,
            REJECTED_FENCING => WorktreeJobCancelOutcome::RejectedFencing,
            _ => return Err(ProtocolError::InvalidPayload),
        }),
        _ => return Err(ProtocolError::InvalidPayload),
    };
    reader.finish()?;
    Ok(WorktreeJobResult {
        operation_id,
        job_id,
        outcome,
    })
}

fn decode_poll_outcome(
    reader: &mut PayloadReader<'_>,
) -> Result<WorktreeJobPollOutcome, ProtocolError> {
    let outcome = match reader.read_u8()? {
        POLL_PENDING => WorktreeJobPollOutcome::Pending,
        POLL_SOURCE_COMPLETED => {
            let common_dir = read_field(reader)?.to_vec();
            let source_checkout = read_field(reader)?.to_vec();
            let listing = read_field(reader)?.to_vec();
            let stderr = read_field(reader)?.to_vec();
            WorktreeJobPollOutcome::source_completed(common_dir, source_checkout, listing, stderr)?
        }
        POLL_STATUS_COMPLETED => {
            let status = read_field(reader)?.to_vec();
            let stderr = read_field(reader)?.to_vec();
            WorktreeJobPollOutcome::status_completed(status, stderr)?
        }
        POLL_STATUS_WITH_CHANGES_COMPLETED => {
            let status = read_field(reader)?.to_vec();
            let stderr = read_field(reader)?.to_vec();
            let changes = read_changes(reader)?;
            WorktreeJobPollOutcome::status_with_changes_completed(status, stderr, changes)?
        }
        POLL_FOLDER_STATUS_COMPLETED => {
            let members = (0..reader.read_u8()?)
                .map(|_| {
                    Ok(WorktreeMemberStatus {
                        folder: read_text(reader)?.to_owned(),
                        status: read_field(reader)?.to_vec(),
                        changes: read_changes(reader)?,
                    })
                })
                .collect::<Result<Vec<_>, ProtocolError>>()?;
            WorktreeJobPollOutcome::folder_status_completed(members)?
        }
        POLL_SURVEY_PART => WorktreeJobPollOutcome::SurveyPart {
            total: reader.read_u32()?,
            part: read_field(reader)?.to_vec(),
        },
        POLL_REMOVAL_FACTS_COMPLETED => {
            WorktreeJobPollOutcome::RemovalFactsCompleted(decode_removal_facts(reader)?)
        }
        POLL_COMPLETED => {
            let common_dir = read_field(reader)?.to_vec();
            let listing = read_field(reader)?.to_vec();
            let stderr = read_field(reader)?.to_vec();
            WorktreeJobPollOutcome::completed(common_dir, listing, stderr)?
        }
        POLL_GIT_FAILED => {
            let stage = WorktreeJobStage::from_code(reader.read_u8()?)?;
            let status = match reader.read_u8()? {
                0 => None,
                1 => Some(reader.read_i32()?),
                _ => return Err(ProtocolError::InvalidPayload),
            };
            let stderr = read_field(reader)?.to_vec();
            WorktreeJobPollOutcome::git_failed(stage, status, stderr)?
        }
        POLL_SPAWN_UNAVAILABLE => WorktreeJobPollOutcome::SpawnUnavailable {
            stage: WorktreeJobStage::from_code(reader.read_u8()?)?,
        },
        POLL_SPAWN_FAILED => WorktreeJobPollOutcome::SpawnFailed {
            stage: WorktreeJobStage::from_code(reader.read_u8()?)?,
        },
        POLL_TOO_LARGE => WorktreeJobPollOutcome::TooLarge {
            stage: decode_optional_stage(reader)?,
        },
        POLL_TIMEOUT => WorktreeJobPollOutcome::Timeout,
        POLL_CANCELLED => WorktreeJobPollOutcome::Cancelled,
        POLL_OWNER_IO => WorktreeJobPollOutcome::OwnerIo {
            stage: decode_optional_stage(reader)?,
        },
        POLL_UNKNOWN => WorktreeJobPollOutcome::Unknown,
        POLL_PHYSICAL_UNKNOWN => WorktreeJobPollOutcome::PhysicalUnknown,
        REJECTED_FENCING => WorktreeJobPollOutcome::RejectedFencing,
        _ => return Err(ProtocolError::InvalidPayload),
    };
    Ok(outcome)
}

fn write_changes(bytes: &mut Vec<u8>, changes: Option<&WorktreeLineChanges>) {
    bytes.push(u8::from(changes.is_some()));
    if let Some(changes) = changes {
        bytes.extend_from_slice(&changes.added.to_be_bytes());
        bytes.extend_from_slice(&changes.removed.to_be_bytes());
    }
}

fn read_changes(
    reader: &mut PayloadReader<'_>,
) -> Result<Option<WorktreeLineChanges>, ProtocolError> {
    Ok(if read_bool(reader)? {
        Some(WorktreeLineChanges {
            added: reader.read_u32()?,
            removed: reader.read_u32()?,
        })
    } else {
        None
    })
}

fn decode_optional_stage(
    reader: &mut PayloadReader<'_>,
) -> Result<Option<WorktreeJobStage>, ProtocolError> {
    match reader.read_u8()? {
        0 => Ok(None),
        code => WorktreeJobStage::from_code(code).map(Some),
    }
}

pub(super) fn read_field<'a>(reader: &mut PayloadReader<'a>) -> Result<&'a [u8], ProtocolError> {
    let length = usize::from(reader.read_u16()?);
    reader.read_slice(length)
}

pub(super) fn write_field(bytes: &mut Vec<u8>, value: &[u8]) {
    bytes.extend_from_slice(
        &u16::try_from(value.len())
            .expect("checked field bound")
            .to_be_bytes(),
    );
    bytes.extend_from_slice(value);
}

pub(super) fn read_text<'a>(reader: &mut PayloadReader<'a>) -> Result<&'a str, ProtocolError> {
    std::str::from_utf8(read_field(reader)?).map_err(|_| ProtocolError::InvalidPayload)
}

pub(super) fn read_reference(
    reader: &mut PayloadReader<'_>,
) -> Result<GitReference, ProtocolError> {
    GitReference::new(read_text(reader)?)
}

pub(super) fn read_bool(reader: &mut PayloadReader<'_>) -> Result<bool, ProtocolError> {
    match reader.read_u8()? {
        0 => Ok(false),
        1 => Ok(true),
        _ => Err(ProtocolError::InvalidPayload),
    }
}

pub(super) fn write_optional(bytes: &mut Vec<u8>, value: Option<&GitReference>) {
    bytes.push(u8::from(value.is_some()));
    if let Some(value) = value {
        write_field(bytes, value.as_str().as_bytes());
    }
}

pub(super) fn read_optional(
    reader: &mut PayloadReader<'_>,
) -> Result<Option<GitReference>, ProtocolError> {
    read_bool(reader)?
        .then(|| read_reference(reader))
        .transpose()
}

pub(super) fn read_path(reader: &mut PayloadReader<'_>) -> Result<AbsoluteCwd, ProtocolError> {
    AbsoluteCwd::new(read_text(reader)?)
}

fn write_scope(bytes: &mut Vec<u8>, scope: &WorktreeSurveyScope) {
    bytes.push(u8::from(scope.trust_repository));
    write_optional(bytes, scope.like.as_ref());
    write_optional(bytes, scope.base.as_ref());
    bytes.push(u8::try_from(scope.own.len()).expect("checked number of own folders"));
    bytes.extend(
        u16::try_from(scope.others.len())
            .expect("folders that fit one request")
            .to_be_bytes(),
    );
    for folder in scope.own.iter().chain(&scope.others) {
        write_field(bytes, folder.as_str().as_bytes());
    }
}

fn read_scope(reader: &mut PayloadReader<'_>) -> Result<WorktreeSurveyScope, ProtocolError> {
    let trust_repository = read_bool(reader)?;
    let like = read_optional(reader)?;
    let base = read_optional(reader)?;
    let own = usize::from(reader.read_u8()?);
    let others = usize::from(reader.read_u16()?);
    let mut folders = |count: usize| {
        (0..count)
            .map(|_| read_path(reader))
            .collect::<Result<Vec<_>, _>>()
    };
    let (own, others) = (folders(own)?, folders(others)?);
    let asked = others.len();
    let scope = WorktreeSurveyScope::new(own, others, like, base, trust_repository)?;
    if scope.others.len() == asked {
        Ok(scope)
    } else {
        Err(ProtocolError::InvalidPayload)
    }
}
