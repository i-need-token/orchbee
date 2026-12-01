import type { FileResult } from './file-error';
import type { FileStatItem } from './file-tree-port';

/** A matched `[start, end)` range of a name or folder, in UTF-16 code units. */
type FileMatchRange = readonly [start: number, end: number];

/** One file a file list query found, scored as VS Code's fuzzy scorer scores its relative path. */
interface FileFound {
	/** Where the query matched the folder part of the relative path. */
	readonly descriptionMatches: readonly FileMatchRange[];
	/** Where the query matched the file's name. */
	readonly labelMatches: readonly FileMatchRange[];
	readonly path: string;
	readonly score: number;
}

/** What one query of a file list found. */
export interface FileFindResult {
	/** More files matched than the query's maximum, or than one answer carries. */
	readonly limitHit: boolean;
	/** The best files, best first. */
	readonly results: readonly FileFound[];
	/** The list stopped at its bound, so some files are missing from it. */
	readonly truncated: boolean;
}

/** What one look for names in a file list found. */
export interface FileNamesResult {
	/** More match than the look's maximum. */
	readonly limitHit: boolean;
	readonly paths: readonly string[];
	/** The list stopped at its bound, so some names are missing from it. */
	readonly truncated: boolean;
}

/** Which files a list holds: those VS Code's file search walks under its folders. */
export interface FileListQuery {
	readonly excludes: readonly string[];
	readonly folders: readonly string[];
	readonly followSymlinks: boolean;
	readonly includes: readonly string[];
	readonly useIgnoreFiles: boolean;
	/** Also reads ignore files above the folders, as VS Code's `search.useParentIgnoreFiles` does. */
	readonly useParentIgnoreFiles: boolean;
}

/**
 * One file list on the Workspace's machine, as VS Code's search keeps one per Quick Open cache key:
 * its first use lists the files and every later one is answered from that list.
 */
export interface FileList {
	/** Drops the list; a query still waiting for it settles `cancelled`. */
	close(): void;
	/** The best `maximum` files for `query`; an empty query only makes the list. */
	find(query: string, maximum: number, signal: AbortSignal): Promise<FileResult<FileFindResult>>;
	/**
	 * At most `maximum` of the listed files whose path below their folder ends in what `glob` matches,
	 * or of the directories above listed files whose own name it matches; `glob` is VS Code's, of one
	 * name, without case.
	 */
	named(
		type: 'directory' | 'file',
		glob: string,
		maximum: number,
		signal: AbortSignal,
	): Promise<FileResult<FileNamesResult>>;
}

/**
 * `[startLine, startColumn, endLine, endColumn]` from 0, columns in UTF-16 code units and the end
 * exclusive, as VS Code's search ranges count them.
 */
export type FileTextSpan = readonly [
	startLine: number,
	startColumn: number,
	endLine: number,
	endColumn: number,
];

/** One matched range: where it lies in its file and in its match's preview. */
export interface FileTextRange {
	readonly preview: FileTextSpan;
	readonly source: FileTextSpan;
}

/**
 * A matched line, or the lines one match spans, as VS Code's text search result carries it; a line's
 * ranges may arrive in more than one match, each with the same preview.
 */
export interface FileTextMatch {
	/** The matched lines, cut around the matches as VS Code's preview options cut them. */
	readonly preview: string;
	readonly ranges: readonly FileTextRange[];
}

/** A line near a match that the search asked to see, numbered from 0. */
export interface FileTextContextLine {
	readonly line: number;
	readonly text: string;
}

/**
 * Matches in one file, with the lines around them that the query's `context` asked for; both may span
 * consecutive files of a batch and batches, each in order.
 */
export interface FileTextFile {
	readonly context: readonly FileTextContextLine[];
	readonly matches: readonly FileTextMatch[];
	readonly path: string;
}

/** A text search, as VS Code's text query names it for the folders it reads. */
export interface FileTextQuery {
	readonly caseSensitive: boolean;
	/** How many lines before and after each match to report, at most 100. */
	readonly context: number;
	/** Globs relative to each folder whose files are left out; a `!` glob is an exception. */
	readonly excludes: readonly string[];
	/** The folders read, each with globs its files must match beside the query's own. */
	readonly folders: readonly { readonly includes: readonly string[]; readonly path: string }[];
	readonly followSymlinks: boolean;
	/** Globs relative to each folder that its files must match, when there are any. */
	readonly includes: readonly string[];
	/** The most matched ranges to report. */
	readonly maxResults: number;
	readonly multiline: boolean;
	/** Literal text, or a JavaScript regular expression with `regex`. */
	readonly pattern: string;
	readonly preview: { readonly charsPerLine: number; readonly matchLines: number };
	readonly regex: boolean;
	readonly useIgnoreFiles: boolean;
	/** Also reads ignore files above the folders, as VS Code's `search.useParentIgnoreFiles` does. */
	readonly useParentIgnoreFiles: boolean;
	readonly wholeWord: boolean;
}

/** How a text search ended once its last batch came. */
export interface FileTextSearchEnd {
	/** The search stopped at its maximum. */
	readonly limitHit: boolean;
	/** Matched lines left out because they are too long to carry. */
	readonly omittedLongLines: number;
	/** Folders searched again without following links, which form too many loops in them. */
	readonly symlinkLoops: readonly string[];
}

/** Searching a Workspace's files, which the `files-search` capability offers. */
export interface FileSearchPort {
	/** A new file list of the files `query` names, made by its first find. */
	list(query: FileListQuery): FileList;
	/**
	 * States exactly one path the person typed, wherever it lies, and lists nothing, as VS Code's
	 * Quick Open states a typed path before it shows it and its Search view the folders to include
	 * before it searches them.
	 */
	statTyped(path: string, signal: AbortSignal): Promise<FileResult<FileStatItem>>;
	/**
	 * Searches the files' text as VS Code's text search does, handing `onFiles` each batch of results
	 * as it comes, and settles once the last one came. Aborting `signal` stops the search, and no
	 * batch comes after it.
	 */
	text(
		query: FileTextQuery,
		onFiles: (files: readonly FileTextFile[]) => void,
		signal: AbortSignal,
	): Promise<FileResult<FileTextSearchEnd>>;
}
