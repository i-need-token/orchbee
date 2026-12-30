//! File Bar requests: the closed set of operations, the facts a Server needs to admit each one
//! before it relays it (the capability that adds it, its stream mode, the Session grant it needs,
//! and whether it may name a Workspace that has closed), and the strict JSON of each request.
//! Values are validated here; whether a path lies inside a Workspace's scope is decided by
//! `orchbee-files` when the operation starts.

mod edit;
mod graph;
mod history;
mod line_counts;
mod search;

pub use edit::{
    Conflict, CreateKind, DeleteMode, FsClipboard, FsCreate, FsDelete, FsExists, FsExportBegin,
    FsExportEntries, FsImportBegin, FsImportEnd, FsImportFile, FsImportItems, FsRename, FsRestore,
    FsTransfer, FsWrite, ImportItem, ImportKind, PickerList, PickerRequest, WriteHistory,
    WritePrecondition,
};
pub use graph::{
    AppliedCommits, CommitCriteria, FastForward, GitBranchFetch, GitBranchMove,
    GitBranchRenameFrom, GitBranchTrack, GitCommitDetails, GitCommits, GitCompare, GitFindCommits,
    GitGraph, GitMergeWith, GitPick, GitPreviewMerge, GitPushRefs, GitRebaseOnto, GitReflog,
    GitReset, GitRevert, GitRevisions, GitRewrite, GitSequence, GitStashBranch, GitStashStore,
    GitTagDetails, GitWorktrees, LoggedRefName, Mainline, PushRef, PushRefName, PushSource,
    ResetMode, RewriteAction, RewriteStep, RewriteSteps, SequenceAction, SequenceOperation,
    TagRefName, TrackedRefName,
};
pub use history::{
    AbortOperation, GitAbort, GitBlame, GitBranchCreate, GitBranchDelete, GitBranchUpstream,
    GitChanges, GitCheckout, GitLog, GitMergeBase, GitMessage, GitNamed, GitRemoteAdd,
    GitRemoteRef, GitRemoteTags, GitRevision, GitStashApply, GitStashDrop, GitStashPush,
    GitStashes, GitTagCreate, GitUndoCommit, HistoryDelete, HistoryFiles, HistoryLabel,
    HistoryLocate, HistoryRename, HistoryRestore, HistoryTarget, LogLimit, LogPattern,
    RepositoryMutation,
};
pub use line_counts::GitLineCounts;
use orchbee_connection_handshake::{
    AGENT_CONVERSATION_RECORD, FILES, FILES_EDIT, FILES_GRAPH, FILES_HISTORY, FILES_LINE_COUNTS,
    FILES_SEARCH,
};
pub use search::{
    SearchCloseCache, SearchFindFiles, SearchFindNames, SearchFolder, SearchGlob, SearchNameKind,
    SearchPreview, SearchRequest, SearchText,
};
use serde::{Deserialize, Deserializer, Serialize};

use crate::{
    identity::{HistoryEntryId, PromptId, RequestId, SessionId, TransferId, WorkspaceId},
    json::{read_value, strict_object},
    link::GrantClass,
    value::{
        CommitName, Counter, EncodingName, FilePath, GitName, Integer, InvalidValue, List,
        PageCursor, SafeInteger, Text, is_false, some,
    },
};

/// The `client-server` capability that adds an operation, which the connection's handshake answer
/// must list before the Server relays its requests.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum FilesCapability {
    /// `agent-conversation-record`: following the record an Agent keeps of the conversation a
    /// Client shows, which the Server names on the connection's Panel Agent `conversation` stream.
    AgentConversation,
    /// `files`, batch ①: browsing, reads, opened files, watching, source control and outcomes.
    Files,
    /// `files-edit`, batch ②: writes, file operations, delete and undo, clipboard sources,
    /// import, export and the Save As picker.
    FilesEdit,
    /// `files-search`, batch ③: text search, and Quick Open's file lists, typed paths and picked
    /// files.
    FilesSearch,
    /// `files-history`, batch ④: Local History, and the Git history, blame, branch, merge,
    /// rebase, cherry-pick, stash, tag and remote operations.
    FilesHistory,
    /// `files-graph`: a repository's whole history as one snapshot, what a view of it reads of
    /// commits, tags and comparisons, and the writes it starts from them.
    FilesGraph,
    /// `files-line-counts`: how many lines each uncommitted change adds and removes.
    FilesLineCounts,
}

impl FilesCapability {
    /// The registry's name of the capability.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::AgentConversation => AGENT_CONVERSATION_RECORD,
            Self::Files => FILES,
            Self::FilesEdit => FILES_EDIT,
            Self::FilesSearch => FILES_SEARCH,
            Self::FilesHistory => FILES_HISTORY,
            Self::FilesGraph => FILES_GRAPH,
            Self::FilesLineCounts => FILES_LINE_COUNTS,
        }
    }
}

/// How an operation's Client stream runs.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum OperationStream {
    /// One Request, one Result or Chunk, then the close.
    Request,
    /// One subscribing Request, a Snapshot, then Updates until either side closes.
    Events,
}

/// Why a Request record's JSON was refused.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum RequestError {
    /// `op` names no operation this build serves; the stream closes as unsupported.
    Unsupported,
    /// The JSON is malformed or breaks its operation's rules; the stream closes as an invalid
    /// request.
    Invalid,
}

impl std::fmt::Display for RequestError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(match self {
            Self::Unsupported => "unsupported File Bar operation",
            Self::Invalid => "invalid File Bar request",
        })
    }
}

impl std::error::Error for RequestError {}

