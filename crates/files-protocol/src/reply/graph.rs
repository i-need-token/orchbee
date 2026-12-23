//! The results of the `files-graph` operations. `git.graph` answers with a read transfer's facts,
//! and its content, `gitGraphContent` in `schemas/files/v1`, follows as chunks. Times are whole
//! milliseconds since the Unix epoch.

use serde::{Deserialize, Serialize};

use super::GitStatistics;
use crate::{
    notice::StatusCounts,
    value::{
        CommitName, FilePath, GitName, Integer, List, PageCursor, SafeInteger, Signed, Text,
        is_false, some,
    },
};

/// What a row says of one commit.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitCommitSummary {
    /// The commit.
    pub commit: CommitName,
    /// The author's name, at most 1 KiB.
    pub author_name: Text<0, 1024>,
    /// The author's email address, at most 1 KiB.
    pub author_email: Text<0, 1024>,
    /// When it was authored.
    pub author_time: Signed,
    /// When it was committed.
    pub commit_time: Signed,
    /// The message's first paragraph as one line, cut at 1 KiB.
    pub subject: Text<0, 1024>,
    /// The message has more than its subject.
    #[serde(default, skip_serializing_if = "is_false")]
    pub body: bool,
    /// What it changed, when the request asked; a merge's are its first parent's diff.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub statistics: Option<GitStatistics>,
}

/// `git.commits`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitCommitsResult {
    /// The commits in the request's order, without the names the repository holds no commit for.
    pub commits: List<GitCommitSummary, 0, 256>,
    /// How many of the request's names, from the first on, this answer settles.
    pub taken: Integer<1, 256>,
}

/// `git.commit-details`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitCommitDetailsResult {
    /// The commit.
    pub commit: CommitName,
    /// Its parents, at most 256.
    pub parents: List<CommitName, 0, 256>,
    /// The author's name, at most 1 KiB.
    pub author_name: Text<0, 1024>,
    /// The author's email address, at most 1 KiB.
    pub author_email: Text<0, 1024>,
    /// When it was authored.
    pub author_time: Signed,
    /// The committer's name, at most 1 KiB.
    pub committer_name: Text<0, 1024>,
    /// The committer's email address, at most 1 KiB.
    pub committer_email: Text<0, 1024>,
    /// When it was committed.
    pub commit_time: Signed,
    /// The raw message without its last line end, at most 64 KiB.
    pub message: Text<0, 65_536>,
    /// The message was longer and is cut.
    #[serde(default, skip_serializing_if = "is_false")]
    pub message_truncated: bool,
    /// What Git's notes say of it, cut at 16 KiB.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub notes: Option<Text<1, 16_384>>,
    /// What it changed against its first parent; absent when Git cannot tell.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub statistics: Option<GitStatistics>,
}

/// `git.tag-details`; a lightweight tag has only `object` and `commit`, which are the same.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitTagDetailsResult {
    /// The object the reference names.
    pub object: CommitName,
    /// The commit it leads to.
    pub commit: CommitName,
    /// The tagger's name, at most 1 KiB.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub tagger_name: Option<Text<0, 1024>>,
    /// The tagger's email address, at most 1 KiB.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub tagger_email: Option<Text<0, 1024>>,
    /// When it was made.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub time: Option<Signed>,
    /// The raw message without its signature and its last line end, at most 64 KiB.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub message: Option<Text<0, 65_536>>,
    /// The message was longer and is cut.
    #[serde(default, skip_serializing_if = "is_false")]
    pub message_truncated: bool,
}

/// `git.find-commits`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitFindCommitsResult {
    /// The page's commits, the newest first.
    pub commits: List<CommitName, 0, 2000>,
    /// The next page's continuation; absent on the last page.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub cursor: Option<PageCursor>,
}

/// Where a reference was from one moment on.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitReflogEntry {
    /// The commit it named.
    pub commit: CommitName,
    /// When it got there.
    pub time: Signed,
    /// What moved it, cut at 1 KiB.
    pub message: Text<0, 1024>,
}

/// `git.reflog`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitReflogResult {
    /// The entries, the newest first; none when Git keeps no log of the reference.
    pub entries: List<GitReflogEntry, 0, 500>,
}

/// One of a repository's working trees.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitWorktree {
    /// Its folder.
    pub path: FilePath,
    /// The commit checked out; absent when it has none yet, or is bare.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub commit: Option<CommitName>,
    /// The full name of the branch checked out; absent when HEAD is detached.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub branch: Option<GitName>,
    /// The repository has no working tree of its own.
    #[serde(default, skip_serializing_if = "is_false")]
    pub bare: bool,
    /// Git keeps it even when its folder is not there.
    #[serde(default, skip_serializing_if = "is_false")]
    pub locked: bool,
    /// Its folder is gone, so Git may forget it.
    #[serde(default, skip_serializing_if = "is_false")]
    pub prunable: bool,
    /// Its uncommitted changes; absent unless asked for, and when its status cannot be read.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub changes: Option<StatusCounts>,
}

/// `git.worktrees`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitWorktreesResult {
    /// The working trees, the main one first.
    pub worktrees: List<GitWorktree, 0, 100>,
}

/// What a merge would come to.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum MergePreview {
    /// It applies by itself.
    Clean,
    /// Paths would conflict.
    Conflicts,
    /// The machine's Git is too old to tell.
    Unsupported,
}

/// `git.preview-merge`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitPreviewMergeResult {
    /// What it would come to.
    pub state: MergePreview,
    /// The first of the paths that conflict, at most 100.
    pub paths: List<FilePath, 0, 100>,
    /// How many paths conflict.
    pub count: SafeInteger,
}
