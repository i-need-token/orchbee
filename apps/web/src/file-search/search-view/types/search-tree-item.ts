import type { TextSearchFileResult, TextSearchMatchRow } from '../../text-search';

/** How the results show their files: VS Code's list, or its tree of the folders they lie in. */
export type SearchResultsLayout = 'list' | 'tree';

/** A file's item. */
export interface SearchTreeFile {
	/** Whether its row tells where the file lies, as the rows above it do in the tree. */
	readonly described: boolean;
	readonly file: TextSearchFileResult;
	readonly kind: 'file';
}

/** A folder's item: one searched, VS Code's Other files, or in the tree one that files lie in. */
export interface SearchTreeFolder {
	readonly children: readonly (SearchTreeFile | SearchTreeFolder)[];
	/** Whether its row tells where the folder lies. */
	readonly described: boolean;
	readonly kind: 'folder';
	/**
	 * The folders a folder's row in the tree stands for, outermost first, more than one for a compact
	 * row; null for a folder searched and for Other files.
	 */
	readonly names: readonly string[] | null;
	/** The folder's path, the innermost one's of a compact row; null for Other files. */
	readonly path: string | null;
}

/** A match's item, with the file it lies in. */
export interface SearchTreeMatch {
	readonly file: TextSearchFileResult;
	readonly kind: 'match';
	readonly match: TextSearchMatchRow;
}

/** An item that shows as a row of the Search view's results. */
export type SearchTreeRow = SearchTreeFile | SearchTreeFolder | SearchTreeMatch;

/** One item of the Search view's results tree. */
export type SearchTreeItem =
	/** The tree's input, which has no row. */
	{ readonly kind: 'input' } | SearchTreeRow;