macro_rules! operations {
    ($(
        $(#[$meta:meta])*
        $variant:ident($request:ty) = $name:literal, $capability:ident, $stream:ident,
            $grant:ident, $closed:literal;
    )+) => {
        /// Every operation the File Bar capabilities serve.
        #[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
        pub enum Operation {
            $($(#[$meta])* $variant,)+
        }

        impl Operation {
            /// Every operation, in the order the conformance corpus lists them.
            pub const ALL: &[Self] = &[$(Self::$variant,)+];

            /// The `op` that names the operation.
            #[must_use]
            pub const fn name(self) -> &'static str {
                match self {
                    $(Self::$variant => $name,)+
                }
            }

            /// The operation `op` names, if this build serves it.
            #[must_use]
            pub fn from_name(name: &str) -> Option<Self> {
                Self::ALL.iter().copied().find(|operation| operation.name() == name)
            }

            /// The capability that adds the operation; a request may need `files-edit`,
            /// `files-search` or `files-history` beyond it, as [`FilesRequest::capability`] says.
            #[must_use]
            pub const fn capability(self) -> FilesCapability {
                match self {
                    $(Self::$variant => FilesCapability::$capability,)+
                }
            }

            /// How the operation's stream runs; a request on a stream of the other mode is
            /// invalid.
            #[must_use]
            pub const fn stream(self) -> OperationStream {
                match self {
                    $(Self::$variant => OperationStream::$stream,)+
                }
            }

            /// The least Session grant the requesting connection must hold.
            #[must_use]
            pub const fn grant(self) -> GrantClass {
                match self {
                    $(Self::$variant => GrantClass::$grant,)+
                }
            }

            /// Whether the request may name a Workspace of the Session that has closed, where
            /// only the files its connection was granted remain in scope.
            #[must_use]
            pub const fn after_close(self) -> bool {
                match self {
                    $(Self::$variant => $closed,)+
                }
            }
        }

        /// One Request record's JSON body.
        #[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
        #[serde(tag = "op")]
        pub enum FilesRequest {
            $($(#[$meta])* #[serde(rename = $name)] $variant($request),)+
        }

        impl FilesRequest {
            /// The requested operation.
            #[must_use]
            pub const fn operation(&self) -> Operation {
                match self {
                    $(Self::$variant(_) => Operation::$variant,)+
                }
            }

            /// The Workspace the request names.
            #[must_use]
            pub const fn workspace(&self) -> WorkspaceId {
                match self {
                    $(Self::$variant(request) => request.workspace_id,)+
                }
            }
        }
    };
}

impl FilesRequest {
    /// The capability the request needs: its operation's, or the one that adds what a `files`
    /// operation names: `files-edit` for a Save As destination or an export, `files-search` for
    /// a path typed or picked in Quick Open, and `files-history` for a Local History entry.
    #[must_use]
    pub const fn capability(&self) -> FilesCapability {
        match self {
            Self::FsGrant(FsGrant {
                source: GrantSource::SaveAs,
                ..
            })
            | Self::FsRead(FsRead {
                source: ReadSource::Export { .. },
                ..
            }) => FilesCapability::FilesEdit,
            Self::FsGrant(FsGrant {
                source: GrantSource::QuickOpen,
                ..
            })
            | Self::FsStat(FsStat {
                source: Some(StatSource::QuickOpen),
                ..
            }) => FilesCapability::FilesSearch,
            Self::FsRead(FsRead {
                source: ReadSource::History { .. },
                ..
            }) => FilesCapability::FilesHistory,
            request => request.operation().capability(),
        }
    }
}

operations! {
    /// The size of an Agent's record that the connection's Panel Agent `conversation` stream
    /// names, then each change of it, while the connection shows that conversation.
    FsFollow(PathRequest) = "fs.follow", AgentConversation, Events, TerminalCreate, false;
    /// Root facts, then the changes of the folders the connection loaded and the files it opened.
    FsSubscribe(WorkspaceRequest) = "fs.subscribe", Files, Events, TerminalCreate, false;
    /// One page of a directory's entries; loads the directory for change delivery.
    FsList(FsList) = "fs.list", Files, Request, TerminalCreate, false;
    /// Unloads directories.
    FsRelease(PathsRequest) = "fs.release", Files, Request, TerminalCreate, false;
    /// Starts the Workspace's watching again, as if nothing had failed or been refused.
    FsRewatch(WorkspaceRequest) = "fs.rewatch", Files, Request, TerminalCreate, false;
    /// The entries of paths, or why each has none.
    FsStat(FsStat) = "fs.stat", Files, Request, TerminalCreate, true;
    /// Grants the connection one opened file.
    FsGrant(FsGrant) = "fs.grant", Files, Request, TerminalCreate, false;
    /// Withdraws opened-file grants.
    FsUngrant(PathsRequest) = "fs.ungrant", Files, Request, TerminalCreate, true;
    /// Opens a read transfer of a file, of one file of an export, or of a Local History entry.
    FsRead(FsRead) = "fs.read", Files, Request, TerminalCreate, true;
    /// One chunk of an open read transfer.
    FsReadChunk(FsReadChunk) = "fs.read-chunk", Files, Request, TerminalCreate, true;
    /// The encoding a file's content suggests.
    FsGuessEncoding(PathRequest) = "fs.guess-encoding", Files, Request, TerminalCreate, true;
    /// Ends a transfer and frees what it holds.
    TransferClose(TransferRequest) = "transfer.close", Files, Request, TerminalCreate, true;
    /// The Workspace's source control summary, then every change of it.
    ScmSubscribe(WorkspaceRequest) = "scm.subscribe", Files, Events, TerminalCreate, false;
    /// One page of a repository's status at a revision.
    GitStatusPage(GitStatusPage) = "git.status-page", Files, Request, TerminalCreate, false;
    /// Opens a read transfer of a file's content at a reference.
    GitShow(GitShow) = "git.show", Files, Request, TerminalCreate, false;
    /// Which paths the repository ignores.
    GitCheckIgnore(GitCheckIgnore) = "git.check-ignore", Files, Request, TerminalCreate, false;
    /// Whether the current branch looks rebased since what it tracks got its commits.
    GitCheckRebased(RepositoryRequest) = "git.check-rebased", Files, Request, TerminalCreate, false;
    /// One page of a repository's references, and its remotes.
    GitRefs(GitRefs) = "git.refs", Files, Request, TerminalCreate, false;
    /// The user name and email the repository's configuration sets.
    GitUserConfig(RepositoryRequest) = "git.user-config", Files, Request, TerminalCreate, false;
    /// What an empty commit message starts with.
    GitCommitTemplate(RepositoryRequest) = "git.commit-template", Files, Request, TerminalCreate,
        false;
    /// The Workspace's Git Output from a cursor.
    GitOutput(GitOutput) = "git.output", Files, Request, TerminalCreate, false;
    /// Stages paths.
    GitStage(GitPaths) = "git.stage", Files, Request, Lifecycle, false;
    /// Unstages paths.
    GitUnstage(GitPaths) = "git.unstage", Files, Request, Lifecycle, false;
    /// Discards working-tree changes of paths.
    GitDiscard(GitPaths) = "git.discard", Files, Request, Lifecycle, false;
    /// Replaces a path's index content with the transfer's Puts.
    GitStageContent(GitStageContent) = "git.stage-content", Files, Request, Lifecycle, false;
    /// Removes untracked paths.
    GitClean(GitClean) = "git.clean", Files, Request, Lifecycle, false;
    /// Commits.
    GitCommit(GitCommit) = "git.commit", Files, Request, Lifecycle, false;
    /// Fetches.
    GitFetch(GitFetch) = "git.fetch", Files, Request, Lifecycle, false;
    /// Pulls.
    GitPull(GitPull) = "git.pull", Files, Request, Lifecycle, false;
    /// Pulls, then pushes.
    GitSync(GitSync) = "git.sync", Files, Request, Lifecycle, false;
    /// Pushes.
    GitPush(GitPush) = "git.push", Files, Request, Lifecycle, false;
    /// Creates a repository.
    GitInit(GitPath) = "git.init", Files, Request, Lifecycle, false;
    /// Adds a repository to the user's `safe.directory`.
    GitMarkSafe(GitPath) = "git.mark-safe", Files, Request, Lifecycle, false;
    /// Reads a displayed repository's status again now.
    GitRefresh(RepositoryRequest) = "git.refresh", Files, Request, TerminalCreate, false;
    /// Admits a repository above the root or an opened file after the user's consent.
    RepositoryConsent(RepositoryRequest) = "repository.consent", Files, Request, TerminalCreate,
        false;
    /// Withdraws a repository's consent.
    RepositoryClose(RepositoryRequest) = "repository.close", Files, Request, TerminalCreate, false;
    /// The credential, host-key and editor prompts routed to the connection.
    RelaySubscribe(WorkspaceRequest) = "relay.subscribe", Files, Events, TerminalCreate, false;
    /// Answers a prompt.
    RelayAnswer(RelayAnswer) = "relay.answer", Files, Request, Lifecycle, false;
    /// Whether the connection's window has focus, which status refreshes wait for.
    ClientFocus(ClientFocus) = "client.focus", Files, Request, TerminalCreate, false;
    /// How an earlier mutation ended.
    RequestOutcome(RequestOutcome) = "request.outcome", Files, Request, TerminalCreate, true;
    /// Replaces a file's content with the transfer's Puts, or creates the file.
    FsWrite(FsWrite) = "fs.write", FilesEdit, Request, Lifecycle, true;
    /// Creates an empty file or directory.
    FsCreate(FsCreate) = "fs.create", FilesEdit, Request, Lifecycle, false;
    /// Renames an item.
    FsRename(FsRename) = "fs.rename", FilesEdit, Request, Lifecycle, false;
    /// Moves items into a directory.
    FsMove(FsTransfer) = "fs.move", FilesEdit, Request, Lifecycle, false;
    /// Copies items into a directory.
    FsCopy(FsTransfer) = "fs.copy", FilesEdit, Request, Lifecycle, false;
    /// Which names exist in a directory.
    FsExists(FsExists) = "fs.exists", FilesEdit, Request, TerminalCreate, false;
    /// Moves items to the trash or removes them, first keeping an undo stash on request.
    FsDelete(FsDelete) = "fs.delete", FilesEdit, Request, Lifecycle, false;
    /// Recreates what an undo stash holds.
    FsRestore(FsRestore) = "fs.restore", FilesEdit, Request, Lifecycle, false;
    /// Replaces the items the connection's clipboard holds.
    FsClipboard(FsClipboard) = "fs.clipboard", FilesEdit, Request, TerminalCreate, false;
    /// Opens an import into a directory with its first items.
    FsImportBegin(FsImportBegin) = "fs.import-begin", FilesEdit, Request, Lifecycle, false;
    /// Adds items to an open import.
    FsImportItems(FsImportItems) = "fs.import-items", FilesEdit, Request, Lifecycle, false;
    /// Brings one file of an open import with the transfer's Puts.
    FsImportFile(FsImportFile) = "fs.import-file", FilesEdit, Request, Lifecycle, false;
    /// Ends an import.
    FsImportEnd(FsImportEnd) = "fs.import-end", FilesEdit, Request, Lifecycle, false;
    /// Opens an export of items to download.
    FsExportBegin(FsExportBegin) = "fs.export-begin", FilesEdit, Request, TerminalCreate, false;
    /// One page of an open export's entries.
    FsExportEntries(FsExportEntries) = "fs.export-entries", FilesEdit, Request, TerminalCreate,
        false;
    /// Opens a Save As picker session.
    PickerOpen(PickerRequest) = "picker.open", FilesEdit, Request, TerminalCreate, false;
    /// One page of any directory's entries for an open picker.
    PickerList(PickerList) = "picker.list", FilesEdit, Request, TerminalCreate, false;
    /// Ends a picker session.
    PickerClose(PickerRequest) = "picker.close", FilesEdit, Request, TerminalCreate, false;
    /// Opens a read transfer of the shape of a repository's whole history.
    GitGraph(GitGraph) = "git.graph", FilesGraph, Request, TerminalCreate, false;
    /// What a row says of each named commit.
    GitCommits(GitCommits) = "git.commits", FilesGraph, Request, TerminalCreate, false;
    /// Everything a commit says of itself.
    GitCommitDetails(GitCommitDetails) = "git.commit-details", FilesGraph, Request,
        TerminalCreate, false;
    /// Who made a tag, and its message.
    GitTagDetails(GitTagDetails) = "git.tag-details", FilesGraph, Request, TerminalCreate, false;
    /// One page of the paths that differ between two versions.
    GitCompare(GitCompare) = "git.compare", FilesGraph, Request, TerminalCreate, false;
    /// One page of the commits that meet criteria.
    GitFindCommits(GitFindCommits) = "git.find-commits", FilesGraph, Request, TerminalCreate,
        false;
    /// What a merge would conflict in.
    GitPreviewMerge(GitPreviewMerge) = "git.preview-merge", FilesGraph, Request, TerminalCreate,
        false;
    /// Where HEAD or a branch was before.
    GitReflog(GitReflog) = "git.reflog", FilesGraph, Request, TerminalCreate, false;
    /// The repository's working trees.
    GitWorktrees(GitWorktrees) = "git.worktrees", FilesGraph, Request, TerminalCreate, false;
    /// Points the current branch at another commit.
    GitReset(GitReset) = "git.reset", FilesGraph, Request, Lifecycle, false;
    /// Reverts commits.
    GitRevert(GitRevert) = "git.revert", FilesGraph, Request, Lifecycle, false;
    /// Applies commits to the current branch.
    GitPick(GitPick) = "git.pick", FilesGraph, Request, Lifecycle, false;
    /// Merges a revision into the current branch in the way asked for.
    GitMergeWith(GitMergeWith) = "git.merge-with", FilesGraph, Request, Lifecycle, false;
    /// Rebases the current branch, or its last commits, onto a revision.
    GitRebaseOnto(GitRebaseOnto) = "git.rebase-onto", FilesGraph, Request, Lifecycle, false;
    /// Reorders, rewords, joins and drops commits of the current branch.
    GitRewrite(GitRewrite) = "git.rewrite", FilesGraph, Request, Lifecycle, false;
    /// Continues or ends a merge, rebase, cherry-pick or revert that stopped.
    GitSequence(GitSequence) = "git.sequence", FilesGraph, Request, Lifecycle, false;
    /// Points a branch no working tree has checked out at another commit.
    GitBranchMove(GitBranchMove) = "git.branch-move", FilesGraph, Request, Lifecycle, false;
    /// Renames a branch.
    GitBranchRenameFrom(GitBranchRenameFrom) = "git.branch-rename-from", FilesGraph, Request,
        Lifecycle, false;
    /// Brings a branch that is not checked out forward to a remote's.
    GitBranchFetch(GitBranchFetch) = "git.branch-fetch", FilesGraph, Request, Lifecycle, false;
    /// Pushes branches, tags and commits to references of a remote, or deletes those.
    GitPushRefs(GitPushRefs) = "git.push-refs", FilesGraph, Request, Lifecycle, false;
    /// Sets the remote branch a branch follows, or that it follows none.
    GitBranchTrack(GitBranchTrack) = "git.branch-track", FilesGraph, Request, Lifecycle, false;
    /// Turns a stash into a branch.
    GitStashBranch(GitStashBranch) = "git.stash-branch", FilesGraph, Request, Lifecycle, false;
    /// Puts a dropped stash back.
    GitStashStore(GitStashStore) = "git.stash-store", FilesGraph, Request, Lifecycle, false;
    /// One page of a repository's commits.
    GitLog(GitLog) = "git.log", FilesHistory, Request, TerminalCreate, false;
    /// One page of which commit last changed each line of a file.
    GitBlame(GitBlame) = "git.blame", FilesHistory, Request, TerminalCreate, false;
    /// One page of the paths that changed from one commit to another.
    GitChanges(GitChanges) = "git.changes", FilesHistory, Request, TerminalCreate, false;
    /// The best common ancestor of two revisions.
    GitMergeBase(GitMergeBase) = "git.merge-base", FilesHistory, Request, TerminalCreate, false;
    /// One page of the stash list.
    GitStashes(GitStashes) = "git.stashes", FilesHistory, Request, TerminalCreate, false;
    /// One page of the tags a remote has.
    GitRemoteTags(GitRemoteTags) = "git.remote-tags", FilesHistory, Request, Lifecycle, false;
    /// Checks out a branch, a remote branch to track, or a commit.
    GitCheckout(GitCheckout) = "git.checkout", FilesHistory, Request, Lifecycle, false;
    /// Creates a branch.
    GitBranchCreate(GitBranchCreate) = "git.branch-create", FilesHistory, Request, Lifecycle,
        false;
    /// Deletes a branch.
    GitBranchDelete(GitBranchDelete) = "git.branch-delete", FilesHistory, Request, Lifecycle,
        false;
    /// Renames the current branch.
    GitBranchRename(GitNamed) = "git.branch-rename", FilesHistory, Request, Lifecycle, false;
    /// Sets the remote branch a branch tracks.
    GitBranchUpstream(GitBranchUpstream) = "git.branch-upstream", FilesHistory, Request,
        Lifecycle, false;
    /// Deletes a branch on a remote.
    GitBranchDeleteRemote(GitRemoteRef) = "git.branch-delete-remote", FilesHistory, Request,
        Lifecycle, false;
    /// Merges a revision into the current branch.
    GitMerge(GitRevision) = "git.merge", FilesHistory, Request, Lifecycle, false;
    /// Rebases the current branch onto a revision.
    GitRebase(GitRevision) = "git.rebase", FilesHistory, Request, Lifecycle, false;
    /// Applies a commit to the current branch.
    GitCherryPick(GitRevision) = "git.cherry-pick", FilesHistory, Request, Lifecycle, false;
    /// Ends a merge, rebase or cherry-pick that stopped.
    GitAbort(GitAbort) = "git.abort", FilesHistory, Request, Lifecycle, false;
    /// Undoes the last commit, keeping its changes staged.
    GitUndoCommit(GitUndoCommit) = "git.undo-commit", FilesHistory, Request, Lifecycle, false;
    /// Stashes the working tree's changes.
    GitStashPush(GitStashPush) = "git.stash-push", FilesHistory, Request, Lifecycle, false;
    /// Applies a stash and keeps it.
    GitStashApply(GitStashApply) = "git.stash-apply", FilesHistory, Request, Lifecycle, false;
    /// Applies a stash and drops it.
    GitStashPop(GitStashApply) = "git.stash-pop", FilesHistory, Request, Lifecycle, false;
    /// Drops a stash.
    GitStashDrop(GitStashDrop) = "git.stash-drop", FilesHistory, Request, Lifecycle, false;
    /// Drops every stash.
    GitStashClear(RepositoryMutation) = "git.stash-clear", FilesHistory, Request, Lifecycle,
        false;
    /// Creates a tag.
    GitTagCreate(GitTagCreate) = "git.tag-create", FilesHistory, Request, Lifecycle, false;
    /// Deletes a tag.
    GitTagDelete(GitNamed) = "git.tag-delete", FilesHistory, Request, Lifecycle, false;
    /// Deletes a tag on a remote.
    GitTagDeleteRemote(GitRemoteRef) = "git.tag-delete-remote", FilesHistory, Request,
        Lifecycle, false;
    /// Adds a remote.
    GitRemoteAdd(GitRemoteAdd) = "git.remote-add", FilesHistory, Request, Lifecycle, false;
    /// Removes a remote.
    GitRemoteRemove(GitNamed) = "git.remote-remove", FilesHistory, Request, Lifecycle, false;
    /// A file's Local History entries.
    HistoryList(PathRequest) = "history.list", FilesHistory, Request, TerminalCreate, true;
    /// One page of the files in scope that have Local History.
    HistoryFiles(HistoryFiles) = "history.files", FilesHistory, Request, TerminalCreate, false;
    /// Where a Local History entry's content is kept.
    HistoryLocate(HistoryLocate) = "history.locate", FilesHistory, Request, TerminalCreate, true;
    /// Copies a Local History entry's content over its file.
    HistoryRestore(HistoryRestore) = "history.restore", FilesHistory, Request, Lifecycle, true;
    /// Names a Local History entry.
    HistoryRename(HistoryRename) = "history.rename", FilesHistory, Request, Lifecycle, true;
    /// Deletes Local History entries of one file, or every entry.
    HistoryDelete(HistoryDelete) = "history.delete", FilesHistory, Request, Lifecycle, true;
    /// How many lines each uncommitted change adds and removes.
    GitLineCounts(GitLineCounts) = "git.line-counts", FilesLineCounts, Request, TerminalCreate,
        false;
    /// Starts a text search, whose results `search.next` takes.
    SearchText(SearchText) = "search.text", FilesSearch, Request, TerminalCreate, false;
    /// The next batch of a text search's results.
    SearchNext(SearchRequest) = "search.next", FilesSearch, Request, TerminalCreate, false;
    /// The best files of a Quick Open file list for a query, the list made first when not held.
    SearchFindFiles(SearchFindFiles) = "search.find-files", FilesSearch, Request, TerminalCreate,
        false;
    /// The files or directories of a file list whose names match a glob, the list made first when
    /// not held.
    SearchFindNames(SearchFindNames) = "search.find-names", FilesSearch, Request, TerminalCreate,
        false;
    /// Drops a file list.
    SearchCloseCache(SearchCloseCache) = "search.close-cache", FilesSearch, Request, TerminalCreate,
        true;
}

/// Reads one Request record's JSON body.
///
/// # Errors
///
/// [`RequestError::Unsupported`] for an `op` this build does not serve, and
/// [`RequestError::Invalid`] for anything else the operation's rules refuse, malformed JSON and
/// duplicate keys included.
pub fn parse_request(json: &[u8]) -> Result<FilesRequest, RequestError> {
    let object = strict_object(json).map_err(|_| RequestError::Invalid)?;
    match object.get("op").and_then(serde_json::Value::as_str) {
        Some(name) if Operation::from_name(name).is_some() => {
            read_value(&object).map_err(|_| RequestError::Invalid)
        }
        Some(_) => Err(RequestError::Unsupported),
        None => Err(RequestError::Invalid),
    }
}

/// The canonical JSON of `request`.
#[must_use]
pub fn encode_request(request: &FilesRequest) -> Vec<u8> {
    serde_json::to_vec(request).expect("every request value encodes as JSON")
}

/// A request that names only its Workspace.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct WorkspaceRequest {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
}

/// A request about up to 256 paths.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PathsRequest {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// 1 to 256 paths.
    pub paths: List<FilePath, 1, 256>,
}

/// Why `fs.stat` names a path the scope may not hold.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum StatSource {
    /// A path the user typed in Quick Open, which `files-search` adds: exactly one path, which
    /// may lie outside every member and is stated without being listed.
    QuickOpen,
    /// The places a file link the pointer rests on in a terminal may name: 1 to 3 paths, in the
    /// order following the link tries them, which may lie outside every member and are stated
    /// without being listed or granted.
    TerminalLink,
}

impl StatSource {
    /// How many paths one `fs.stat` from this source names at most.
    #[must_use]
    pub const fn maximum_paths(self) -> usize {
        match self {
            Self::QuickOpen => 1,
            Self::TerminalLink => 3,
        }
    }
}

/// `fs.stat`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireFsStat", into = "WireFsStat")]
pub struct FsStat {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// 1 to 256 paths; with a source, at most as many as it names.
    pub paths: List<FilePath, 1, 256>,
    /// Why a path outside the scope is named; absent for paths the scope holds.
    pub source: Option<StatSource>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireFsStat {
    workspace_id: WorkspaceId,
    paths: List<FilePath, 1, 256>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    source: Option<StatSource>,
}

impl TryFrom<WireFsStat> for FsStat {
    type Error = InvalidValue;

    fn try_from(wire: WireFsStat) -> Result<Self, InvalidValue> {
        if let Some(source) = wire.source
            && wire.paths.as_slice().len() > source.maximum_paths()
        {
            return Err(InvalidValue);
        }
        Ok(Self {
            workspace_id: wire.workspace_id,
            paths: wire.paths,
            source: wire.source,
        })
    }
}

impl From<FsStat> for WireFsStat {
    fn from(stat: FsStat) -> Self {
        Self {
            workspace_id: stat.workspace_id,
            paths: stat.paths,
            source: stat.source,
        }
    }
}

/// A request about one path.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PathRequest {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The path.
    pub path: FilePath,
}

/// A request about one transfer.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct TransferRequest {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The transfer.
    pub transfer: TransferId,
}

