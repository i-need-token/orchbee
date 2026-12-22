//! Bounded native Worktree operation requests and independently observable partial outcomes.
use super::json_fields::{deserialize_i32 as deserialize_status, deserialize_nullable};
use crate::{
    AgentStartSelector, ContractError, ProtocolVersion, SessionId, WorkbenchDirectoryPath,
    WorkbenchLabel, WorkbenchProjectId, WorkbenchRequestId, WorkbenchTerminalGeometry,
    WorkbenchTerminalOutcome, WorkbenchWorkspaceId,
};
use serde::{Deserialize, Deserializer, Serialize, de};

pub const MAXIMUM_ENCODED_WORKTREE_OPERATION_BYTES: usize = 384 * 1024;
pub const MAXIMUM_WORKTREE_OPERATION_ATTEMPTS: u32 = 64;
/// The longest path below a checkout that `WorktreeOperationFailure::FileInUse` names, in UTF-8
/// bytes.
pub const MAXIMUM_WORKTREE_FILE_IN_USE_PATH_BYTES: usize = 1024;
/// The longest program name that `WorktreeOperationFailure::FileInUse` carries, in UTF-8 bytes.
pub const MAXIMUM_WORKTREE_FILE_IN_USE_PROGRAM_BYTES: usize = 256;

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct WorktreeReference(String);
impl WorktreeReference {
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if value.is_empty()
            || value.len() > 1024
            || value.starts_with('-')
            || value.bytes().any(|byte| byte.is_ascii_control())
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
impl<'de> Deserialize<'de> for WorktreeReference {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

/// A commit's full object name: 40 lowercase hexadecimal digits for SHA-1, 64 for SHA-256.
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct WorktreeCommit(String);
impl WorktreeCommit {
    pub fn parse(value: &str) -> Result<Self, ContractError> {
        if !matches!(value.len(), 40 | 64)
            || !value
                .bytes()
                .all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'))
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(Self(value.to_owned()))
    }
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }
}
impl<'de> Deserialize<'de> for WorktreeCommit {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(deserializer)?).map_err(de::Error::custom)
    }
}

/// The branch a removal also deletes once its checkout is gone, while the branch still names
/// `tip`, the commit the person saw when they chose to delete it. Only the local branch.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeBranchDeletion {
    pub branch: WorktreeReference,
    pub tip: WorktreeCommit,
}

