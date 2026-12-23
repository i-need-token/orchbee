//! The requests of the `files-graph` operations: the reads a view of a whole history makes, and the
//! writes it starts from a commit, a branch, a tag or a stash. Values are validated here; whether a
//! path lies inside a Workspace's scope, and whether a revision names anything, is decided by
//! `orchbee-files` when the operation starts.

use serde::{Deserialize, Serialize};

use super::{GitMessage, LogPattern, PushForce};
use crate::{
    identity::{RequestId, TransferId, WorkspaceId},
    value::{
        CommitName, FilePath, GitName, Integer, InvalidValue, List, MAXIMUM_PATH_BYTES, PageCursor,
        SafeInteger, Signed, Text, Token, is_false, some,
    },
};

/// Where a walk starts, 1 to 256 revisions; one that names no commit is left out.
pub type GitRevisions = List<GitName, 1, 256>;

/// The commits a revert or a cherry-pick applies, 1 to 100 in the order it applies them.
pub type AppliedCommits = List<CommitName, 1, 100>;

/// The parent of a merge, numbered from 1, against which its change is taken.
pub type Mainline = Integer<1, 64>;

/// Which files a search looks at, as a person types it: a path from the repository's top folder on
/// with a `/` in front of it, or an absolute one, is the file or folder there, and anything else is
/// part of a path, in which `*` stands for any text.
pub type PathPattern = Text<1, MAXIMUM_PATH_BYTES>;

/// `git.graph`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitGraph {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The transfer the content follows on.
    pub transfer: TransferId,
    /// The repository.
    pub repository: FilePath,
    /// The largest content the Client accepts, in bytes.
    pub limit: SafeInteger,
    /// The most commits the walk lists.
    pub commits: Integer<1, 1_000_000>,
    /// Walk from these alone; absent walks from HEAD, every reference the answer lists, and every
    /// stash's base.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub revisions: Option<GitRevisions>,
    /// An earlier answer's state for the same bound and revisions: the content is `unchanged` while
    /// it still stands, and otherwise either what changed since or the whole graph.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub state: Option<Token>,
}

/// `git.commits`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitCommits {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// The commits, 1 to 256.
    pub commits: List<CommitName, 1, 256>,
    /// Report how many files and lines each commit changed.
    #[serde(default, skip_serializing_if = "is_false")]
    pub statistics: bool,
}

/// `git.commit-details`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitCommitDetails {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// The commit.
    pub commit: CommitName,
}

/// Whether `name` is one of `prefixes` followed by what a reference name may hold. Git refuses the
/// rest of its naming rules itself; what is refused here could otherwise make the name a pattern, an
/// entry of its log, or a refspec with another destination.
fn is_full_name(name: &str, prefixes: &[&str]) -> bool {
    name.len() <= 1024
        && prefixes
            .iter()
            .filter_map(|prefix| name.strip_prefix(prefix))
            .any(|rest| {
                !rest.is_empty()
                    && !rest.contains("@{")
                    && !rest.bytes().any(|byte| {
                        byte <= b' '
                            || matches!(
                                byte,
                                0x7f | b'~' | b'^' | b':' | b'?' | b'*' | b'[' | b'\\'
                            )
                    })
            })
}

