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
 * its first query lists the files and every later one is answered from that list.
 */
export interface FileList {
	/** Drops the list; a query still waiting for it settles `cancelled`. */
	close(): void;
	/** The best `maximum` files for `query`; an empty query only makes the list. */
	find(query: string, maximum: number, signal: AbortSignal): Promise<FileResult<FileFindResult>>;
}

/** Searching a Workspace's files, which the `files-search` capability offers. */
export interface FileSearchPort {
	/** A new file list of the files `query` names, made by its first find. */
	list(query: FileListQuery): FileList;
	/**
	 * States exactly one path the person typed in Quick Open, wherever it lies, and lists nothing,
	 * as VS Code's Quick Open states a typed path before it shows it.
	 */
	statTyped(path: string, signal: AbortSignal): Promise<FileResult<FileStatItem>>;
}