/// What became of the branch a removal was asked to delete; the checkout is removed in every case.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorktreeBranchOutcome {
    Deleted {},
    /// The branch named another commit than the requested tip, so it was kept.
    Moved {},
    /// Git did not delete the branch, which is kept; `diagnostics` holds Git's bounded raw error
    /// output, empty when Git was not asked.
    Failed {
        #[serde(deserialize_with = "deserialize_diagnostics")]
        diagnostics: Vec<u8>,
    },
    /// Whether the branch was deleted could not be proven.
    Unknown {},
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorktreeSource {
    Workspace {
        workspace_id: WorkbenchWorkspaceId,
    },
    /// Git runs in `path`, where the Workspace's first terminal stands, and the Workspace stays
    /// the owner the new or reused Workspace groups alongside.
    WorkspaceDirectory {
        workspace_id: WorkbenchWorkspaceId,
        path: WorkbenchDirectoryPath,
    },
    Directory {
        path: WorkbenchDirectoryPath,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case", deny_unknown_fields)]
pub enum WorktreeSelector {
    Path { path: WorkbenchDirectoryPath },
    Branch { branch: WorktreeReference },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorktreeIntent {
    Create {
        source: WorktreeSource,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        branch: Option<WorktreeReference>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        base: Option<WorktreeReference>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        path: Option<WorkbenchDirectoryPath>,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        label: Option<WorkbenchLabel>,
        geometry: WorkbenchTerminalGeometry,
        trust_repository: bool,
        /// The Agent the new Workspace's first shell runs as its first command, under the same
        /// rule as `LaunchOptions::agent_start`. A reused Workspace launches nothing, so it starts
        /// nothing; the selector never carries command text.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        agent_start: Option<AgentStartSelector>,
        /// What a person chose for that run of the Agent, under the same rule as
        /// `LaunchOptions::agent_choices`; a reused Workspace drops it.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        agent_choices: Option<crate::AgentChoices>,
        /// The person's first message to that Agent, under the same rule as
        /// `LaunchOptions::agent_message`; a reused Workspace drops it.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        agent_message: Option<crate::AgentMessage>,
    },
    Open {
        source: WorktreeSource,
        selector: WorktreeSelector,
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        label: Option<WorkbenchLabel>,
        geometry: WorkbenchTerminalGeometry,
        trust_repository: bool,
    },
    Remove {
        workspace_id: WorkbenchWorkspaceId,
        force: bool,
        trust_repository: bool,
        /// The branch to delete once the checkout is gone. A Client sends it only to a Server
        /// whose handshake answer lists `worktree-branch-removal`.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        delete_branch: Option<WorktreeBranchDeletion>,
        /// A person in a window confirmed leaving those of the Workspace's pages known to ask
        /// before they are left; sent only to a Server that lists `workbench-web-pages`.
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        leave_confirmed: bool,
    },
}
#[allow(
    clippy::large_enum_variant,
    reason = "a worktree start is a rare command moved once from its request into its plan; \
              boxing its intent would only add an allocation to that one move. Not `expect`, as \
              32-bit targets stay under the threshold."
)]
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchWorktreeAction {
    Start {
        operation_id: WorkbenchRequestId,
        /// Explicit destination for Directory sources only; stable Workspace sources derive it at commit.
        #[serde(deserialize_with = "deserialize_nullable")]
        project_id: Option<WorkbenchProjectId>,
        intent: WorktreeIntent,
    },
    Read {
        operation_id: WorkbenchRequestId,
    },
    Resume {
        operation_id: WorkbenchRequestId,
        #[serde(deserialize_with = "deserialize_attempt")]
        expected_attempt: u32,
    },
}
impl WorkbenchWorktreeAction {
    /// Admits the action's receipt, echoed Project, resume attempt and intent-specific progress.
    #[must_use]
    pub fn admits(&self, outcome: &WorkbenchWorktreeOutcome) -> bool {
        use WorkbenchWorktreeOutcome as O;
        use WorktreeOperationPhase as P;
        use WorktreeOperationStatus as S;
        let failed = matches!(
            outcome,
            O::Conflict {} | O::Denied {} | O::Unavailable { .. }
        );
        match self {
            Self::Start {
                project_id, intent, ..
            } => {
                matches!(outcome, O::Available { project_id: actual, status, .. }
                if actual == project_id && match intent {
                    WorktreeIntent::Remove { .. } => matches!(status.as_ref(),
                        S::Removed { .. } | S::Failed { .. })
                        || matches!(status.as_ref(), S::Pending { phase, .. }
                            if matches!(phase, P::InspectingRemove | P::Closing | P::Removing)),
                    WorktreeIntent::Create { .. } | WorktreeIntent::Open { .. } => matches!(status.as_ref(),
                        S::Opened { .. } | S::Failed { .. })
                        || matches!(status.as_ref(), S::Pending { phase, .. }
                            if matches!(phase, P::ObservingSource | P::Creating | P::Opening | P::Attaching)),
                }) || failed
            }
            Self::Read { .. } => matches!(outcome, O::Available { .. } | O::NotFound {}) || failed,
            Self::Resume {
                expected_attempt, ..
            } => {
                matches!(outcome, O::Available { attempt, .. } if expected_attempt.checked_add(1) == Some(*attempt))
                    || matches!(outcome, O::NotFound {})
                    || failed
            }
        }
    }

    #[must_use]
    pub const fn operation_id(&self) -> &WorkbenchRequestId {
        match self {
            Self::Start { operation_id, .. }
            | Self::Read { operation_id }
            | Self::Resume { operation_id, .. } => operation_id,
        }
    }
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchWorktreeRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub action: WorkbenchWorktreeAction,
}
impl WorkbenchWorktreeRequest {
    pub fn validate(&self) -> Result<(), ContractError> {
        if let WorkbenchWorktreeAction::Start {
            project_id: Some(_),
            intent,
            ..
        } = &self.action
            && !matches!(
                intent,
                WorktreeIntent::Create {
                    source: WorktreeSource::Directory { .. },
                    ..
                } | WorktreeIntent::Open {
                    source: WorktreeSource::Directory { .. },
                    ..
                }
            )
        {
            return Err(ContractError::InvalidDocument);
        }
        if let WorkbenchWorktreeAction::Start {
            intent:
                WorktreeIntent::Create {
                    agent_start,
                    agent_choices,
                    agent_message,
                    ..
                },
            ..
        } = &self.action
            && !crate::agent_start_consistent(
                *agent_start,
                agent_choices.as_ref(),
                agent_message.as_ref(),
            )
        {
            return Err(ContractError::InvalidDocument);
        }
        if let WorkbenchWorktreeAction::Resume {
            expected_attempt, ..
        } = self.action
        {
            validate_attempt(expected_attempt)?;
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeCheckoutFacts {
    pub repository_root: WorkbenchDirectoryPath,
    pub common_directory: WorkbenchDirectoryPath,
    pub path: WorkbenchDirectoryPath,
    #[serde(deserialize_with = "deserialize_nullable")]
    pub branch: Option<WorktreeReference>,
    pub dirty: bool,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorktreeWorkspaceDisposition {
    Unassociated {},
    Open {
        workspace_id: WorkbenchWorkspaceId,
    },
    Closing {
        workspace_id: WorkbenchWorkspaceId,
        close_request_id: WorkbenchRequestId,
    },
    Closed {
        workspace_id: WorkbenchWorkspaceId,
        close_request_id: WorkbenchRequestId,
    },
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorktreeGitEffect {
    None,
    MayHaveChanged,
    Changed,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeProgress {
    /// Requested path is retained even when Git changed the checkout but verification failed.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub path: Option<WorkbenchDirectoryPath>,
    #[serde(deserialize_with = "deserialize_nullable")]
    pub checkout: Option<WorktreeCheckoutFacts>,
    pub workspace: WorktreeWorkspaceDisposition,
    pub git_effect: WorktreeGitEffect,
    /// How far writing or deleting the checkout's files has come, present only while an operation
    /// does either and only for a Client that lists `worktree-progress`.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub files: Option<WorktreeFileCount>,
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub restoration: Option<WorktreeShellRestoration>,
}

/// How many of a checkout's files are written or deleted, of how many.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeFileCount {
    #[serde(deserialize_with = "deserialize_file_count")]
    pub done: u32,
    #[serde(deserialize_with = "deserialize_file_count")]
    pub total: u32,
}

/// Aggregate recovery receipt; exact bindings and Create outcomes retain their existing owners.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeShellRestoration {
    #[serde(deserialize_with = "deserialize_shell_count")]
    pub total: u32,
    #[serde(deserialize_with = "deserialize_shell_count")]
    pub attempted: u32,
    #[serde(deserialize_with = "deserialize_shell_count")]
    pub started: u32,
    #[serde(deserialize_with = "deserialize_shell_count")]
    pub failed: u32,
    #[serde(deserialize_with = "deserialize_shell_count")]
    pub unknown: u32,
    #[serde(deserialize_with = "deserialize_nullable")]
    pub failure: Option<WorktreeOperationFailure>,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorktreeOperationPhase {
    ObservingSource,
    Creating,
    Opening,
    Attaching,
    InspectingRemove,
    Closing,
    Removing,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorktreeGitStage {
    Probe,
    Select,
    CheckBranch,
    DirtyCheck,
    Mutate,
    Verify,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorktreeGitError {
    GitFailed,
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
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorktreeOperationFailure {
    Git {
        stage: WorktreeGitStage,
        error: WorktreeGitError,
        #[serde(deserialize_with = "deserialize_status")]
        status: Option<i32>,
        #[serde(deserialize_with = "deserialize_diagnostics")]
        diagnostics: Vec<u8>,
    },
    WorkerUnavailable {},
    WorkerBusy {},
    LaunchRequestTooLarge {},
    WorkerCapacity {},
    Unsupported {},
    TransportUnknown {},
    PhysicalUnknown {},
    SourceChanged {},
    /// Another Workspace stands in the checkout.
    CheckoutInUse {},
    /// A program has something of the checkout open, so it could not be deleted. A Client that
    /// does not list `worktree-progress` reads Git's `io` instead.
    FileInUse {
        /// The file or folder, from the checkout down; null for the checkout's own folder.
        #[serde(deserialize_with = "deserialize_nullable")]
        path: Option<String>,
        /// The program by the name the system gives it; null where the system names none.
        #[serde(deserialize_with = "deserialize_nullable")]
        program: Option<String>,
    },
    AssociationFailed {},
    CloseIncomplete {},
    #[serde(rename = "session-stopping")]
    SessionStopping {},
    Internal {},
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorktreeOperationStatus {
    Pending {
        phase: WorktreeOperationPhase,
        progress: WorktreeProgress,
    },
    Opened {
        checkout: WorktreeCheckoutFacts,
        workspace_id: WorkbenchWorkspaceId,
        reused: bool,
        #[serde(deserialize_with = "deserialize_nullable")]
        terminal_outcome: Option<WorkbenchTerminalOutcome>,
    },
    Removed {
        path: WorkbenchDirectoryPath,
        workspace_id: WorkbenchWorkspaceId,
        /// What became of the branch, present only when the removal was asked to delete it.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        branch: Option<WorktreeBranchOutcome>,
    },
    Failed {
        reason: WorktreeOperationFailure,
        progress: WorktreeProgress,
        resumable: bool,
    },
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorktreeAdmissionFailure {
    Busy,
    Capacity,
    WorkerUnavailable,
    SourceUnavailable,
    ServiceUnavailable,
    Unsupported,
    /// A page of the Workspace a removal closes asks before it is left: a person decides in a
    /// Desktop window.
    PageUnsaved,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkbenchWorktreeOutcome {
    Available {
        /// Original requested destination, retained for exact replay correlation.
        #[serde(deserialize_with = "deserialize_nullable")]
        project_id: Option<WorkbenchProjectId>,
        #[serde(deserialize_with = "deserialize_attempt")]
        attempt: u32,
        status: Box<WorktreeOperationStatus>,
    },
    NotFound {},
    Conflict {},
    Denied {},
    Unavailable {
        reason: WorktreeAdmissionFailure,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchWorktreeResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub operation_id: WorkbenchRequestId,
    pub outcome: WorkbenchWorktreeOutcome,
}
impl WorkbenchWorktreeResult {
    pub fn validate(&self) -> Result<(), ContractError> {
        if let WorkbenchWorktreeOutcome::Available {
            attempt, status, ..
        } = &self.outcome
        {
            validate_attempt(*attempt)?;
            match status.as_ref() {
                WorktreeOperationStatus::Pending { progress, .. } => validate_progress(progress)?,
                WorktreeOperationStatus::Failed {
                    reason,
                    progress,
                    resumable,
                } => {
                    validate_progress(progress)?;
                    if let Some(receipt) = &progress.restoration
                        && (receipt.attempted != receipt.started + receipt.failed + receipt.unknown
                            || (receipt.unknown > 0 && *resumable))
                    {
                        return Err(ContractError::InvalidDocument);
                    }
                    validate_failure(reason)?;
                }
                WorktreeOperationStatus::Opened {
                    reused,
                    terminal_outcome,
                    ..
                } => {
                    if *reused != terminal_outcome.is_none() {
                        return Err(ContractError::InvalidDocument);
                    }
                }
                WorktreeOperationStatus::Removed { branch, .. } => {
                    if let Some(WorktreeBranchOutcome::Failed { diagnostics }) = branch
                        && diagnostics.len() > 2048
                    {
                        return Err(ContractError::InvalidDocument);
                    }
                }
            }
        }
        Ok(())
    }
}
fn validate_failure(failure: &WorktreeOperationFailure) -> Result<(), ContractError> {
    let shown = |text: &Option<String>, bytes: usize| {
        text.as_ref().is_none_or(|text| {
            !text.is_empty()
                && text.len() <= bytes
                && !text.bytes().any(|byte| byte.is_ascii_control())
        })
    };
    let valid = match failure {
        WorktreeOperationFailure::Git {
            error,
            status,
            diagnostics,
            ..
        } => {
            diagnostics.len() <= 2048 && (*error == WorktreeGitError::GitFailed || status.is_none())
        }
        WorktreeOperationFailure::FileInUse { path, program } => {
            shown(path, MAXIMUM_WORKTREE_FILE_IN_USE_PATH_BYTES)
                && shown(program, MAXIMUM_WORKTREE_FILE_IN_USE_PROGRAM_BYTES)
        }
        // Every other failure is a kind alone.
        _ => true,
    };
    valid.then_some(()).ok_or(ContractError::InvalidDocument)
}
fn validate_attempt(attempt: u32) -> Result<(), ContractError> {
    if !(1..=MAXIMUM_WORKTREE_OPERATION_ATTEMPTS).contains(&attempt) {
        return Err(ContractError::InvalidDocument);
    }
    Ok(())
}

// The shared contract governs decoded numbers, including equivalent decimal
// and exponent spellings. Bounds below are exactly representable in binary64.
fn integral(value: f64, minimum: f64, maximum: f64) -> bool {
    value.is_finite() && value.fract() == 0.0 && value >= minimum && value <= maximum
}
fn deserialize_attempt<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = f64::deserialize(deserializer)?;
    if integral(value, 1.0, f64::from(MAXIMUM_WORKTREE_OPERATION_ATTEMPTS)) {
        Ok(value as u32)
    } else {
        Err(de::Error::custom("invalid Worktree attempt"))
    }
}
fn deserialize_diagnostics<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Vec<u8>, D::Error> {
    let values = Vec::<f64>::deserialize(deserializer)?;
    if values.len() > 2048 || values.iter().any(|value| !integral(*value, 0.0, 255.0)) {
        return Err(de::Error::custom("invalid Git diagnostic bytes"));
    }
    Ok(values.into_iter().map(|value| value as u8).collect())
}
fn validate_progress(progress: &WorktreeProgress) -> Result<(), ContractError> {
    if let Some(recovery) = &progress.restoration {
        let finished =
            u64::from(recovery.started) + u64::from(recovery.failed) + u64::from(recovery.unknown);
        if recovery.total > 4096
            || recovery.attempted > recovery.total
            || finished > u64::from(recovery.attempted)
            || u64::from(recovery.attempted) - finished > 1
        {
            return Err(ContractError::InvalidDocument);
        }
        if let Some(failure) = &recovery.failure {
            validate_failure(failure)?;
        }
    }
    if progress.files.is_some_and(|files| files.done > files.total) {
        return Err(ContractError::InvalidDocument);
    }
    if let Some(checkout) = &progress.checkout
        && progress.path.as_ref() != Some(&checkout.path)
    {
        return Err(ContractError::InvalidDocument);
    }
    Ok(())
}

fn deserialize_shell_count<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = f64::deserialize(deserializer)?;
    if integral(value, 0.0, 4096.0) {
        Ok(value as u32)
    } else {
        Err(de::Error::custom("invalid restored shell count"))
    }
}

fn deserialize_file_count<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = f64::deserialize(deserializer)?;
    if integral(value, 0.0, f64::from(u32::MAX)) {
        Ok(value as u32)
    } else {
        Err(de::Error::custom("invalid Worktree file count"))
    }
}

fn deserialize_present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}