/// A reference's full name of at most 1 KiB, which starts with one of the prefixes unless it is
/// `HEAD` where that may stand for one.
macro_rules! full_name {
    ($(#[$meta:meta])* $name:ident, [$($prefix:literal),+] $(, or $whole:literal)?) => {
        $(#[$meta])*
        #[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
        #[serde(try_from = "String", into = "String")]
        pub struct $name(String);

        impl $name {
            /// The full name.
            #[must_use]
            pub fn as_str(&self) -> &str {
                &self.0
            }
        }

        impl TryFrom<String> for $name {
            type Error = InvalidValue;

            fn try_from(name: String) -> Result<Self, InvalidValue> {
                if $(name == $whole ||)? is_full_name(&name, &[$($prefix),+]) {
                    Ok(Self(name))
                } else {
                    Err(InvalidValue)
                }
            }
        }

        impl From<$name> for String {
            fn from(name: $name) -> Self {
                name.0
            }
        }
    };
}

full_name!(
    /// A tag's full name, `refs/tags/` and the tag.
    TagRefName,
    ["refs/tags/"]
);
full_name!(
    /// A branch's or a tag's full name, `refs/heads/` or `refs/tags/` and the rest.
    PushRefName,
    ["refs/heads/", "refs/tags/"]
);
full_name!(
    /// The full name of a remote branch here, `refs/remotes/` and the rest.
    TrackedRefName,
    ["refs/remotes/"]
);
full_name!(
    /// What Git may keep a log of: `HEAD`, or a branch by its full name.
    LoggedRefName,
    ["refs/heads/"],
    or "HEAD"
);

/// `git.tag-details`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitTagDetails {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// The tag.
    pub name: TagRefName,
}

/// `git.compare`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitCompare {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// The earlier commit; absent compares with nothing, so that everything is added.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub from: Option<CommitName>,
    /// The later commit; absent compares the working tree's tracked files.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub to: Option<CommitName>,
    /// The previous page's continuation; absent for the first page.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub cursor: Option<PageCursor>,
}

/// `git.find-commits`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireGitFindCommits", into = "WireGitFindCommits")]
pub struct GitFindCommits {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// What a commit must meet.
    pub criteria: CommitCriteria,
    /// Look for part of a path only in the files the repository has now, and find nothing when none
    /// or a great many hold it: a first answer within a second or two where all of it takes long.
    pub quick: bool,
    /// Search from these alone, as `git.graph` walks.
    pub revisions: Option<GitRevisions>,
    /// The most commits the page holds.
    pub limit: Integer<1, 2000>,
    /// The previous page's continuation; absent for the first page.
    pub cursor: Option<PageCursor>,
}

/// What a commit must meet, all of it; a request holds at least one of `text`, `author`, `path`,
/// `since` and `until`.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct CommitCriteria {
    /// Its message holds this.
    pub text: Option<LogPattern>,
    /// Its author's name or email address holds this.
    pub author: Option<LogPattern>,
    /// It changes one of these files.
    pub path: Option<PathPattern>,
    /// It was committed at this time or later.
    pub since: Option<Signed>,
    /// It was committed at this time or earlier.
    pub until: Option<Signed>,
    /// `text` and `author` are extended regular expressions.
    pub regex: bool,
    /// `text`, `author` and a part of a `path` match case.
    pub case_sensitive: bool,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireGitFindCommits {
    workspace_id: WorkspaceId,
    repository: FilePath,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    text: Option<LogPattern>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    author: Option<LogPattern>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    path: Option<PathPattern>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    since: Option<Signed>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    until: Option<Signed>,
    #[serde(default, skip_serializing_if = "is_false")]
    regex: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    case_sensitive: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    quick: bool,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    revisions: Option<GitRevisions>,
    limit: Integer<1, 2000>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    cursor: Option<PageCursor>,
}

impl TryFrom<WireGitFindCommits> for GitFindCommits {
    type Error = InvalidValue;

    fn try_from(wire: WireGitFindCommits) -> Result<Self, InvalidValue> {
        let given = wire.text.is_some()
            || wire.author.is_some()
            || wire.path.is_some()
            || wire.since.is_some()
            || wire.until.is_some();
        if !given {
            return Err(InvalidValue);
        }
        Ok(Self {
            workspace_id: wire.workspace_id,
            repository: wire.repository,
            criteria: CommitCriteria {
                text: wire.text,
                author: wire.author,
                path: wire.path,
                since: wire.since,
                until: wire.until,
                regex: wire.regex,
                case_sensitive: wire.case_sensitive,
            },
            quick: wire.quick,
            revisions: wire.revisions,
            limit: wire.limit,
            cursor: wire.cursor,
        })
    }
}

impl From<GitFindCommits> for WireGitFindCommits {
    fn from(find: GitFindCommits) -> Self {
        let criteria = find.criteria;
        Self {
            workspace_id: find.workspace_id,
            repository: find.repository,
            text: criteria.text,
            author: criteria.author,
            path: criteria.path,
            since: criteria.since,
            until: criteria.until,
            regex: criteria.regex,
            case_sensitive: criteria.case_sensitive,
            quick: find.quick,
            revisions: find.revisions,
            limit: find.limit,
            cursor: find.cursor,
        }
    }
}

