import type { FileResource } from '../file-session';

/** A file's text. */
export type FileTabFileInput = { readonly kind: 'file'; readonly resource: FileResource };

/**
 * What names a file's version to Git: the `HEAD` commit, the index, a conflict's base or one of its
 * two sides, a commit by its whole hash, or the text of a submodule's staged or unstaged change.
 */
export const FILE_GIT_REF =
	/^(?:HEAD|index|base|ours|theirs|submodule-index|submodule-worktree|[0-9a-f]{40}|[0-9a-f]{64})$/u;

/**
 * A file's content in a commit or the index of its repository or on a side of a conflict, or the text
 * of a submodule's change.
 */
interface FileGitVersion {
	readonly kind: 'git';
	/** As `FILE_GIT_REF` admits. */
	readonly ref: string;
	/** The repository's toplevel path, which names it to Git. */
	readonly repository: string;
	readonly resource: FileResource;
}

/** A file's content as an entry of its local history kept it. */
interface FileHistoryVersion {
	readonly entry: string;
	readonly kind: 'history';
	readonly resource: FileResource;
}

/** A file without content, where a change starts before its first commit. */
interface FileEmptyVersion {
	readonly kind: 'empty';
	readonly resource: FileResource;
}

/**
 * A file's content on disk, read apart from the text its editors share, as VS Code's save conflict
 * and Compare with Saved show it beside that text.
 */
interface FileDiskVersion {
	readonly kind: 'disk';
	/** The diff it opens in: the one that resolves a save conflict, or Compare with Saved's. */
	readonly purpose: 'conflict' | 'saved';
	readonly resource: FileResource;
}

/**
 * A file's text with the replacements the Search view would make in it now, as VS Code's replace
 * preview shows it beside the file.
 */
interface FileReplacePreview {
	readonly kind: 'replace';
	readonly resource: FileResource;
}

/**
 * A file's text with one side of each of its merge conflicts in the conflict's place, as VS Code's
 * Compare Changes shows both sides.
 */
interface FileConflictsSide {
	readonly kind: 'conflicts';
	readonly resource: FileResource;
	readonly side: 'current' | 'incoming';
}

/**
 * One side of a change: the working tree's file, a version of it in Git or in its local history, no
 * content, its content on disk, its text with the Search view's replacements, or with a side of its
 * merge conflicts.
 */
export type FileChangeSide =
	| FileConflictsSide
	| FileDiskVersion
	| FileEmptyVersion
	| FileGitVersion
	| FileHistoryVersion
	| FileReplacePreview
	| FileTabFileInput;

/** One side of a diff tab: a file's, or a new file's text, which its own tab shows as well. */
export type FileTabSide = FileChangeSide | FileTabUntitledInput;

/**
 * The diff of `left` and `right`: a change as VS Code's Git opens it, or two files compared, as VS
 * Code's Compare with Selected opens them. A change without a left side shows `right` alone, as the
 * last committed version of a deleted file.
 */
export interface FileTabChange {
	readonly kind: 'change';
	readonly left: FileTabSide | null;
	readonly right: FileTabSide;
	readonly title: string;
}

/** A Source Control group's changes in one list, as VS Code's multi-diff editor shows them. */
export interface FileTabMultiDiff {
	readonly group: 'index' | 'merge' | 'workingTree';
	readonly kind: 'multi-diff';
	readonly repository: string;
	/** The path of the change the list scrolls to as it opens; null leaves it where it was. */
	readonly reveal: string | null;
	readonly title: string;
}

/**
 * A commit's changes in one list, as VS Code's Git opens a commit: from the files of its parent to
 * its own.
 */
interface FileTabCommitDiff {
	/** The commit's whole hash. */
	readonly commit: string;
	readonly kind: 'commit-diff';
	/** The parent's whole hash; null for a commit without one, compared with nothing. */
	readonly parent: string | null;
	readonly repository: string;
	/** The path of the change the list scrolls to as it opens; null leaves it where it was. */
	readonly reveal: string | null;
	readonly title: string;
}

/**
 * A stash's changes in one list, as VS Code's Git shows a stash: from the commit it was made on to its
 * files, the untracked ones it holds among them.
 */
export interface FileTabStashDiff {
	/** The stash's whole hash, which names it however the list of stashes changes. */
	readonly commit: string;
	readonly kind: 'stash-diff';
	/** The whole hash of the commit it was made on. */
	readonly parent: string;
	readonly repository: string;
	/** A stash opens at its first change. */
	readonly reveal: null;
	readonly title: string;
	/** The whole hash of the commit that holds its untracked files; null for none. */
	readonly untracked: string | null;
}