/// A request about one repository.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RepositoryRequest {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository's canonical toplevel path.
    pub repository: FilePath,
}

/// `fs.list`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct FsList {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The directory.
    pub path: FilePath,
    /// The previous page's continuation; absent for the first page.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub cursor: Option<PageCursor>,
    /// Also list the chain of single-child directories below the directory, up to 64 levels.
    #[serde(default, skip_serializing_if = "is_false")]
    pub single_child: bool,
    /// The directory or one above it: mark the entries ignored by the `.gitignore` files from there
    /// down to each listed directory.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub ignore_root: Option<FilePath>,
}

/// The gesture that opened a file, which `fs.grant` records.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum GrantSource {
    /// The Explorer or a source control view.
    Tree,
    /// A file link in a terminal.
    TerminalLink,
    /// A tab restored from layout memory, or one that another terminal's files opened.
    Restored,
    /// The operating system opened the file with Orchbee.
    OsOpen,
    /// A Save As destination the picker chose.
    SaveAs,
    /// One side of a diff.
    Diff,
    /// A file the user picked in Quick Open, typed or from its history, which `files-search`
    /// adds; it may lie outside every member, as a terminal link's file may.
    QuickOpen,
}

/// `fs.grant`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct FsGrant {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The file.
    pub path: FilePath,
    /// The gesture that opened it.
    pub source: GrantSource,
}