/// `git.preview-merge`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitPreviewMerge {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// The revision the changes would come into.
    pub ours: GitName,
    /// The revision that brings them.
    pub theirs: GitName,
    /// The base of a three-way merge, as a cherry-pick or a revert takes one; absent takes the
    /// merge base.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub base: Option<GitName>,
}

/// `git.reflog`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitReflog {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// The reference whose log to read.
    pub reference: LoggedRefName,
    /// The most entries of the answer.
    pub limit: Integer<1, 500>,
}

/// `git.worktrees`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitWorktrees {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// Count the uncommitted changes of each.
    #[serde(default, skip_serializing_if = "is_false")]
    pub changes: bool,
}

/// What `git.reset` does with the changes.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ResetMode {
    /// Keeps them staged.
    Soft,
    /// Keeps them unstaged.
    Mixed,
    /// Keeps uncommitted changes, and refuses to touch a file that has some.
    Keep,
    /// Discards them.
    Hard,
}

/// `git.reset`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitReset {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The commit the current branch names from now on.
    pub commit: CommitName,
    /// What becomes of the changes.
    pub mode: ResetMode,
    /// The commit HEAD must still name; another is `stale-revision`.
    pub head: CommitName,
}

/// `git.revert`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitRevert {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The commits.
    pub commits: AppliedCommits,
    /// The parent a merge is reverted to.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub mainline: Option<Mainline>,
    /// Commit each revert; otherwise all of them stay as staged changes.
    pub commit: bool,
}

/// `git.pick`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitPick {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The commits.
    pub commits: AppliedCommits,
    /// The parent against which a merge's change is taken.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub mainline: Option<Mainline>,
    /// Commit each of them; otherwise all of them stay as staged changes.
    pub commit: bool,
    /// Name the original commit in each new message.
    pub record_origin: bool,
}

/// Whether `git.merge-with` may just move the branch forward.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum FastForward {
    /// When it can.
    Allow,
    /// It must, or nothing happens.
    Only,
    /// Never.
    Never,
}

/// `git.merge-with`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitMergeWith {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The revision to merge.
    pub revision: GitName,
    /// Whether the branch may just move forward.
    pub fast_forward: FastForward,
    /// Take the revision's changes as one ordinary commit instead of a merge.
    pub squash: bool,
    /// Commit the result; otherwise it stays as staged changes.
    pub commit: bool,
    /// The new commit's message; absent takes the one Git writes.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub message: Option<GitMessage>,
    /// Stash uncommitted changes first and apply them again when the merge is committed or given up.
    pub autostash: bool,
}

/// `git.rebase-onto`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitRebaseOnto {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// What the commits are applied to.
    pub onto: GitName,
    /// Move only the commits after this one; absent moves those `onto` lacks.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub upstream: Option<GitName>,
    /// Stash uncommitted changes first and apply them again after it.
    pub autostash: bool,
}

/// What a `git.rewrite` does with one commit.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum RewriteAction {
    /// Applies it as it is.
    Pick,
    /// Applies it with this message.
    Reword(GitMessage),
    /// Joins it to the step kept before it, under this message or else both messages.
    Squash(Option<GitMessage>),
    /// Joins it to the step kept before it, whose message stays.
    Fixup,
    /// Leaves it out.
    Drop,
}

/// One commit of a `git.rewrite`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireRewriteStep", into = "WireRewriteStep")]
pub struct RewriteStep {
    /// The commit.
    pub commit: CommitName,
    /// What to do with it.
    pub action: RewriteAction,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "kebab-case")]
enum WireRewriteAction {
    Pick,
    Reword,
    Squash,
    Fixup,
    Drop,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireRewriteStep {
    commit: CommitName,
    action: WireRewriteAction,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    message: Option<GitMessage>,
}

impl TryFrom<WireRewriteStep> for RewriteStep {
    type Error = InvalidValue;

