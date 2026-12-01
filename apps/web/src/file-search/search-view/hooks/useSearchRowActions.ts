import {
	defineAction,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileExplorerMessages, fileSearchMessages, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import { FILE_SEARCH_ACTION_IDS, type FileSearchRowInput } from '../../../file-search-actions';
import {
	filePathName,
	filePathParent,
	isFilePathWithin,
	type FilePathRules,
	type FileResource,
} from '../../../file-session';
import type { VirtualTreeModel, VirtualTreeRow } from '../../../virtual-tree';
import { isNewFilePath, searchFileTypeGlob, searchFolderIncludes } from '../../model';
import type { TextSearchFileResult, TextSearchState } from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';
import type { SearchViewTerminalPaths, SearchViewTerminals } from '../types/search-view-ports';
import { searchResultsText, searchRowText } from '../utils/search-copy-text';
import { searchCommandRow } from '../utils/searchCommandRow';
import { searchOperatedKeys } from '../utils/searchOperatedKeys';
import { searchRowInput } from '../utils/search-row-input';
import type { SearchOrderedRow } from '../utils/searchTreeOrder';
import type { SearchActions } from './useSearchActions';
import type { SearchGlobs } from './useSearchGlobs';

const CATEGORY = { id: 'search', title: workbenchMessages.actionCategorySearch };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const GONE: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: () => 'file-search.row',
	mode: 'foreground',
} as const;

/** The commands on a row of the results, by the names their ids and messages share. */
type SearchRowCommand =
	| 'addCursors'
	| 'copy'
	| 'copyAll'
	| 'copyPath'
	| 'dismiss'
	| 'excludeFileType'
	| 'excludeFolder'
	| 'expandRecursively'
	| 'includeFileType'
	| 'restrictToFolder'
	| 'revealInExplorer';

type SearchRow = VirtualTreeRow<string, SearchTreeItem>;
type SearchRowResult = ActionResult<void> | Promise<ActionResult<void>>;

interface SearchRowActionsOptions {
	readonly actions: SearchActions;
	/** Takes the row with a key, or the selection that holds it, out of the results. */
	readonly dismiss: (key: string) => Promise<ActionResult<void>>;
	readonly globs: SearchGlobs;
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	/** Opens a file pinned with the keys and a cursor at each of its matches. */
	readonly openWithCursors: (file: TextSearchFileResult) => void;
	/** The results' rows in the tree's order as they are now. */
	readonly resultRows: () => readonly SearchOrderedRow[];
	/** Shows the Explorer with a file selected. */
	readonly revealInExplorer: (resource: FileResource) => void;
	/** The Workspace's path rules; null before the search told them. */
	readonly rules: FilePathRules | null;
	readonly state: TextSearchState | null;
	readonly terminals: SearchViewTerminals;
}

/** The path a row stands for, which a match and VS Code's Other files have none of. */
function rowPath(item: SearchTreeItem): string | null {
	if (item.kind === 'file') return item.file.path;
	return item.kind === 'folder' ? item.path : null;
}

/** The folder a row's search is in: a folder itself, or a file's. */
function rowFolder(item: SearchTreeItem, rules: FilePathRules): string | null {
	return item.kind === 'file' ? filePathParent(item.file.path, rules) : rowPath(item);
}

function isFolderRow(item: SearchTreeItem): boolean {
	return item.kind === 'folder' && item.path !== null;
}

/** The selected row that shows first, which VS Code's Copy copies for its key; null for none. */
function firstSelectedRow(model: VirtualTreeModel<string, SearchTreeItem>): SearchRow | null {
	let first = -1;
	for (const key of model.selection) {
		const index = model.indexOf(key);
		if (index >= 0 && (first < 0 || index < first)) first = index;
	}
	return first < 0 ? null : model.rowAt(first);
}

/** Copied results end their lines as VS Code does on the window's platform. */
function copiedLineBreak(): string {
	return navigator.platform.startsWith('Win') ? '\r\n' : '\n';
}

async function copyText(text: string): Promise<ActionResult<void>> {
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		return { failure: { code: 'clipboard-write-failed' }, kind: 'failed' };
	}
	return COMPLETED;
}

