export { FileSessionRegistry, type FileSessionHold } from './FileSessionRegistry';
export { fileFolders } from './fileFolders';
export type { FileFolderEntries } from './fileFolders';
export type { FileResource } from './file-resource';
export {
	filePathChild,
	filePathName,
	filePathParent,
	isFilePathWithin,
	relativeFilePath,
} from './file-paths';
export { compareFilePaths, fileNameComparer } from './file-name-order';
export type { FileNameComparer } from './file-name-order';
export { filePathBatches } from './filePathBatches';
export { filePathKey } from './filePathKey';
export {
	FILE_RECORD_WORKSPACE_SHAPE,
	fileRecordWorkspace,
	isFileRecordOf,
	isFileRecordOfWorkspace,
} from './file-record-storage';
export type { FileRecordStorage } from './file-record-storage';
export { fileRequestId } from './fileRequestId';
export { isExcludedByDefault } from './isExcludedByDefault';
export { readFilePathRules } from './readFilePathRules';
export { readFileSnapshot } from './readFileSnapshot';
export { NO_FILE_TERMINAL } from './file-session-port';
export type {
	FileCapability,
	FileChange,
	FileRoot,
	FileRootEvent,
	FileSessionPort,
	FileWatchState,
	FileWorkspaceSession,
} from './file-session-port';
export type {
	FileContent,
	FileContentPort,
	FileContentVersion,
	FileHead,
	FileHeadRequest,
	FileReadOptions,
	FileWriteRequest,
	FileWritten,
} from './file-content-port';
export type { FilePathRules } from './file-resource';
export type { FileError, FileResult } from './file-error';
export type { FileGrantPort, FileGrantSource } from './file-grant-port';
export type {
	DesktopFileDownload,
	DesktopFileDownloads,
	DesktopFileHostPort,
	DesktopFrameKey,
	DesktopHeldEdit,
	DesktopHeldEdits,
	DesktopLeaveQuestion,
	DesktopLocalFileHost,
	DesktopQuitGuard,
} from './desktop-file-host-port';
export type { FileDeleted, FileMutationPort, FileTransferItem } from './file-mutation-port';
export type { FilePicker, FilePickerPort } from './file-picker-port';
export type { FileEntry, FileListPage, FileStatItem, FileTreePort } from './file-tree-port';
export { TERMINAL_LINK_PLACES } from './file-tree-port';
export type {
	FileFindResult,
	FileList,
	FileListQuery,
	FileNamesResult,
	FileSearchPort,
	FileTextContextLine,
	FileTextFile,
	FileTextMatch,
	FileTextQuery,
	FileTextRange,
	FileTextSearchEnd,
	FileTextSpan,
} from './file-search-port';
export type {
	FileExportFile,
	FileImportItem,
	FileImportOutcome,
	FileTransferPort,
} from './file-transfer-port';
export type { FileUndoElement, FileUndoOutcome, FileUndoStack, FileUndoStep } from './file-undo';
export type {
	GitBlameCommit,
	GitBlameRange,
	GitCommitChange,
	GitCommitDetails,
	GitCommitSearch,
	GitCommitSummary,
	GitCommitTemplate,
	GitComparedChange,
	GitLineCount,
	GitGraph,
	GitGraphCommits,
	GitGraphMutation,
	GitGraphRef,
	GitGraphStash,
	GitLogCommit,
	GitMergePreview,
	GitMutation,
	GitMutationOutput,
	GitPort,
	GitPrompt,
	GitPromptAnswer,
	GitPushedRef,
	GitRef,
	GitReflogEntry,
	GitRelayEvent,
	GitRemote,
	GitRemoteTag,
	GitRepositorySummary,
	GitRewriteStep,
	GitStash,
	GitStatistics,
	GitStatusEntry,
	GitRequestOutcome,
	GitSummary,
	GitSummaryEvent,
	GitTagDetails,
	GitWorktree,
} from './git-port';
export type { LocalHistoryEntry, LocalHistoryPort } from './local-history-port';
/** The deterministic backend for tests and the website demo; a Server's sessions come from the wire adapters. */
export { MemoryFileSessionPort, memoryCommitName } from './memory';
/** @internal A graph read from a history that a test wrote down; no production code makes one. */
export { memoryGitGraph } from './memory';
export type { MemoryGitCommit, MemoryGitHistory } from './memory';
