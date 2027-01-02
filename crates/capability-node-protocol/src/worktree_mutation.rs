//! Defines checked Git mutation operands and retained-job receipts with explicit effect and
//! failure distinctions. It performs no repository mutation and does not turn an unknown
//! outcome into permission to retry.

use crate::{AbsoluteCwd, OperationId, ProtocolError, WorkerGeneration, WorkerId};

pub const MAXIMUM_WORKTREE_MUTATION_FIELDS_BYTES: usize = 7936;
pub const MAXIMUM_GIT_REFERENCE_BYTES: usize = 1024;
pub const MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES: usize = 2048;
pub const MAXIMUM_WORKTREE_IN_USE_PATH_BYTES: usize = 1024;
/// The most jobs that a Worker runs at once; it answers another `Start` with `Busy`. A removal can
/// take minutes, which must not hold up the next one or a new worktree.
pub const MAXIMUM_RUNNING_WORKTREE_MUTATIONS: usize = 4;
pub const MAXIMUM_WORKTREE_IN_USE_PROGRAM_BYTES: usize = 256;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GitReference(String);

impl GitReference {
    /// Lexical argv safety only. Git owns branch and revision syntax validation.
    pub fn new(value: &str) -> Result<Self, ProtocolError> {
        if value.is_empty()
            || value.len() > MAXIMUM_GIT_REFERENCE_BYTES
            || value.starts_with('-')
            || value.bytes().any(|byte| byte.is_ascii_control())
        {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A commit's full object name: 40 lowercase hexadecimal digits for SHA-1, 64 for SHA-256.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GitObjectId(String);

impl GitObjectId {
    pub fn new(value: &str) -> Result<Self, ProtocolError> {
        if !matches!(value.len(), 40 | 64)
            || !value
                .bytes()
                .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
        {
            return Err(ProtocolError::InvalidPayload);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// The branch a removal also deletes once its checkout is gone, while the branch still names
/// `tip`, the commit the person saw when they chose it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeBranchDeletion {
    pub branch: GitReference,
    pub tip: GitObjectId,
}

/// What became of the branch a removal was asked to delete. The checkout is removed in every case.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeBranchDeletionOutcome {
    Deleted,
    /// The branch named another commit than the requested tip, so it was kept.
    Moved,
    /// Git refused to delete it, and the branch is kept; `diagnostics` is Git's bounded stderr.
    Failed {
        diagnostics: Vec<u8>,
    },
    /// Whether the branch was deleted could not be proven.
    Unknown,
}

impl WorktreeBranchDeletionOutcome {
    pub fn failed(diagnostics: Vec<u8>) -> Result<Self, ProtocolError> {
        if diagnostics.len() > MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES {
            return Err(ProtocolError::PayloadTooLarge {
                actual: diagnostics.len(),
                maximum: MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES,
            });
        }
        Ok(Self::Failed { diagnostics })
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeCheckoutSelector {
    Path(AbsoluteCwd),
    Branch(GitReference),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeMutation {
    /// Read the actual non-bare source checkout, including a source subdirectory.
    InspectSource,
    Create {
        path: AbsoluteCwd,
        branch: GitReference,
        base: GitReference,
        /// Start the branch at `HEAD` in a repository that lacks `base`, instead of failing: for
        /// a base that serves every repository rather than this one.
        base_optional: bool,
        /// An earlier attempt may have got this far already: take the checkout of `branch` at
        /// `path` for this create's own instead of failing because it exists.
        repeated: bool,
        /// Where the repository lacks `branch` but a remote has it, take that one, which the new
        /// branch then follows, instead of starting one at `base`.
        follow_remote: bool,
    },
    /// Read what a `Create` with the same operands would do, and refuse what it would fail on.
    InspectCreate {
        path: AbsoluteCwd,
        branch: GitReference,
        base: GitReference,
        base_optional: bool,
        follow_remote: bool,
    },
    Open(WorktreeCheckoutSelector),
    InspectRemove {
        path: AbsoluteCwd,
    },
    Remove {
        path: AbsoluteCwd,
        expected_common_directory: AbsoluteCwd,
        force: bool,
        /// The branch to delete after the checkout, if any.
        delete_branch: Option<WorktreeBranchDeletion>,
        /// Also delete the folder that held the checkout, once nothing is left in it.
        with_holder: bool,
    },
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeMutationIntent {
    source: AbsoluteCwd,
    trust_repository: bool,
    mutation: WorktreeMutation,
}

impl WorktreeMutationIntent {
    pub fn new(
        source: AbsoluteCwd,
        trust_repository: bool,
        mutation: WorktreeMutation,
    ) -> Result<Self, ProtocolError> {
        let fields = source.as_str().len()
            + match &mutation {
                WorktreeMutation::InspectSource => 0,
                WorktreeMutation::Create {
                    path, branch, base, ..
                }
                | WorktreeMutation::InspectCreate {
                    path, branch, base, ..
                } => path.as_str().len() + branch.as_str().len() + base.as_str().len(),
                WorktreeMutation::Open(WorktreeCheckoutSelector::Path(path))
                | WorktreeMutation::InspectRemove { path } => path.as_str().len(),
                WorktreeMutation::Open(WorktreeCheckoutSelector::Branch(branch)) => {
                    branch.as_str().len()
                }
                WorktreeMutation::Remove {
                    path,
                    expected_common_directory,
                    delete_branch,
                    ..
                } => {
                    path.as_str().len()
                        + expected_common_directory.as_str().len()
                        + delete_branch.as_ref().map_or(0, |deletion| {
                            deletion.branch.as_str().len() + deletion.tip.as_str().len()
                        })
                }
            };
        check_fields(fields)?;
        Ok(Self {
            source,
            trust_repository,
            mutation,
        })
    }

    #[must_use]
    pub const fn source(&self) -> &AbsoluteCwd {
        &self.source
    }

    #[must_use]
    pub const fn trust_repository(&self) -> bool {
        self.trust_repository
    }

    #[must_use]
    pub const fn mutation(&self) -> &WorktreeMutation {
        &self.mutation
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeCheckout {
    repository_root: AbsoluteCwd,
    common_directory: AbsoluteCwd,
    path: AbsoluteCwd,
    branch: Option<GitReference>,
    dirty: bool,
}

impl WorktreeCheckout {
    pub fn new(
        repository_root: AbsoluteCwd,
        common_directory: AbsoluteCwd,
        path: AbsoluteCwd,
        branch: Option<GitReference>,
        dirty: bool,
    ) -> Result<Self, ProtocolError> {
        check_fields(
            repository_root.as_str().len()
                + common_directory.as_str().len()
                + path.as_str().len()
                + branch.as_ref().map_or(0, |value| value.as_str().len()),
        )?;
        Ok(Self {
            repository_root,
            common_directory,
            path,
            branch,
            dirty,
        })
    }

    #[must_use]
    pub const fn repository_root(&self) -> &AbsoluteCwd {
        &self.repository_root
    }

    #[must_use]
    pub const fn common_directory(&self) -> &AbsoluteCwd {
        &self.common_directory
    }

    #[must_use]
    pub const fn path(&self) -> &AbsoluteCwd {
        &self.path
    }

    #[must_use]
    pub const fn branch(&self) -> Option<&GitReference> {
        self.branch.as_ref()
    }

    #[must_use]
    pub const fn dirty(&self) -> bool {
        self.dirty
    }
}

fn check_fields(actual: usize) -> Result<(), ProtocolError> {
    if actual > MAXIMUM_WORKTREE_MUTATION_FIELDS_BYTES {
        return Err(ProtocolError::PayloadTooLarge {
            actual,
            maximum: MAXIMUM_WORKTREE_MUTATION_FIELDS_BYTES,
        });
    }
    Ok(())
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeMutationStage {
    Probe,
    Select,
    CheckBranch,
    DirtyCheck,
    Mutate,
    Verify,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeMutationEffect {
    None,
    MayHaveChanged,
}

/// What another program keeps open in a checkout, so the system does not let it be deleted.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeEntryInUse {
    path: Option<String>,
    program: Option<String>,
}

impl WorktreeEntryInUse {
    /// `path` stands below the checkout and has forward slashes; none means the checkout's own
    /// folder. `program` is the file name of the program that keeps it open, where the system
    /// names one.
    pub fn new(path: Option<String>, program: Option<String>) -> Result<Self, ProtocolError> {
        for (value, maximum) in [
            (&path, MAXIMUM_WORKTREE_IN_USE_PATH_BYTES),
            (&program, MAXIMUM_WORKTREE_IN_USE_PROGRAM_BYTES),
        ] {
            let Some(value) = value else { continue };
            if value.is_empty() || value.len() > maximum || value.chars().any(char::is_control) {
                return Err(ProtocolError::InvalidPayload);
            }
        }
        Ok(Self { path, program })
    }

    #[must_use]
    pub fn path(&self) -> Option<&str> {
        self.path.as_deref()
    }

    #[must_use]
    pub fn program(&self) -> Option<&str> {
        self.program.as_deref()
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeMutationError {
    GitFailed(Option<i32>),
    SpawnUnavailable,
    SpawnFailed,
    InvalidRepository,
    CheckoutNotFound,
    MainCheckout,
    Dirty,
    InvalidReference,
    TooLarge,
    Timeout,
    Cancelled,
    Io,
    RepositoryChanged,
    AmbiguousCheckout,
    InUse(WorktreeEntryInUse),
    /// The checkout at this path has the branch, and Git keeps a branch in one at a time.
    BranchCheckedOut(AbsoluteCwd),
    /// Something else is at this path, where the checkout goes.
    FolderTaken(AbsoluteCwd),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeMutationFailure {
    pub stage: WorktreeMutationStage,
    pub effect: WorktreeMutationEffect,
    pub error: WorktreeMutationError,
    diagnostics: Vec<u8>,
}

impl WorktreeMutationFailure {
    pub fn new(
        stage: WorktreeMutationStage,
        effect: WorktreeMutationEffect,
        error: WorktreeMutationError,
        diagnostics: Vec<u8>,
    ) -> Result<Self, ProtocolError> {
        if diagnostics.len() > MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES {
            return Err(ProtocolError::PayloadTooLarge {
                actual: diagnostics.len(),
                maximum: MAXIMUM_WORKTREE_DIAGNOSTIC_BYTES,
            });
        }
        Ok(Self {
            stage,
            effect,
            error,
            diagnostics,
        })
    }

    #[must_use]
    pub fn diagnostics(&self) -> &[u8] {
        &self.diagnostics
    }
}

/// Where the branch of a create comes from.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeBranchOrigin {
    /// The repository has it.
    Local,
    /// Only a remote has it.
    Remote,
    /// It starts at the base.
    New,
}

/// What a create would do.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeCreateFacts {
    pub repository_root: AbsoluteCwd,
    pub common_directory: AbsoluteCwd,
    /// The checkout of the branch is at the path already.
    pub present: bool,
    pub origin: WorktreeBranchOrigin,
    /// The commit the branch names, or would.
    pub tip: GitObjectId,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeMutationCompletion {
    Checkout(WorktreeCheckout),
    CreateInspected(WorktreeCreateFacts),
    /// The removed checkout, and what became of its branch when the removal was asked to delete it.
    Removed {
        path: AbsoluteCwd,
        branch: Option<WorktreeBranchDeletionOutcome>,
        /// Something else is in the folder that held the checkout, which the removal was asked to
        /// delete too, so it was kept.
        holder_kept: bool,
    },
    Failed(WorktreeMutationFailure),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeMutationJobAction {
    Start(WorktreeMutationIntent),
    Poll { job_id: OperationId },
    Cancel { job_id: OperationId },
}
impl WorktreeMutationJobAction {
    /// Admits this mutation action's response class; callers validate operation and job identities.
    #[must_use]
    pub fn admits(&self, outcome: &WorktreeMutationOutcome) -> bool {
        match self {
            Self::Start(_) => matches!(outcome, WorktreeMutationOutcome::Start(_)),
            Self::Poll { .. } => matches!(outcome, WorktreeMutationOutcome::Poll(_)),
            Self::Cancel { .. } => matches!(outcome, WorktreeMutationOutcome::Cancel(_)),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeMutationRequest {
    pub operation_id: OperationId,
    pub worker_id: WorkerId,
    pub worker_generation: WorkerGeneration,
    pub action: WorktreeMutationJobAction,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeMutationStartOutcome {
    Accepted,
    Existing,
    Busy,
    Conflict,
    Full,
    SpawnFailed,
    PhysicalUnknown,
    Unsupported,
    RejectedFencing,
}

/// The files a running step has written or deleted, of those it will.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorktreeMutationFiles {
    pub done: u32,
    pub total: u32,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeMutationPollOutcome {
    /// Still running; the files are absent while the running step does not count any.
    Pending(Option<WorktreeMutationFiles>),
    Completed(WorktreeMutationCompletion),
    Unknown,
    PhysicalUnknown,
    RejectedFencing,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreeMutationCancelOutcome {
    Registered,
    AlreadyTerminal,
    Unknown,
    PhysicalUnknown,
    RejectedFencing,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorktreeMutationOutcome {
    Start(WorktreeMutationStartOutcome),
    Poll(WorktreeMutationPollOutcome),
    Cancel(WorktreeMutationCancelOutcome),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeMutationResult {
    pub operation_id: OperationId,
    pub job_id: OperationId,
    pub outcome: WorktreeMutationOutcome,
}
