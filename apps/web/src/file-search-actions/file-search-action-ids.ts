import type { ActionSignature } from '@orchbee/actions';

/**
 * The Search view's Actions. The view registers them in its own scope while it shows, where they act
 * on its results as VS Code's Search commands do. The Workbench's shortcut table binds their keys, so
 * the ids live apart from the view, whose code loads with the File Bar.
 */
export const FILE_SEARCH_ACTION_IDS = {
	addCursors: 'file-search.file.add-cursors',
	copy: 'file-search.row.copy',
	copyAll: 'file-search.results.copy-all',
	copyPath: 'file-search.path.copy',
	dismiss: 'file-search.row.dismiss',
	excludeFileType: 'file-search.file-type.exclude',
	excludeFolder: 'file-search.folder.exclude',
	expandRecursively: 'file-search.folder.expand-recursively',
	includeFileType: 'file-search.file-type.include',
	insertPaths: 'file-search.paths.insert',
	replace: 'file-search.match.replace',
	replaceAll: 'file-search.results.replace-all',
	replaceAllInFile: 'file-search.file.replace-all',
	replaceAllInFolder: 'file-search.folder.replace-all',
	restrictToFolder: 'file-search.folder.restrict-to',
	revealInExplorer: 'file-search.file.reveal-in-explorer',
} as const;

/**
 * The row a row's command acts on: the one whose button was pressed or whose menu was opened, by its
 * key in the results, or without one the results' focused row, as a key press acts.
 */
export type FileSearchRowInput = { readonly row: string } | undefined;

/** Replace All runs without input; a row's commands take the row they act on. */
export interface FileSearchActionCatalog {
	readonly [FILE_SEARCH_ACTION_IDS.addCursors]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.copy]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.copyAll]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.copyPath]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.dismiss]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.excludeFileType]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.excludeFolder]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.expandRecursively]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.includeFileType]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.insertPaths]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.replace]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.replaceAll]: ActionSignature<void>;
	readonly [FILE_SEARCH_ACTION_IDS.replaceAllInFile]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.replaceAllInFolder]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.restrictToFolder]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.revealInExplorer]: ActionSignature<FileSearchRowInput>;
}