    fn try_from(wire: WireRewriteStep) -> Result<Self, InvalidValue> {
        let action = match (wire.action, wire.message) {
            (WireRewriteAction::Pick, None) => RewriteAction::Pick,
            (WireRewriteAction::Reword, Some(message)) => RewriteAction::Reword(message),
            (WireRewriteAction::Squash, message) => RewriteAction::Squash(message),
            (WireRewriteAction::Fixup, None) => RewriteAction::Fixup,
            (WireRewriteAction::Drop, None) => RewriteAction::Drop,
            _ => return Err(InvalidValue),
        };
        Ok(Self {
            commit: wire.commit,
            action,
        })
    }
}

impl From<RewriteStep> for WireRewriteStep {
    fn from(step: RewriteStep) -> Self {
        let (action, message) = match step.action {
            RewriteAction::Pick => (WireRewriteAction::Pick, None),
            RewriteAction::Reword(message) => (WireRewriteAction::Reword, Some(message)),
            RewriteAction::Squash(message) => (WireRewriteAction::Squash, message),
            RewriteAction::Fixup => (WireRewriteAction::Fixup, None),
            RewriteAction::Drop => (WireRewriteAction::Drop, None),
        };
        Self {
            commit: step.commit,
            action,
            message,
        }
    }
}

/// The steps of a `git.rewrite`, 1 to 256, of which the first kept one joins nothing.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(
    try_from = "List<RewriteStep, 1, 256>",
    into = "List<RewriteStep, 1, 256>"
)]
pub struct RewriteSteps(List<RewriteStep, 1, 256>);

impl RewriteSteps {
    /// The steps, in the order they are to be applied.
    #[must_use]
    pub fn as_slice(&self) -> &[RewriteStep] {
        self.0.as_slice()
    }
}

impl TryFrom<List<RewriteStep, 1, 256>> for RewriteSteps {
    type Error = InvalidValue;

    fn try_from(steps: List<RewriteStep, 1, 256>) -> Result<Self, InvalidValue> {
        let first_kept = steps
            .as_slice()
            .iter()
            .map(|step| &step.action)
            .find(|action| **action != RewriteAction::Drop);
        if matches!(
            first_kept,
            Some(RewriteAction::Squash(_) | RewriteAction::Fixup)
        ) {
            Err(InvalidValue)
        } else {
            Ok(Self(steps))
        }
    }
}

impl From<RewriteSteps> for List<RewriteStep, 1, 256> {
    fn from(steps: RewriteSteps) -> Self {
        steps.0
    }
}

/// `git.rewrite`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitRewrite {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The commit HEAD must still name; another is `stale-revision`.
    pub head: CommitName,
    /// The commit before the first one rewritten; absent rewrites from the root.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub base: Option<CommitName>,
    /// The oldest commits after `base`, each once; another set of commits is `stale-revision`.
    pub steps: RewriteSteps,
    /// Stash uncommitted changes first and apply them again after it.
    pub autostash: bool,
}

/// An operation that stopped, which `git.sequence` continues or ends.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum SequenceOperation {
    /// A merge.
    Merge,
    /// A rebase.
    Rebase,
    /// A cherry-pick.
    CherryPick,
    /// A revert.
    Revert,
}

/// What `git.sequence` does with it.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum SequenceAction {
    /// Goes on, the conflicts being resolved.
    Continue,
    /// Leaves out the commit it stopped at.
    Skip,
    /// Returns to where it began.
    Abort,
}

/// `git.sequence`; a merge has nothing to skip.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireGitSequence", into = "WireGitSequence")]
pub struct GitSequence {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The operation.
    pub operation: SequenceOperation,
    /// What to do with it.
    pub action: SequenceAction,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireGitSequence {
    workspace_id: WorkspaceId,
    request_id: RequestId,
    repository: FilePath,
    operation: SequenceOperation,
    action: SequenceAction,
}

impl TryFrom<WireGitSequence> for GitSequence {
    type Error = InvalidValue;

