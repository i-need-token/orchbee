//! Defines bounded operands and correlated start, poll, status, and cancellation outcomes for
//! retained worktree read jobs. It represents job progress without running Git, retaining a
//! process, or settling cancellation.

use crate::{
    GitObjectId, GitReference, OperationId, ProtocolError, WorkerGeneration, WorkerId,
    WorktreeSurveyScope,
};

/// Byte bound on the Start action's directory operand: one absolute local-platform
/// path, nonempty and NUL-free.
pub const MAXIMUM_WORKTREE_JOB_DIRECTORY_BYTES: usize = 4096;

/// Conservative policy bound on the summed variable byte fields of one
/// kind-16 result. The tightest arm's arithmetic ceiling is 8149; 7936 keeps
/// every arm below the 8192-byte frame payload with declared headroom.
pub const MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES: usize = 7936;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeJobStage {
    Probe,
    List,
}

impl WorktreeJobStage {
    pub(crate) const fn code(self) -> u8 {
        match self {
            Self::Probe => 1,
            Self::List => 2,
        }
    }

    pub(crate) fn from_code(code: u8) -> Result<Self, ProtocolError> {
        match code {
            1 => Ok(Self::Probe),
            2 => Ok(Self::List),
            _ => Err(ProtocolError::InvalidPayload),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeJobAction {
    /// Observe a registered directory, or discover a Windows source with an explicit trust policy.
    Start {
        directory: Vec<u8>,
        trust_repository: Option<bool>,
    },
    /// Windows read-only branch/upstream observation; no repository trust expansion.
    StartStatus {
        directory: Vec<u8>,
    },
    /// `StartStatus` that also counts the lines the checkout's uncommitted changes add and remove.
    /// A Worker that predates it answers the frame as unreadable and does nothing.
    StartStatusWithChanges {
        directory: Vec<u8>,
    },
    /// Reads what removing the checkout at `directory` would discard: its uncommitted files, and
    /// whether its branch's commits are already in the branch they merge into, the repository's
    /// configured `base` considered first. `repository`, any folder of the checkout's repository,
    /// is where Git is asked when a checkout that lost its `.git` or its folder cannot say which
    /// repository it belongs to. A Worker that predates it answers the frame as unreadable and does
    /// nothing.
    StartRemovalFacts {
        directory: Vec<u8>,
        repository: Option<Vec<u8>>,
        base: Option<GitReference>,
    },
    /// `StartStatusWithChanges`, or `StartStatus` unless `counted`, of each of the worktrees that
    /// `folder` holds one level below it, where it is in no repository itself and the checkouts it
    /// holds are all linked ones, and of `directory` otherwise. A Worker that predates it answers
    /// the frame as unreadable and does nothing.
    StartFolderStatus {
        folder: Vec<u8>,
        directory: Vec<u8>,
        counted: bool,
    },
    /// Finds the repositories that folders stand in, or hold one level below them where they are in
    /// none. A Worker that predates it answers the frame as unreadable and does nothing.
    StartSurvey(WorktreeSurveyScope),
    Poll {
        job_id: OperationId,
    },
    /// `Poll` for the part of a finished survey that begins at `offset`.
    PollPart {
        job_id: OperationId,
        offset: u32,
    },
    Cancel {
        job_id: OperationId,
    },
}

impl WorktreeJobAction {
    /// Admits this job action's response class; callers validate operation and job identities.
    #[must_use]
    pub fn admits(&self, outcome: &WorktreeJobOutcome) -> bool {
        match self {
            Self::Start { .. }
            | Self::StartStatus { .. }
            | Self::StartStatusWithChanges { .. }
            | Self::StartRemovalFacts { .. }
            | Self::StartFolderStatus { .. }
            | Self::StartSurvey(_) => matches!(outcome, WorktreeJobOutcome::Start(_)),
            Self::Poll { .. } | Self::PollPart { .. } => {
                matches!(outcome, WorktreeJobOutcome::Poll(_))
            }
            Self::Cancel { .. } => matches!(outcome, WorktreeJobOutcome::Cancel(_)),
        }
    }

    pub fn start_status(directory: Vec<u8>) -> Result<Self, ProtocolError> {
        Self::start(directory.clone(), None)?;
        Ok(Self::StartStatus { directory })
    }

    pub fn start_status_with_changes(directory: Vec<u8>) -> Result<Self, ProtocolError> {
        Self::start(directory.clone(), None)?;
        Ok(Self::StartStatusWithChanges { directory })
    }

    pub fn start_removal_facts(
        directory: Vec<u8>,
        repository: Option<Vec<u8>>,
        base: Option<GitReference>,
    ) -> Result<Self, ProtocolError> {
        for path in std::iter::once(&directory).chain(&repository) {
            Self::start(path.clone(), None)?;
        }
        Ok(Self::StartRemovalFacts {
            directory,
            repository,
            base,
        })
    }

    pub fn start_folder_status(
        folder: Vec<u8>,
        directory: Vec<u8>,
        counted: bool,
    ) -> Result<Self, ProtocolError> {
        check_fields(folder.len() + directory.len())?;
        for path in [&folder, &directory] {
            Self::start(path.clone(), None)?;
        }
        Ok(Self::StartFolderStatus {
            folder,
            directory,
            counted,
        })
    }

    /// The directory must be an absolute, nonempty, NUL-free byte path before
    /// any request is constructed.
    pub fn start(
        directory: Vec<u8>,
        trust_repository: Option<bool>,
    ) -> Result<Self, ProtocolError> {
        if directory.is_empty()
            || directory.len() > MAXIMUM_WORKTREE_JOB_DIRECTORY_BYTES
            || !crate::terminal_launch::is_absolute_path(&directory)
            || directory.contains(&0)
        {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self::Start {
            directory,
            trust_repository,
        })
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeJobActionKind {
    Start,
    Poll,
    Cancel,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeJobRequest {
    pub operation_id: OperationId,
    pub worker_id: WorkerId,
    pub worker_generation: WorkerGeneration,
    pub action: WorktreeJobAction,
}

/// Per-action outcome vocabularies are closed; a tag only ever appears inside
/// its own action's result, never ambiguously across actions.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeJobStartOutcome {
    Accepted,
    Busy,
    InvalidDirectory,
    /// The owner thread could not be spawned; no child ever existed.
    SpawnThreadFailed,
    Unsupported,
    /// The slot is permanently occupied by an uncertain cleanup tombstone.
    Dead,
    RejectedFencing,
}

/// The lines a checkout's uncommitted changes add and remove.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorktreeLineChanges {
    pub added: u32,
    pub removed: u32,
}

/// A checkout's uncommitted files, as `git status` lists them.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeUncommittedFiles {
    /// Both zero for a checkout that matches its last commit.
    Counted {
        /// Tracked files with staged or unstaged changes, conflicted files included.
        changed: u32,
        /// Files Git neither tracks nor ignores.
        untracked: u32,
    },
    /// More files than one read holds: the checkout has uncommitted files.
    Many,
    /// Git could not list them, or not in time.
    Unknown,
}

/// The branch a checkout has checked out, and what deleting it would discard.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeRemovalBranch {
    pub name: GitReference,
    /// The commit the branch names.
    pub tip: GitObjectId,
    /// The branch its commits are compared with, as Git abbreviates it (`main`, `origin/main`);
    /// `None` when the repository has none of the candidates.
    pub target: Option<GitReference>,
    /// The target or its upstream already holds the branch's work: the tip is their ancestor, or
    /// merging it would change nothing, as after a squash or rebase merge.
    pub merged: bool,
    /// Commits no other branch, remote-tracking branch or tag reaches, which deleting the branch
    /// leaves unreachable; `None` when Git could not count them.
    pub unique_commits: Option<u32>,
    /// Whether the branch may be deleted with its checkout: it is neither the target's branch nor
    /// the remote's default branch, and no other checkout has it checked out.
    pub deletable: bool,
}

/// What removing a checkout would discard.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeRemovalFacts {
    pub uncommitted: WorktreeUncommittedFiles,
    /// `None` for a detached checkout or a branch without a commit.
    pub branch: Option<WorktreeRemovalBranch>,
}

/// The status of one of the worktrees a folder holds.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeMemberStatus {
    /// The name of its folder in the one that holds it.
    pub folder: String,
    /// The branch headers `git status` prints, empty where Git gave none.
    pub status: Vec<u8>,
    pub changes: Option<WorktreeLineChanges>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeJobPollOutcome {
    Pending,
    StatusCompleted {
        status: Vec<u8>,
        stderr: Vec<u8>,
    },
    /// `StatusCompleted` for a `StartStatusWithChanges` job; `changes` is `None` when the Worker
    /// could not count them, such as when a count overran its bounds.
    StatusWithChangesCompleted {
        status: Vec<u8>,
        stderr: Vec<u8>,
        changes: Option<WorktreeLineChanges>,
    },
    /// The facts of a `StartRemovalFacts` job.
    RemovalFactsCompleted(WorktreeRemovalFacts),
    /// The worktrees that the folder of a `StartFolderStatus` job holds, by name.
    FolderStatusCompleted(Vec<WorktreeMemberStatus>),
    /// A part of the `total` bytes that `WorktreeSurvey::decode` reads, from the offset asked for;
    /// empty at their end.
    SurveyPart {
        total: u32,
        part: Vec<u8>,
    },
    SourceCompleted {
        common_dir: Vec<u8>,
        source_checkout: Vec<u8>,
        listing: Vec<u8>,
        stderr: Vec<u8>,
    },
    Completed {
        common_dir: Vec<u8>,
        listing: Vec<u8>,
        stderr: Vec<u8>,
    },
    GitFailed {
        stage: WorktreeJobStage,
        status: Option<i32>,
        stderr: Vec<u8>,
    },
    SpawnUnavailable {
        stage: WorktreeJobStage,
    },
    SpawnFailed {
        stage: WorktreeJobStage,
    },
    /// `None` when the wire serialization budget itself overflowed; the
    /// backend's own output bounds carry `Some(stage)`.
    TooLarge {
        stage: Option<WorktreeJobStage>,
    },
    Timeout,
    Cancelled,
    OwnerIo {
        stage: Option<WorktreeJobStage>,
    },
    Unknown,
    PhysicalUnknown,
    RejectedFencing,
}

impl WorktreeJobPollOutcome {
    pub fn status_completed(status: Vec<u8>, stderr: Vec<u8>) -> Result<Self, ProtocolError> {
        check_fields(status.len() + stderr.len())?;
        Ok(Self::StatusCompleted { status, stderr })
    }

