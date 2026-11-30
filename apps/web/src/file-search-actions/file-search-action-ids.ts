import type { ActionSignature } from '@orchbee/actions';

/**
 * The Search view's Actions. The view registers them in its own scope while it shows, where they act
 * on its results as VS Code's Search commands do. The Workbench's shortcut table binds their keys, so
 * the ids live apart from the view, whose code loads with the File Bar.
 */
export const FILE_SEARCH_ACTION_IDS = {
	addCursors: 'file-search.file.add-cursors',
	copyPath: 'file-search.path.copy',
	replace: 'file-search.match.replace',
	replaceAll: 'file-search.results.replace-all',
	replaceAllInFile: 'file-search.file.replace-all',
	replaceAllInFolder: 'file-search.folder.replace-all',
	restrictToFolder: 'file-search.folder.restrict-to',
} as const;

/**
 * The row a row's command acts on: the one whose button was pressed or whose menu was opened, by its
 * key in the results, or without one the results' focused row, as a key press acts.
 */
export type FileSearchRowInput = { readonly row: string } | undefined;

/** Replace All runs without input; a row's commands take the row they act on. */
export interface FileSearchActionCatalog {
	readonly [FILE_SEARCH_ACTION_IDS.addCursors]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.copyPath]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.replace]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.replaceAll]: ActionSignature<void>;
	readonly [FILE_SEARCH_ACTION_IDS.replaceAllInFile]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.replaceAllInFolder]: ActionSignature<FileSearchRowInput>;
	readonly [FILE_SEARCH_ACTION_IDS.restrictToFolder]: ActionSignature<FileSearchRowInput>;
}
