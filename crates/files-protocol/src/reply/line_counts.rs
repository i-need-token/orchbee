//! The result of `files-line-counts`.

use serde::{Deserialize, Serialize};

use crate::value::{FilePath, List, SafeInteger};

/// How many lines one uncommitted change adds and removes.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitLineCount {
    /// The path the status lists the change under, a rename's new one.
    pub path: FilePath,
    /// Lines added.
    pub insertions: SafeInteger,
    /// Lines removed.
    pub deletions: SafeInteger,
}

/// `git.line-counts`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitLineCountsResult {
    /// The changes counted. One Git counts no lines of, such as a picture, and one past the
    /// service's bounds are left out.
    pub counts: List<GitLineCount, 0, 1000>,
}