    pub fn status_with_changes_completed(
        status: Vec<u8>,
        stderr: Vec<u8>,
        changes: Option<WorktreeLineChanges>,
    ) -> Result<Self, ProtocolError> {
        check_fields(status.len() + stderr.len())?;
        Ok(Self::StatusWithChangesCompleted {
            status,
            stderr,
            changes,
        })
    }

    pub fn folder_status_completed(
        members: Vec<WorktreeMemberStatus>,
    ) -> Result<Self, ProtocolError> {
        // Each field's length and each count stand beside the text.
        check_fields(
            members
                .iter()
                .map(|member| member.folder.len() + member.status.len() + 16)
                .sum(),
        )?;
        Ok(Self::FolderStatusCompleted(members))
    }

    /// The part of `survey`, the bytes of an encoded survey, that begins at `offset`.
    #[must_use]
    pub fn survey_part(survey: &[u8], offset: u32) -> Self {
        let rest = usize::try_from(offset)
            .ok()
            .and_then(|offset| survey.get(offset..))
            .unwrap_or_default();
        Self::SurveyPart {
            total: u32::try_from(survey.len()).unwrap_or(u32::MAX),
            part: rest[..rest.len().min(MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES)].to_vec(),
        }
    }

    pub fn source_completed(
        common_dir: Vec<u8>,
        source_checkout: Vec<u8>,
        listing: Vec<u8>,
        stderr: Vec<u8>,
    ) -> Result<Self, ProtocolError> {
        check_fields(common_dir.len() + source_checkout.len() + listing.len() + stderr.len())?;
        Ok(Self::SourceCompleted {
            common_dir,
            source_checkout,
            listing,
            stderr,
        })
    }