/// Whether a read decodes text.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ReadMode {
    /// Decoded to UTF-8, served in offset order.
    Text,
    /// The file's bytes, served in any order.
    Bytes,
}

/// The file `fs.read` reads.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ReadSource {
    /// The file at this path.
    Path(FilePath),
    /// The file entry `index` of an open export, which `files-edit` adds.
    Export {
        /// The export.
        export: SessionId,
        /// The entry's number.
        index: SafeInteger,
    },
    /// The content a Local History entry of the file at `path` keeps, which `files-history`
    /// adds.
    History {
        /// The file.
        path: FilePath,
        /// The entry.
        entry: HistoryEntryId,
    },
}

/// `fs.read`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireFsRead", into = "WireFsRead")]
pub struct FsRead {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The transfer the Client chose for the read.
    pub transfer: TransferId,
    /// The file.
    pub source: ReadSource,
    /// Whether the read decodes text.
    pub mode: ReadMode,
    /// The encoding to decode without a byte order mark; absent means UTF-8.
    pub encoding: Option<EncodingName>,
    /// Decode a binary file as text.
    pub force_text: bool,
    /// The largest file the Client accepts, in bytes; a larger one is `too-large`.
    pub limit: SafeInteger,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireFsRead {
    workspace_id: WorkspaceId,
    transfer: TransferId,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    path: Option<FilePath>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    export: Option<SessionId>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    index: Option<SafeInteger>,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    history: Option<HistoryEntryId>,
    mode: ReadMode,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    encoding: Option<EncodingName>,
    #[serde(default, skip_serializing_if = "is_false")]
    force_text: bool,
    limit: SafeInteger,
}

impl TryFrom<WireFsRead> for FsRead {
    type Error = InvalidValue;

