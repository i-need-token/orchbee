//! The request of `files-line-counts`. Whether the repository lies inside a Workspace's scope is
//! decided by `orchbee-files` when the operation starts.

use serde::{Deserialize, Serialize};

use crate::{
    identity::WorkspaceId,
    value::{FilePath, is_false},
};

/// `git.line-counts`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitLineCounts {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// Count what is staged, from HEAD to the index; otherwise what is not, from the index to the
    /// working tree, with the untracked files.
    #[serde(default, skip_serializing_if = "is_false")]
    pub staged: bool,
}
