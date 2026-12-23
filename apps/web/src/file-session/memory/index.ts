/** The deterministic backend for tests and the website demo; a Server's sessions come from the wire adapters. */
export { MemoryFileSessionPort } from './MemoryFileSessionPort';
export { memoryCommitName } from './memory-git-history';
/** @internal A graph read from a history that a test wrote down; no production code makes one. */
export { memoryGitGraph } from './memory-git-history';
export type { MemoryGitCommit, MemoryGitHistory } from './memory-git-history';