/** What a tab that lists changes shows. */
export type FileTabChangeList = FileTabCommitDiff | FileTabMultiDiff | FileTabStashDiff;

/**
 * What a tab opened from Source Control or the Timeline, or one that compares files, shows, with the
 * title its opener gave it, as VS Code's Git titles the editors it opens.
 */
export type FileTabChangeInput = FileTabChange | FileTabChangeList;

/**
 * A new file's text, which no file holds until Save As writes one, as VS Code's untitled editor; its
 * name, `Untitled-1` and on, is the lowest number no other untitled tab of the Workspace has.
 */
export interface FileTabUntitledInput {
	readonly kind: 'untitled';
	readonly name: string;
}

/**
 * The file Git's editor writes a commit's message in, as VS Code's Git opens `COMMIT_EDITMSG`: the
 * commit waits until its tab closes, and reads the file then.
 */
export interface FileTabCommitMessageInput {
	readonly kind: 'commit-message';
	readonly resource: FileResource;
}

/**
 * What the Workspace's Git ran and wrote, as VS Code's Git output: a log no file holds, which a later
 * run starts again.
 */
export interface FileTabGitOutputInput {
	readonly kind: 'git-output';
}

/**
 * A Markdown file as VS Code's preview shows it, in a tab of its own: the one unlocked preview shows
 * the Markdown file whose editor was active last, and a locked one keeps to its file.
 */
export interface FileTabMarkdownPreviewInput {
	readonly kind: 'markdown-preview';
	readonly locked: boolean;
	readonly resource: FileResource;
}

/** A search as a search editor's tab keeps it, which a later run offers to run again. */
export interface FileTabSearch {
	readonly caseSensitive: boolean;
	/** How many lines around each match the results show. */
	readonly contextLines: number;
	/** The files to exclude box, comma separated. */
	readonly excludes: string;
	/** The files to include box, comma separated. */
	readonly includes: string;
	/** Search only in Open Editors. */
	readonly only: 'open-editors' | null;
	readonly pattern: string;
	readonly regex: boolean;
	/** Whether files to include and files to exclude show. */
	readonly showDetails: boolean;
	/** Use Exclude Settings and Ignore Files. */
	readonly useExcludeSettings: boolean;
	readonly wholeWord: boolean;
}

/**
 * A search editor whose search and results no file holds until Save As writes one, as VS Code's; its
 * number is the lowest no other of the Workspace's has.
 */
export interface FileTabSearchEditorInput {
	readonly kind: 'search-editor';
	readonly number: number;
	readonly search: FileTabSearch;
}

/** A `.code-search` file as VS Code's search editor shows it: the search it keeps, and its results. */
export interface FileTabSearchFileInput {
	readonly kind: 'search-file';
	readonly resource: FileResource;
}

/** A repository's whole history as a graph, whose view the Workbench gives the overlay. */
export interface FileTabGitGraphInput {
	readonly kind: 'git-graph';
	/** The repository's toplevel path, which names it to Git. */
	readonly repository: string;
	/** What its tab is called where the files it opened from show several repositories. */
	readonly title?: string | undefined;
}

/**
 * What a tab shows: a file's text, a new file's, a commit's message, Git's output, a Markdown preview, a
 * search editor, a repository's graph, a change opened from Source Control or the Timeline, or two
 * files compared.
 */
export type FileTabInput =
	| FileTabChangeInput
	| FileTabCommitMessageInput
	| FileTabFileInput
	| FileTabGitGraphInput
	| FileTabGitOutputInput
	| FileTabMarkdownPreviewInput
	| FileTabSearchEditorInput
	| FileTabSearchFileInput
	| FileTabUntitledInput;

/** A side that names what it shows, so a later run shows it again. */
export type FileTabRestorableSide =
	| FileEmptyVersion
	| FileGitVersion
	| FileHistoryVersion
	| FileTabFileInput;

/**
 * What a tab that a later run restores shows: a file's text, a Markdown preview, a search editor, a
 * repository's graph, a group's or a commit's changes, or a change between a file and its versions in
 * Git and its local history. A new file's text is in memory alone, as Git's output is, a commit's
 * message is its commit's, and the other changes show what one run made, as a save conflict.
 */
export type FileTabRestorableInput =
	| (Omit<FileTabChange, 'left' | 'right'> & {
			readonly left: FileTabRestorableSide | null;
			readonly right: FileTabRestorableSide;
	  })
	| FileTabChangeList
	| FileTabFileInput
	| FileTabGitGraphInput
	| FileTabMarkdownPreviewInput
	| FileTabSearchEditorInput
	| FileTabSearchFileInput;