    fn try_from(wire: WireFsRead) -> Result<Self, InvalidValue> {
        let source = match (wire.path, wire.export, wire.index, wire.history) {
            (Some(path), None, None, None) => ReadSource::Path(path),
            (None, Some(export), Some(index), None) => ReadSource::Export { export, index },
            (Some(path), None, None, Some(entry)) => ReadSource::History { path, entry },
            _ => return Err(InvalidValue),
        };
        Ok(Self {
            workspace_id: wire.workspace_id,
            transfer: wire.transfer,
            source,
            mode: wire.mode,
            encoding: wire.encoding,
            force_text: wire.force_text,
            limit: wire.limit,
        })
    }
}

impl From<FsRead> for WireFsRead {
    fn from(read: FsRead) -> Self {
        let (path, export, index, history) = match read.source {
            ReadSource::Path(path) => (Some(path), None, None, None),
            ReadSource::Export { export, index } => (None, Some(export), Some(index), None),
            ReadSource::History { path, entry } => (Some(path), None, None, Some(entry)),
        };
        Self {
            workspace_id: read.workspace_id,
            transfer: read.transfer,
            path,
            export,
            index,
            history,
            mode: read.mode,
            encoding: read.encoding,
            force_text: read.force_text,
            limit: read.limit,
        }
    }
}

/// A chunk length the Client chooses: 16 to 128 KiB.
pub type ChunkLength = Integer<16_384, 131_072>;

/// `fs.read-chunk`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct FsReadChunk {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The open transfer.
    pub transfer: TransferId,
    /// Where the chunk starts: in decoded UTF-8 output bytes for a text read, in file bytes for a
    /// byte read.
    pub offset: Counter,
    /// The most bytes the chunk carries.
    pub length: ChunkLength,
}

