//! Read-only local branch/upstream facts and the lines uncommitted changes add and remove; neither
//! topology nor a remote fetch.
use super::json_fields::{deserialize_filled, deserialize_nullable};
use crate::{
    ContractError, ProtocolVersion, SessionId, WorkbenchRequestId, WorkbenchRevision,
    WorkbenchWorkspaceId, worktree_path::is_repository_name,
};
use serde::{Deserialize, Serialize};
pub const MAXIMUM_WORKSPACE_GIT_BYTES: usize = 16 * 1024;
/// The most repositories whose worktrees one Workspace's answer names.
pub const MAXIMUM_WORKSPACE_REPOSITORIES: usize = 8;
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GitDivergence {
    pub ahead: u32,
    pub behind: u32,
}
/// The lines a checkout's uncommitted changes add and remove: staged and unstaged changes to
/// tracked files against `HEAD`, plus untracked files that are not ignored, whose lines count as
/// added. Binary files count nothing.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GitChanges {
    pub added: u32,
    pub removed: u32,
}
/// One of the worktrees a Workspace's folder holds, each of another repository.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceRepository {
    /// The name of its folder in the Workspace's.
    pub folder: String,
    #[serde(deserialize_with = "deserialize_nullable")]
    pub branch: Option<String>,
    #[serde(deserialize_with = "deserialize_nullable")]
    pub divergence: Option<GitDivergence>,
    /// `null` while unknown.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub changes: Option<GitChanges>,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceGitRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub workspace_id: WorkbenchWorkspaceId,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorkspaceGitFailure {
    Denied,
    Unavailable,
    NotFound,
    SourceChanged,
    Timeout,
    Malformed,
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorkspaceGitOutcome {
    Observed {
        workbench_revision: WorkbenchRevision,
        #[serde(deserialize_with = "deserialize_nullable")]
        branch: Option<String>,
        #[serde(deserialize_with = "deserialize_nullable")]
        divergence: Option<GitDivergence>,
        /// Absent while unknown, never `null`, and never sent to a Client whose handshake answer
        /// lacks `workspace-git-changes`.
        #[serde(
            default,
            deserialize_with = "super::json_fields::deserialize_present",
            skip_serializing_if = "Option::is_none"
        )]
        changes: Option<GitChanges>,
        /// The worktrees the Workspace's own folder holds, where it is in no repository itself and
        /// holds nothing but worktrees; `branch` is then the one they share, and the counts are
        /// their sums. Never sent to a Client whose handshake answer lacks `worktree-sets`.
        #[serde(
            default,
            skip_serializing_if = "Vec::is_empty",
            deserialize_with = "deserialize_filled::<_, _, MAXIMUM_WORKSPACE_REPOSITORIES>"
        )]
        repositories: Vec<WorkspaceRepository>,
    },
    Failed {
        reason: WorkspaceGitFailure,
    },
}
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkspaceGitResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    pub workspace_id: WorkbenchWorkspaceId,
    pub outcome: WorkspaceGitOutcome,
}
impl WorkspaceGitResult {
    pub fn answers(&self, request: &WorkspaceGitRequest) -> bool {
        self.protocol_version == request.protocol_version
            && self.request_id == request.request_id
            && self.session_id == request.session_id
            && self.workspace_id == request.workspace_id
    }
    pub fn validate(&self) -> Result<(), ContractError> {
        let WorkspaceGitOutcome::Observed {
            branch,
            divergence,
            repositories,
            ..
        } = &self.outcome
        else {
            return Ok(());
        };
        let named = |branch: &Option<String>| {
            branch.as_ref().is_none_or(|v| {
                !v.is_empty() && v.len() <= 1024 && !v.chars().any(char::is_control)
            })
        };
        let valid = named(branch)
            && (branch.is_some() || divergence.is_none() || !repositories.is_empty())
            && repositories.len() <= MAXIMUM_WORKSPACE_REPOSITORIES
            && repositories.iter().all(|repository| {
                is_repository_name(&repository.folder)
                    && named(&repository.branch)
                    && (repository.branch.is_some() || repository.divergence.is_none())
            });
        valid.then_some(()).ok_or(ContractError::InvalidDocument)
    }
}
