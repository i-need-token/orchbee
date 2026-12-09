//! Read-only local branch/upstream facts and the lines uncommitted changes add and remove; neither
//! topology nor a remote fetch.
use crate::{
    ContractError, ProtocolVersion, SessionId, WorkbenchRequestId, WorkbenchRevision,
    WorkbenchWorkspaceId,
};
use serde::{Deserialize, Serialize};
pub const MAXIMUM_WORKSPACE_GIT_BYTES: usize = 8192;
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
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        branch: Option<String>,
        #[serde(deserialize_with = "super::json_fields::deserialize_nullable")]
        divergence: Option<GitDivergence>,
        /// Absent while unknown, never `null`, and never sent to a Client whose handshake answer
        /// lacks `workspace-git-changes`.
        #[serde(
            default,
            deserialize_with = "super::json_fields::deserialize_present",
            skip_serializing_if = "Option::is_none"
        )]
        changes: Option<GitChanges>,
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
        if let WorkspaceGitOutcome::Observed {
            branch, divergence, ..
        } = &self.outcome
            && (branch
                .as_ref()
                .is_some_and(|v| v.is_empty() || v.len() > 1024 || v.chars().any(char::is_control))
                || (branch.is_none() && divergence.is_some()))
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(())
    }
}