/**
 * VS Code's commands on a row of the results, registered in the view's own scope while it shows.
 * Dismiss and Copy act on any row, Copy Path on a file or a folder, and Copy All on all results.
 * Restrict Search to Folder and Exclude Folder from Search act on a folder, or on the selected rows'
 * folders when the row is part of a larger selection, and Expand Recursively on a folder. Exclude and
 * Include File Type and Reveal in Explorer View act on a file, the last in the Workspace's root only,
 * and Add Cursors at Search Results on a file or a match, which opens the file with a cursor at each
 * of its matches. Orchbee's Insert Path into Terminal acts on a file, or on the files of the selection
 * that holds it, as the Explorer's does.
 */
export function useSearchRowActions({
	actions,
	dismiss,
	globs,
	model,
	openWithCursors,
	resultRows,
	revealInExplorer,
	rules,
	state,
	terminals,
}: SearchRowActionsOptions): void {
	// VS Code's Copy copies the menu's row, and for its key the first selected one.
	const copy = useMemoizedFn((row: SearchRow, input: FileSearchRowInput): SearchRowResult => {
		const copied = input !== undefined || model === null ? row : firstSelectedRow(model);
		if (copied === null) return { kind: 'unchanged' };
		const { element } = copied;
		if (element.kind === 'input' || rules === null) return GONE;
		return copyText(searchRowText(element, copiedLineBreak(), rules));
	});
	const copyAll = useMemoizedFn(
		(): SearchRowResult =>
			state === null || rules === null
				? GONE
				: copyText(searchResultsText(state.groups, copiedLineBreak(), rules)),
	);
	const copyPath = useMemoizedFn(({ element }: SearchRow): SearchRowResult => {
		const path = rowPath(element);
		return path === null ? GONE : copyText(path);
	});
	/** Fills files to include or exclude with the folders of what `row`'s command acts on. */
	const fillFolders = useMemoizedFn(
		({ key }: SearchRow, fill: (globs: string) => void): SearchRowResult => {
			const root = state?.root ?? null;
			if (model === null || rules === null || root === null) return GONE;
			const keys = searchOperatedKeys(model, key);
			const folders = resultRows()
				.filter((row) => keys.has(row.key))
				.map((row) => rowFolder(row.item, rules))
				.filter((folder) => folder !== null);
			fill(searchFolderIncludes(folders, root, rules));
			return COMPLETED;
		},
	);
	const restrict = useMemoizedFn((row: SearchRow) => fillFolders(row, globs.searchInFolders));
	const exclude = useMemoizedFn((row: SearchRow) => fillFolders(row, globs.searchOutsideOfFolders));
	const addFileType = (box: 'excludes' | 'includes', { element }: SearchRow): SearchRowResult => {
		if (rules === null || element.kind !== 'file') return GONE;
		globs.addGlob(box, searchFileTypeGlob(filePathName(element.file.path, rules)));
		return COMPLETED;
	};
	const excludeFileType = useMemoizedFn((row: SearchRow) => addFileType('excludes', row));
	const includeFileType = useMemoizedFn((row: SearchRow) => addFileType('includes', row));
	const expandRecursively = useMemoizedFn(async ({ key }: SearchRow) => {
		await model?.expand(key, { recursive: true });
		return COMPLETED;
	});
	const addCursors = useMemoizedFn(({ element }: SearchRow): SearchRowResult => {
		if (element.kind !== 'file' && element.kind !== 'match') return GONE;
		openWithCursors(element.file);
		return COMPLETED;
	});
	const isInExplorer = useMemoizedFn((item: SearchTreeItem): boolean => {
		const root = state?.root ?? null;
		return (
			item.kind === 'file' &&
			rules !== null &&
			root !== null &&
			isFilePathWithin(item.file.path, root, rules)
		);
	});
	/** The paths of the files `row`'s command acts on, in the results' order; null for none. */
	const terminalPaths = useMemoizedFn((row: SearchRow | null): SearchViewTerminalPaths | null => {
		if (row?.element.kind !== 'file' || model === null || rules === null) return null;
		const keys = searchOperatedKeys(model, row.key);
		const paths = resultRows().flatMap(({ item, key }) =>
			item.kind === 'file' && keys.has(key) && !isNewFilePath(item.file.path)
				? [item.file.path]
				: [],
		);
		if (paths.length === 0) return null;
		return { paths, platform: rules.os === 'windows' ? 'windows' : 'posix' };
	});
	const reveal = useMemoizedFn(({ element }: SearchRow): SearchRowResult => {
		if (element.kind !== 'file') return GONE;
		revealInExplorer({ key: element.file.key, path: element.file.path });
		return COMPLETED;
	});
	const currentModel = useMemoizedFn(() => model);
	React.useEffect(() => {
		const register = (
			name: SearchRowCommand,
			offered: (item: SearchTreeItem) => boolean,
			run: (row: SearchRow, input: FileSearchRowInput) => SearchRowResult,
		) =>
			actions.runtime.register(
				actions.scope,
				defineAction({
					category: CATEGORY,
					execution: EXECUTION,
					getAvailability: (_context, input) => {
						const row = searchCommandRow(currentModel(), input);
						return row !== null && offered(row.element) ? ENABLED : HIDDEN;
					},
					getDiscoveryAvailability: () => HIDDEN,
					handler: {
						execute: (context: ActionExecutionContext, input) => {
							const row = searchCommandRow(currentModel(), input);
							if (row === null) return GONE;
							context.markCommitted();
							return run(row, input);
						},
					},
					id: FILE_SEARCH_ACTION_IDS[name],
					input: searchRowInput,
					title: fileSearchMessages[name],
				}),
			);
		const any = () => true;
		const registrations = [
			// VS Code parity: search.action.remove.
			register('dismiss', any, ({ key }) => dismiss(key)),
			// VS Code parity: search.action.restrictSearchToFolder.
			register('restrictToFolder', isFolderRow, restrict),
			// VS Code parity: search.action.excludeFromSearch.
			register('excludeFolder', isFolderRow, exclude),
			// VS Code parity: search.action.expandRecursively.
			register('expandRecursively', ({ kind }) => kind === 'folder', expandRecursively),
			// VS Code parity: search.action.excludeFileTypeFromSearch.
			register('excludeFileType', ({ kind }) => kind === 'file', excludeFileType),
			// VS Code parity: search.action.includeFileTypeInSearch.
			register('includeFileType', ({ kind }) => kind === 'file', includeFileType),
			// VS Code parity: search.action.copyMatch.
			register('copy', any, copy),
			// VS Code parity: search.action.copyPath.
			register('copyPath', (item) => rowPath(item) !== null, copyPath),
			// VS Code parity: search.action.copyAll.
			register('copyAll', any, copyAll),
			// VS Code parity: search.action.revealInSideBar.
			register('revealInExplorer', isInExplorer, reveal),
			// VS Code parity: addCursorsAtSearchResults.
			register('addCursors', ({ kind }) => kind === 'file' || kind === 'match', addCursors),
			actions.runtime.register(
				actions.scope,
				defineAction({
					category: CATEGORY,
					execution: EXECUTION,
					getAvailability: (_context, input) => {
						const paths = terminalPaths(searchCommandRow(currentModel(), input));
						return paths === null ? HIDDEN : terminals.insertPathsAvailability(paths);
					},
					getDiscoveryAvailability: () => HIDDEN,
					handler: {
						execute: (context, input) => {
							const paths = terminalPaths(searchCommandRow(currentModel(), input));
							if (paths === null) return GONE;
							context.markCommitted();
							return terminals.insertPaths(context, paths);
						},
					},
					id: FILE_SEARCH_ACTION_IDS.insertPaths,
					input: searchRowInput,
					title: fileExplorerMessages.insertPaths,
				}),
			),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [
		actions,
		addCursors,
		copy,
		copyAll,
		copyPath,
		currentModel,
		dismiss,
		exclude,
		excludeFileType,
		expandRecursively,
		includeFileType,
		isInExplorer,
		restrict,
		reveal,
		terminalPaths,
		terminals,
	]);
}
