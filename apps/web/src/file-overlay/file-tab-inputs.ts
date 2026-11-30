import type { FileResource } from '../file-session';

/** A file's text. */
export type FileTabFileInput = { readonly kind: 'file'; readonly resource: FileResource };

/** A file's content in its repository's `HEAD` commit or index, as Git reads it. */
interface FileGitVersion {
	readonly kind: 'git';
	readonly ref: 'HEAD' | 'index';
	/** The repository's toplevel path, which names it to Git. */
	readonly repository: string;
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
 * One side of a change: the working tree's file, a version of it in Git, its content on disk, its
 * text with the Search view's replacements, or with a side of its merge conflicts.
 */
export type FileChangeSide =
	| FileConflictsSide
	| FileDiskVersion
	| FileGitVersion
	| FileReplacePreview
	| FileTabFileInput;

/**
 * A change as VS Code's Git opens it: the diff of `left` and `right`, or `right` alone where the
 * change has no left side, as the last committed version of a deleted file.
 */
export interface FileTabChange {
	readonly kind: 'change';
	readonly left: FileChangeSide | null;
	readonly right: FileChangeSide;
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
 * What a tab opened from Source Control shows, with the title its opener gave it, as VS Code's Git
 * titles the editors it opens.
 */
export type FileTabChangeInput = FileTabChange | FileTabMultiDiff;

/**
 * A new file's text, which no file holds until Save As writes one, as VS Code's untitled editor; its
 * name, `Untitled-1` and on, is the lowest number no other untitled tab of the Workspace has.
 */
interface FileTabUntitledInput {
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
 * A Markdown file as VS Code's preview shows it, in a tab of its own: the one unlocked preview shows
 * the Markdown file whose editor was active last, and a locked one keeps to its file.
 */
export interface FileTabMarkdownPreviewInput {
	readonly kind: 'markdown-preview';
	readonly locked: boolean;
	readonly resource: FileResource;
}

/**
 * What a tab shows: a file's text, a new file's, a commit's message, a Markdown preview, or a change
 * opened from Source Control.
 */
export type FileTabInput =
	| FileTabChangeInput
	| FileTabCommitMessageInput
	| FileTabFileInput
	| FileTabMarkdownPreviewInput
	| FileTabUntitledInput;

/** A side that names what it shows, so a later run shows it again. */
type FileTabRestorableSide = FileGitVersion | FileTabFileInput;

/**
 * What a tab that a later run restores shows: a file's text, a Markdown preview, a group's changes, or
 * a change between a file and its versions in Git. A new file's text is in memory alone, a commit's
 * message is its commit's, and the other changes show what one run made, as a save conflict.
 */
export type FileTabRestorableInput =
	| (Omit<FileTabChange, 'left' | 'right'> & {
			readonly left: FileTabRestorableSide | null;
			readonly right: FileTabRestorableSide;
	  })
	| FileTabFileInput
	| FileTabMarkdownPreviewInput
	| FileTabMultiDiff;
