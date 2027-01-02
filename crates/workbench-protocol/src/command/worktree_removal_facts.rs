//! Read-only facts about what removing a linked checkout would discard: its
//! uncommitted files, and whether its branch's commits are already in the branch they merge into.
//! The read changes nothing and fetches nothing.
use super::json_fields::{deserialize_nullable, deserialize_present};
use crate::{
    ContractError, ProtocolVersion, SessionId, WorkbenchDirectoryPath, WorkbenchRequestId,
    WorkbenchRevision, WorkbenchWorkspaceId, WorktreeCommit, WorktreeReference,
};
use serde::{Deserialize, Serialize};

pub const MAXIMUM_ENCODED_WORKTREE_REMOVAL_FACTS_RESULT_BYTES: usize = 8192;

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeRemovalFactsRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    /// Absent for a worktree that no Workspace has, which `checkout` then names.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub workspace_id: Option<WorkbenchWorkspaceId>,
    /// One of the worktrees the Workspace's folder holds; absent, the checkout the Workspace stands
    /// in. Sent only to a Server that lists `worktree-sets`.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub checkout: Option<WorkbenchDirectoryPath>,
}

impl WorktreeRemovalFactsRequest {
    pub fn validate(&self) -> Result<(), ContractError> {
        (self.workspace_id.is_some() || self.checkout.is_some())
            .then_some(())
            .ok_or(ContractError::InvalidDocument)
    }
}

/// A checkout's uncommitted files, as `git status` lists them.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum WorktreeUncommittedFiles {
    /// Both zero for a checkout that matches its last commit.
    Counted {
        /// Tracked files with staged or unstaged changes, conflicted files included.
        changed: u32,
        /// Files Git neither tracks nor ignores.
        untracked: u32,
    },
    /// More files than one read holds: the checkout has uncommitted files.
    Many {},
    /// Git could not list them, or not in time.
    Unknown {},
}

/// The branch a checkout has checked out, and what deleting it would discard.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeRemovalBranch {
    pub name: WorktreeReference,
    /// The commit the branch names, which a removal that deletes it carries back.
    pub tip: WorktreeCommit,
    /// The branch its commits are compared with, as Git abbreviates it (`main`, `origin/main`):
    /// the repository's configured base, else the remote's default branch, else `main` or
    /// `master`; `null` when the repository has none of them.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub target: Option<WorktreeReference>,
    /// The target or its upstream already holds the branch's work: its tip is their ancestor, or
    /// merging it would change nothing, as after a squash or rebase merge.
    pub merged: bool,
    /// Commits no other branch, remote-tracking branch or tag reaches, which deleting the branch
    /// leaves unreachable; `null` when Git could not count them.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub unique_commits: Option<u32>,
    /// Whether a removal may delete the branch: it is neither the target's branch nor the remote's
    /// default branch, and no other checkout has it checked out.
    pub deletable: bool,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum WorktreeRemovalFactsFailure {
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
pub enum WorktreeRemovalFactsOutcome {
    Observed {
        workbench_revision: WorkbenchRevision,
        uncommitted: WorktreeUncommittedFiles,
        /// Absent for a detached checkout or a branch without a commit.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        branch: Option<WorktreeRemovalBranch>,
    },
    Failed {
        reason: WorktreeRemovalFactsFailure,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorktreeRemovalFactsResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    #[serde(rename = "sessionId")]
    pub session_id: SessionId,
    /// As the request names it.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub workspace_id: Option<WorkbenchWorkspaceId>,
    pub outcome: WorktreeRemovalFactsOutcome,
}

impl WorktreeRemovalFactsResult {
    #[must_use]
    pub fn answers(&self, request: &WorktreeRemovalFactsRequest) -> bool {
        self.protocol_version == request.protocol_version
            && self.request_id == request.request_id
            && self.session_id == request.session_id
            && self.workspace_id == request.workspace_id
    }

    /// A branch the read could not compare with a target is never reported merged.
    pub fn validate(&self) -> Result<(), ContractError> {
        if let WorktreeRemovalFactsOutcome::Observed {
            branch: Some(branch),
            ..
        } = &self.outcome
            && branch.target.is_none()
            && branch.merged
        {
            return Err(ContractError::InvalidDocument);
        }
        Ok(())
    }
}
