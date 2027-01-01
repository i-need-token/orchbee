//! The File Bar's wire contracts: OBFB, the records File Bar traffic carries inside the Client
//! multiplex, with the strict JSON of every `files`, `files-edit`, `files-graph`, `files-history`,
//! `files-line-counts` and `files-search` operation, and OBFL, the private link between a Server and
//! the `orchbee-files` process it admitted, with what it answers about the use of a machine's
//! Agents. Values are validated at decoding, so a decoded value is valid wherever the protocol
//! carries it. Callers own transport, deadlines, admission and scope; decoding a value grants no
//! authority.

mod identity;
mod json;
mod link;
mod notice;
mod record;
mod reply;
mod request;
mod usage;
mod value;

pub use identity::HistoryEntryId;
pub use identity::{
    CacheId, CallId, ConnectionId, InvalidIdentity, LaneId, LinkToken, PromptId, RequestId,
    SearchId, SessionId, StashId, TransferId, WorkspaceId,
};
pub use link::{
    AgentRun, BuildIdentity, CallClose, DrainReason, Follows, FrameKind, GrantClass, LINK_MAGIC,
    LINK_VERSION, LinkError, LinkFrame, LinkHello, LinkMessage, LinkRefusal, LinkRequest, LinkSide,
    MAXIMUM_ANSWER_BYTES, MAXIMUM_ENVIRONMENT_BYTES, MAXIMUM_LINK_PAYLOAD_BYTES,
    MAXIMUM_ROOT_BYTES, MAXIMUM_RUN_PROCESSES, MAXIMUM_TOLD_BYTES, MAXIMUM_USED_BYTES,
    MAXIMUM_VERSION_BYTES, RunAnswer, RunProcess, ScopeUpdate, WorkspaceScope, decode_link_message,
    encode_link_message, read_link_message, write_link_message,
};
pub use notice::{
    BusyOperation, Change, ChangeKind, FilesNotice, FollowState, FsSnapshot, FsUpdate, GitProgram,
    GitState, Head, NoticeKind, OperatingSystem, Prompt, PromptKind, RelaySnapshot, RelayUpdate,
    RepositoryKind, RepositoryOperation, Root, ScmRepository, ScmSubmodules, ScmSummary, Separator,
    StatusCounts, Upstream, WatchState, encode_notice, parse_notice,
};
pub use record::{
    Chunk, ChunkEnd, FilesRecord, LineEnding, MAXIMUM_DATA_BYTES, MAXIMUM_REPLY_BYTES,
    MAXIMUM_REQUEST_BYTES, Put, PutEnd, RECORD_MAGIC, RECORD_VERSION, RecordError, RecordPlace,
    check_files_record, decode_files_record, encode_files_record, is_files_record,
};
pub use reply::{
    BlameCommit, BlameRange, GitBlameResult, GitChange, GitChangeKind, GitChangesResult,
    GitLogCommit, GitLogResult, GitMergeBaseResult, GitRemoteTag, GitRemoteTagsResult, GitStash,
    GitStashesResult, GitStatistics, HistoryEntry, HistoryFilesResult, HistoryListResult,
    HistoryLocateResult, HistorySource,
};
pub use reply::{
    Descendant, Empty, Entry, EntryKind, ErrorCode, ErrorReply, ExportEntry, ExportFacts,
    ExportKind, FilesError, FilesReply, FsDeleteResult, FsEntryResult, FsExistsResult,
    FsExportEntriesResult, FsGrantResult, FsImportFileResult, FsImportResult, FsListResult,
    FsStatResult, FsTransferResult, FsWriteResult, GitCheckIgnoreResult, GitCheckRebasedResult,
    GitCommitResult, GitCommitTemplateResult, GitInitResult, GitOutputResult, GitRef,
    GitRefsResult, GitRemote, GitStatusPageResult, GitUserConfigResult, GuessEncodingResult,
    ImportOutcome, MutationReply, MutationState, PathItem, PathItemsResult, PickerListResult,
    PickerOpenResult, ReadResult, RefDetails, RefKind, RefTracking, RefUpstream,
    RequestOutcomeResult, StatItem, StatusCode, StatusEntry, TransferItem, encode_reply,
    parse_reply,
};
pub use reply::{
    FoundFile, SearchContextLine, SearchFile, SearchFindFilesResult, SearchFindNamesResult,
    SearchMatch, SearchNextResult, SearchRange, SearchSpan,
};
pub use reply::{
    GitCommitDetailsResult, GitCommitSummary, GitCommitsResult, GitFindCommitsResult,
    GitPreviewMergeResult, GitReflogEntry, GitReflogResult, GitTagDetailsResult, GitWorktree,
    GitWorktreesResult, MergePreview,
};
pub use reply::{GitLineCount, GitLineCountsResult};
pub use request::GitLineCounts;
pub use request::{
    AbortOperation, GitAbort, GitBlame, GitBranchCreate, GitBranchDelete, GitBranchUpstream,
    GitChanges, GitCheckout, GitLog, GitMergeBase, GitMessage, GitNamed, GitRemoteAdd,
    GitRemoteRef, GitRemoteTags, GitRevision, GitStashApply, GitStashDrop, GitStashPush,
    GitStashes, GitTagCreate, GitUndoCommit, HistoryDelete, HistoryFiles, HistoryLabel,
    HistoryLocate, HistoryRename, HistoryRestore, HistoryTarget, LogLimit, LogPattern,
    RepositoryMutation,
};
pub use request::{
    AppliedCommits, CommitCriteria, FastForward, GitBranchFetch, GitBranchMove,
    GitBranchRenameFrom, GitBranchTrack, GitCommitDetails, GitCommits, GitCompare, GitFindCommits,
    GitGraph, GitMergeWith, GitPick, GitPreviewMerge, GitPushRefs, GitRebaseOnto, GitReflog,
    GitReset, GitRevert, GitRevisions, GitRewrite, GitSequence, GitStashBranch, GitStashStore,
    GitTagDetails, GitWorktrees, LoggedRefName, Mainline, PushRef, PushRefName, PushSource,
    ResetMode, RewriteAction, RewriteStep, RewriteSteps, SequenceAction, SequenceOperation,
    TagRefName, TrackedRefName,
};
pub use request::{
    ChunkLength, CleanMode, ClientFocus, CommitAll, CommitMessage, Conflict, CreateKind,
    DeleteMode, FetchRemotes, FilesCapability, FilesRequest, FsClipboard, FsCreate, FsDelete,
    FsExists, FsExportBegin, FsExportEntries, FsGrant, FsImportBegin, FsImportEnd, FsImportFile,
    FsImportItems, FsList, FsRead, FsReadChunk, FsRename, FsRestore, FsTransfer, FsWrite,
    GitCheckIgnore, GitClean, GitCommit, GitFetch, GitOutput, GitPath, GitPaths, GitPull, GitPush,
    GitRefs, GitShow, GitStageContent, GitStatusPage, GitSync, GrantSource, ImportItem, ImportKind,
    Operation, OperationStream, PathRequest, PathsRequest, PickerList, PickerRequest, PromptAnswer,
    PullSource, PushForce, ReadMode, ReadSource, RelayAnswer, RepositoryRequest, RequestError,
    RequestOutcome, ShowRef, TransferRequest, WorkspaceRequest, WriteHistory, WritePrecondition,
    encode_request, parse_request,
};
pub use request::{
    FsStat, SearchCloseCache, SearchFindFiles, SearchFindNames, SearchFolder, SearchGlob,
    SearchNameKind, SearchPreview, SearchRequest, SearchText, StatSource,
};
pub use usage::{
    MAXIMUM_USAGE_ANSWER_BYTES, MAXIMUM_USAGE_OFFSETS, MAXIMUM_USAGE_ROWS,
    MAXIMUM_USAGE_TITLE_BYTES, MAXIMUM_USAGE_TITLES, UsageAccount, UsageAllowances, UsageAnswer,
    UsageAsker, UsageConversation, UsageLimits, UsageMissing, UsageModel, UsageOffset, UsagePrice,
    UsageProgress, UsageProject, UsageQuestion, UsageReached, UsageRefusal, UsageReport, UsageRows,
    UsageSpeed, UsageWindow,
};
pub use value::{
    CommitName, Counter, EncodingName, FileName, FilePath, GitName, Integer, InvalidValue, List,
    MAXIMUM_PATH_BYTES, MAXIMUM_SAFE_INTEGER, PageCursor, RelativePath, SafeInteger, Sha256Digest,
    Signed, Text, Token,
};