    /// Construct a completed outcome only when the summed byte fields fit the
    /// wire budget; the caller emits `TooLarge { stage: None }` on overflow.
    pub fn completed(
        common_dir: Vec<u8>,
        listing: Vec<u8>,
        stderr: Vec<u8>,
    ) -> Result<Self, ProtocolError> {
        check_fields(common_dir.len() + listing.len() + stderr.len())?;
        Ok(Self::Completed {
            common_dir,
            listing,
            stderr,
        })
    }

    pub fn git_failed(
        stage: WorktreeJobStage,
        status: Option<i32>,
        stderr: Vec<u8>,
    ) -> Result<Self, ProtocolError> {
        check_fields(stderr.len())?;
        Ok(Self::GitFailed {
            stage,
            status,
            stderr,
        })
    }
}

fn check_fields(bytes: usize) -> Result<(), ProtocolError> {
    if bytes > MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES {
        return Err(ProtocolError::PayloadTooLarge {
            actual: bytes,
            maximum: MAXIMUM_WORKTREE_JOB_RESULT_FIELDS_BYTES,
        });
    }
    Ok(())
}

/// `AlreadyTerminal` is summary-only: the terminal outcome stays re-readable
/// through Poll until the receipt expires.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeJobCancelOutcome {
    Registered,
    AlreadyTerminal,
    Unknown,
    PhysicalUnknown,
    RejectedFencing,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeJobResult {
    pub operation_id: OperationId,
    pub job_id: OperationId,
    pub outcome: WorktreeJobOutcome,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeJobOutcome {
    Start(WorktreeJobStartOutcome),
    Poll(WorktreeJobPollOutcome),
    Cancel(WorktreeJobCancelOutcome),
}

impl WorktreeJobOutcome {
    pub(crate) const fn action_kind(&self) -> WorktreeJobActionKind {
        match self {
            Self::Start(_) => WorktreeJobActionKind::Start,
            Self::Poll(_) => WorktreeJobActionKind::Poll,
            Self::Cancel(_) => WorktreeJobActionKind::Cancel,
        }
    }
}
