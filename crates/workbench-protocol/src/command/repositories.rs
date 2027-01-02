//! The repositories in reach of where a person stands, each with its checkouts and its newest
//! branches: where a new branch can be made, and which existing one can be opened. The read changes
//! nothing and fetches nothing.
use super::{
    WorktreeWorkspaceAssociation,
    json_fields::{deserialize_nullable, deserialize_present},
};
use crate::{
    ContractError, ProtocolVersion, SessionId, WorkbenchDirectoryPath, WorkbenchProjectId,
    WorkbenchRequestId, WorkbenchRevision, WorkbenchWorkspaceId, WorktreeReference,
    worktree_path::is_repository_name,
};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const MAXIMUM_ENCODED_REPOSITORIES_RESULT_BYTES: usize = 1024 * 1024;
/// The most repositories one answer names.
pub const MAXIMUM_SURVEYED_REPOSITORIES: usize = 16;
/// The latest commit time JSON states exactly.
const MAXIMUM_COMMITTED_AT: u64 = (1 << 53) - 1;

/// Where to look for repositories. A folder in no repository stands for those that hold one level
/// below it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum RepositoriesScope {
    /// Where the Workspace stands, then where the others of its Project do.
    Workspace {
        workspace_id: WorkbenchWorkspaceId,
    },
    /// Where the Workspaces of the Project stand.
    Project {
        project_id: WorkbenchProjectId,
    },
    Directory {
        path: WorkbenchDirectoryPath,
    },
}

/// Sent only to a Server whose handshake answer lists `worktree-sets`.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RepositoriesRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub scope: RepositoriesScope,
    /// Only the branches whose name holds this text, whatever its case; absent, the newest.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub branches_like: Option<WorktreeReference>,
    pub trust_repository: bool,
}

/// One checkout of a repository and the Workspaces that stand in it, or in the folder that holds it
/// beside the other repositories of one piece of work.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SurveyedCheckout {
    pub path: WorkbenchDirectoryPath,
    /// `null` for a detached checkout.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub branch: Option<WorktreeReference>,
    /// Whether it is a worktree beside the repository's main checkout.
    pub linked: bool,
    /// Git still lists it, but its folder is gone.
    pub missing: bool,
    pub workspaces: Vec<WorktreeWorkspaceAssociation>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SurveyedBranch {
    /// Without the remote's name.
    pub name: WorktreeReference,
    /// Whether the repository itself has it. A branch only a remote has is taken from there when a
    /// worktree of it is made.
    pub local: bool,
    /// The remote that has it, as of the last fetch; `null` when none does.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub remote: Option<WorktreeReference>,
    /// When its last commit was made, in seconds since 1970.
    pub committed_at: u64,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SurveyedRepository {
    /// The name of its folder, which a worktree of it takes beside those of other repositories.
    pub name: String,
    /// Its main checkout, or its own folder where it is bare.
    pub root: WorkbenchDirectoryPath,
    pub common_directory: WorkbenchDirectoryPath,
    /// The checkout the scope's own folder is in or holds, from which a new branch starts. Absent
    /// where only others of the Project stand in this repository: it then starts from `root`.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub checkout: Option<WorkbenchDirectoryPath>,
    /// What a new branch starts at where nobody names it: the base the settings name, else the
    /// branch checked out there, or `HEAD` where none is.
    pub base: WorktreeReference,
    pub checkouts: Vec<SurveyedCheckout>,
    /// The newest first.
    pub branches: Vec<SurveyedBranch>,
    /// It has more such branches than these.
    pub more_branches: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RepositoriesFailure {
    Denied,
    Unavailable,
    NotFound,
    SourceChanged,
    Timeout,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum RepositoriesOutcome {
    /// None where nobody in reach stands in a repository. Those of the scope's own folder come
    /// first.
    Found {
        workbench_revision: WorkbenchRevision,
        /// What `{repo}` of `worktrees.path` stands for where the worktrees of several repositories
        /// share a folder: the Project's name as a folder's, else the name of the folder that holds
        /// the first repository. Absent without a repository.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        group_name: Option<String>,
        repositories: Vec<SurveyedRepository>,
    },
    Failed {
        reason: RepositoriesFailure,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RepositoriesResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub outcome: RepositoriesOutcome,
}

impl RepositoriesResult {
    #[must_use]
    pub fn answers(&self, request: &RepositoriesRequest) -> bool {
        self.protocol_version == request.protocol_version
            && self.request_id == request.request_id
            && self.session_id == request.session_id
    }

    /// Each repository once, every checkout of it once, and the checkout stood in among them.
    pub fn validate(&self) -> Result<(), ContractError> {
        let RepositoriesOutcome::Found {
            group_name,
            repositories,
            ..
        } = &self.outcome
        else {
            return Ok(());
        };
        let mut common = BTreeSet::new();
        let valid = repositories.len() <= MAXIMUM_SURVEYED_REPOSITORIES
            && group_name.is_some() != repositories.is_empty()
            && group_name.as_deref().is_none_or(is_repository_name)
            && repositories.iter().all(|repository| {
                let mut paths = BTreeSet::new();
                common.insert(&repository.common_directory)
                    && is_repository_name(&repository.name)
                    && repository
                        .checkouts
                        .iter()
                        .all(|checkout| paths.insert(&checkout.path))
                    && repository
                        .checkout
                        .as_ref()
                        .is_none_or(|checkout| paths.contains(checkout))
                    && repository.branches.iter().all(|branch| {
                        (branch.local || branch.remote.is_some())
                            && branch.committed_at <= MAXIMUM_COMMITTED_AT
                    })
            });
        valid.then_some(()).ok_or(ContractError::InvalidDocument)
    }
}