/// `git.status-page`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitStatusPage {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// The summary revision the pages belong to; a newer status makes it `stale-revision`.
    pub revision: Counter,
    /// The previous page's continuation; absent for the first page.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub cursor: Option<PageCursor>,
}

/// The version of a file `git.show` reads.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ShowRef {
    /// The commit `HEAD` names.
    Head,
    /// The index.
    Index,
    /// A conflicted file as both branches last had it.
    Base,
    /// A conflicted file as the current branch has it.
    Ours,
    /// A conflicted file as the other branch has it.
    Theirs,
    /// A commit.
    Commit(CommitName),
    /// The diff of a submodule's staged change.
    SubmoduleIndex,
    /// The diff of a submodule's change that is not staged.
    SubmoduleWorktree,
}

impl Serialize for ShowRef {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(match self {
            Self::Head => "HEAD",
            Self::Index => "index",
            Self::Base => "base",
            Self::Ours => "ours",
            Self::Theirs => "theirs",
            Self::Commit(commit) => commit.as_str(),
            Self::SubmoduleIndex => "submodule-index",
            Self::SubmoduleWorktree => "submodule-worktree",
        })
    }
}

impl<'de> Deserialize<'de> for ShowRef {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let text = String::deserialize(deserializer)?;
        match text.as_str() {
            "HEAD" => Ok(Self::Head),
            "index" => Ok(Self::Index),
            "base" => Ok(Self::Base),
            "ours" => Ok(Self::Ours),
            "theirs" => Ok(Self::Theirs),
            "submodule-index" => Ok(Self::SubmoduleIndex),
            "submodule-worktree" => Ok(Self::SubmoduleWorktree),
            _ => CommitName::new(text).map(Self::Commit).map_err(|_| {
                serde::de::Error::custom(
                    "HEAD, index, a side of a conflict, a full commit name or a submodule's change",
                )
            }),
        }
    }
}