    fn try_from(wire: WireGitSequence) -> Result<Self, InvalidValue> {
        if (wire.operation, wire.action) == (SequenceOperation::Merge, SequenceAction::Skip) {
            return Err(InvalidValue);
        }
        Ok(Self {
            workspace_id: wire.workspace_id,
            request_id: wire.request_id,
            repository: wire.repository,
            operation: wire.operation,
            action: wire.action,
        })
    }
}

impl From<GitSequence> for WireGitSequence {
    fn from(sequence: GitSequence) -> Self {
        Self {
            workspace_id: sequence.workspace_id,
            request_id: sequence.request_id,
            repository: sequence.repository,
            operation: sequence.operation,
            action: sequence.action,
        }
    }
}

/// `git.branch-move`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitBranchMove {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The branch.
    pub name: GitName,
    /// The commit it names from now on.
    pub commit: CommitName,
    /// The commit it must still name; another is `stale-revision`.
    pub from: CommitName,
}

/// `git.branch-rename-from`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitBranchRenameFrom {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The branch.
    pub from: GitName,
    /// Its new name.
    pub to: GitName,
}

/// `git.branch-fetch`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitBranchFetch {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The remote.
    pub remote: GitName,
    /// The branch on the remote.
    pub branch: GitName,
    /// The local branch, which is created when there is none.
    pub into: GitName,
}

/// What a push makes a reference on the remote name.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(untagged)]
pub enum PushSource {
    /// What a branch or a tag here names.
    Reference(PushRefName),
    /// This commit.
    Commit(CommitName),
}

/// One reference on the remote that `git.push-refs` changes.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PushRef {
    /// What it names from now on; absent deletes it.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub source: Option<PushSource>,
    /// The reference on the remote.
    pub target: PushRefName,
    /// With a lease, the object it must still name; absent, it must not exist.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub expected: Option<CommitName>,
}

/// `git.push-refs`; only a lease expects something, and only branches are pushed to branches to
/// track them.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireGitPushRefs", into = "WireGitPushRefs")]
pub struct GitPushRefs {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The remote.
    pub remote: GitName,
    /// What to push, 1 to 100 references.
    pub refs: List<PushRef, 1, 100>,
    /// How a remote's reference may lose commits; a lease goes by each one's `expected`.
    pub force: PushForce,
    /// Each branch pushed tracks its target from now on.
    pub set_upstream: bool,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireGitPushRefs {
    workspace_id: WorkspaceId,
    request_id: RequestId,
    repository: FilePath,
    remote: GitName,
    refs: List<PushRef, 1, 100>,
    force: PushForce,
    set_upstream: bool,
}

impl TryFrom<WireGitPushRefs> for GitPushRefs {
    type Error = InvalidValue;

    fn try_from(wire: WireGitPushRefs) -> Result<Self, InvalidValue> {
        let branch = |name: &PushRefName| name.as_str().starts_with("refs/heads/");
        let valid = wire.refs.as_slice().iter().all(|pushed| {
            let trackable = matches!(&pushed.source, Some(PushSource::Reference(source)) if branch(source))
                && branch(&pushed.target);
            (pushed.expected.is_none() || wire.force == PushForce::Lease)
                && (trackable || !wire.set_upstream)
        });
        if !valid {
            return Err(InvalidValue);
        }
        Ok(Self {
            workspace_id: wire.workspace_id,
            request_id: wire.request_id,
            repository: wire.repository,
            remote: wire.remote,
            refs: wire.refs,
            force: wire.force,
            set_upstream: wire.set_upstream,
        })
    }
}

impl From<GitPushRefs> for WireGitPushRefs {
    fn from(push: GitPushRefs) -> Self {
        Self {
            workspace_id: push.workspace_id,
            request_id: push.request_id,
            repository: push.repository,
            remote: push.remote,
            refs: push.refs,
            force: push.force,
            set_upstream: push.set_upstream,
        }
    }
}

/// `git.branch-track`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitBranchTrack {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The local branch.
    pub name: GitName,
    /// The remote branch it follows from now on; absent makes it follow none.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub upstream: Option<TrackedRefName>,
}

/// `git.stash-branch`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitStashBranch {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// `n` of `stash@{n}`.
    pub index: SafeInteger,
    /// The commit the entry must still be; another is `stale-revision`.
    pub commit: CommitName,
    /// The new branch.
    pub name: GitName,
}

/// `git.stash-store`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitStashStore {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The stash's commit.
    pub commit: CommitName,
    /// What the list says of it.
    pub message: GitMessage,
}