/// `git.show`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitShow {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The transfer the Client chose for the read.
    pub transfer: TransferId,
    /// The repository.
    pub repository: FilePath,
    /// The version to read.
    #[serde(rename = "ref")]
    pub reference: ShowRef,
    /// The file.
    pub path: FilePath,
    /// Whether the read decodes text.
    pub mode: ReadMode,
    /// The encoding to decode without a byte order mark; absent means UTF-8.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub encoding: Option<EncodingName>,
    /// The largest content the Client accepts, in bytes.
    pub limit: SafeInteger,
}

/// `git.check-ignore`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitCheckIgnore {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// 1 to 1,000 paths.
    pub paths: List<FilePath, 1, 1000>,
}

/// `git.refs`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitRefs {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The repository.
    pub repository: FilePath,
    /// List the references of the newest commits first, each with its commit's facts and a branch
    /// with how far it is from its upstream; absent lists them by name.
    #[serde(default, skip_serializing_if = "is_false")]
    pub details: bool,
    /// The previous page's continuation; absent for the first page.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub cursor: Option<PageCursor>,
}

/// `git.output`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitOutput {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// Where to continue; absent for the oldest output the ring keeps.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub cursor: Option<Counter>,
}

/// `git.stage`, `git.unstage` and `git.discard`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitPaths {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// 1 to 256 paths.
    pub paths: List<FilePath, 1, 256>,
}

/// `git.stage-content`; the index content follows as the transfer's Puts: `size` bytes of UTF-8
/// text, the last flagged `commit`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitStageContent {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The transfer that carries the content.
    pub transfer: TransferId,
    /// The repository.
    pub repository: FilePath,
    /// The file.
    pub path: FilePath,
    /// The UTF-8 bytes the Puts carry.
    pub size: SafeInteger,
    /// The encoding the index takes the text in; absent means UTF-8.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub encoding: Option<EncodingName>,
    /// Start UTF-8 content with a byte order mark; UTF-16 always starts with one and other
    /// encodings never do.
    #[serde(default, skip_serializing_if = "is_false")]
    pub bom: bool,
}

/// How `git.clean` removes untracked paths.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum CleanMode {
    /// To the machine's trash.
    Trash,
    /// Permanently.
    Permanent,
}

/// `git.clean`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitClean {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// 1 to 256 untracked paths.
    pub paths: List<FilePath, 1, 256>,
    /// How they are removed.
    pub mode: CleanMode,
}

/// Where a commit's message comes from.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum CommitMessage {
    /// This text, at most 16 KiB.
    Text(Text<0, 16_384>),
    /// The relay's editor prompt.
    Editor,
}

/// Which changes a commit includes beyond the index.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum CommitAll {
    /// The index only.
    None,
    /// Also every tracked change.
    Tracked,
    /// Also every untracked file.
    All,
}

/// `git.commit`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireGitCommit", into = "WireGitCommit")]
pub struct GitCommit {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// Where the message comes from.
    pub message: CommitMessage,
    /// Amend the last commit.
    pub amend: bool,
    /// Add a sign-off trailer.
    pub signoff: bool,
    /// Which changes beyond the index the commit includes.
    pub all: CommitAll,
    /// Skip the commit hooks.
    pub no_verify: bool,
    /// Commit without a change too.
    pub allow_empty: bool,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireGitCommit {
    workspace_id: WorkspaceId,
    request_id: RequestId,
    repository: FilePath,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    message: Option<Text<0, 16_384>>,
    #[serde(default, skip_serializing_if = "is_false")]
    editor: bool,
    amend: bool,
    signoff: bool,
    all: CommitAll,
    no_verify: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    allow_empty: bool,
}

impl TryFrom<WireGitCommit> for GitCommit {
    type Error = InvalidValue;

    fn try_from(wire: WireGitCommit) -> Result<Self, InvalidValue> {
        let message = match (wire.message, wire.editor) {
            (Some(text), false) => CommitMessage::Text(text),
            (None, true) => CommitMessage::Editor,
            _ => return Err(InvalidValue),
        };
        Ok(Self {
            workspace_id: wire.workspace_id,
            request_id: wire.request_id,
            repository: wire.repository,
            message,
            amend: wire.amend,
            signoff: wire.signoff,
            all: wire.all,
            no_verify: wire.no_verify,
            allow_empty: wire.allow_empty,
        })
    }
}

impl From<GitCommit> for WireGitCommit {
    fn from(commit: GitCommit) -> Self {
        let (message, editor) = match commit.message {
            CommitMessage::Text(text) => (Some(text), false),
            CommitMessage::Editor => (None, true),
        };
        Self {
            workspace_id: commit.workspace_id,
            request_id: commit.request_id,
            repository: commit.repository,
            message,
            editor,
            amend: commit.amend,
            signoff: commit.signoff,
            all: commit.all,
            no_verify: commit.no_verify,
            allow_empty: commit.allow_empty,
        }
    }
}

/// Which remotes `git.fetch` fetches.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum FetchRemotes {
    /// The branch's default remote.
    Default,
    /// This remote.
    Remote(GitName),
    /// Every remote.
    All,
}

/// `git.fetch`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireGitFetch", into = "WireGitFetch")]
pub struct GitFetch {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// Which remotes to fetch.
    pub remotes: FetchRemotes,
    /// Prune remote-tracking references that no longer exist.
    pub prune: bool,
    /// An automatic fetch, which never prompts.
    pub background: bool,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireGitFetch {
    workspace_id: WorkspaceId,
    request_id: RequestId,
    repository: FilePath,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    remote: Option<GitName>,
    #[serde(default, skip_serializing_if = "is_false")]
    all: bool,
    prune: bool,
    background: bool,
}

impl TryFrom<WireGitFetch> for GitFetch {
    type Error = InvalidValue;

    fn try_from(wire: WireGitFetch) -> Result<Self, InvalidValue> {
        let remotes = match (wire.remote, wire.all) {
            (None, false) => FetchRemotes::Default,
            (Some(remote), false) => FetchRemotes::Remote(remote),
            (None, true) => FetchRemotes::All,
            (Some(_), true) => return Err(InvalidValue),
        };
        Ok(Self {
            workspace_id: wire.workspace_id,
            request_id: wire.request_id,
            repository: wire.repository,
            remotes,
            prune: wire.prune,
            background: wire.background,
        })
    }
}

impl From<GitFetch> for WireGitFetch {
    fn from(fetch: GitFetch) -> Self {
        let (remote, all) = match fetch.remotes {
            FetchRemotes::Default => (None, false),
            FetchRemotes::Remote(remote) => (Some(remote), false),
            FetchRemotes::All => (None, true),
        };
        Self {
            workspace_id: fetch.workspace_id,
            request_id: fetch.request_id,
            repository: fetch.repository,
            remote,
            all,
            prune: fetch.prune,
            background: fetch.background,
        }
    }
}

/// The remote branch a pull takes.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PullSource {
    /// The remote.
    pub remote: GitName,
    /// The branch on the remote.
    pub branch: GitName,
}

/// `git.pull`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitPull {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// What it pulls; absent pulls the current branch's upstream.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub from: Option<PullSource>,
    /// Rebase instead of merging.
    pub rebase: bool,
}

/// `git.sync`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitSync {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// Rebase instead of merging.
    pub rebase: bool,
}

/// How `git.push` may replace remote history.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum PushForce {
    /// Never.
    None,
    /// Only when the remote is where the last fetch saw it.
    Lease,
    /// Always.
    Force,
}

/// `git.push`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitPush {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The repository.
    pub repository: FilePath,
    /// The remote; absent for the branch's upstream.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub remote: Option<GitName>,
    /// The branch; absent for the current one.
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    pub branch: Option<GitName>,
    /// Set the pushed branch's upstream, which publishes it.
    pub set_upstream: bool,
    /// How remote history may be replaced.
    pub force: PushForce,
    /// Push tags too.
    pub tags: bool,
}

/// `git.init` and `git.mark-safe`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct GitPath {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation's identity.
    pub request_id: RequestId,
    /// The directory.
    pub path: FilePath,
}

/// What the user answered a prompt.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PromptAnswer {
    /// This text, at most 4 KiB; never logged, persisted or echoed.
    Value(Text<0, 4096>),
    /// Nothing: an empty credential, or the editor's tab closed.
    Empty,
    /// The user cancelled the operation.
    Cancelled,
}

/// `relay.answer`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(try_from = "WireRelayAnswer", into = "WireRelayAnswer")]
pub struct RelayAnswer {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The prompt.
    pub prompt: PromptId,
    /// The answer.
    pub answer: PromptAnswer,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireRelayAnswer {
    workspace_id: WorkspaceId,
    prompt: PromptId,
    #[serde(
        default,
        deserialize_with = "some",
        skip_serializing_if = "Option::is_none"
    )]
    value: Option<Text<0, 4096>>,
    #[serde(default, skip_serializing_if = "is_false")]
    cancelled: bool,
}

impl TryFrom<WireRelayAnswer> for RelayAnswer {
    type Error = InvalidValue;

    fn try_from(wire: WireRelayAnswer) -> Result<Self, InvalidValue> {
        let answer = match (wire.value, wire.cancelled) {
            (Some(value), false) => PromptAnswer::Value(value),
            (None, false) => PromptAnswer::Empty,
            (None, true) => PromptAnswer::Cancelled,
            (Some(_), true) => return Err(InvalidValue),
        };
        Ok(Self {
            workspace_id: wire.workspace_id,
            prompt: wire.prompt,
            answer,
        })
    }
}

impl From<RelayAnswer> for WireRelayAnswer {
    fn from(answer: RelayAnswer) -> Self {
        let (value, cancelled) = match answer.answer {
            PromptAnswer::Value(value) => (Some(value), false),
            PromptAnswer::Empty => (None, false),
            PromptAnswer::Cancelled => (None, true),
        };
        Self {
            workspace_id: answer.workspace_id,
            prompt: answer.prompt,
            value,
            cancelled,
        }
    }
}

/// `client.focus`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ClientFocus {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// Whether the connection's window has focus.
    pub focused: bool,
}

/// `request.outcome`.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RequestOutcome {
    /// The Workspace.
    pub workspace_id: WorkspaceId,
    /// The mutation.
    pub request_id: RequestId,
}
