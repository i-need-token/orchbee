import {
	defineAction,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionResult,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileSearchMessages, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import { FILE_SEARCH_ACTION_IDS } from '../../../file-search-actions';
import { filePathParent, type FilePathRules } from '../../../file-session';
import type { VirtualTreeModel } from '../../../virtual-tree';
import { searchFolderIncludes } from '../../model';
import type { TextSearchFileResult, TextSearchState } from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';
import { searchCommandRow } from '../utils/searchCommandRow';
import { searchRowInput } from '../utils/search-row-input';
import { searchTreeOrder } from '../utils/searchTreeOrder';
import type { SearchActions } from './useSearchActions';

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

interface SearchRowActionsOptions {
	readonly actions: SearchActions;
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	/** Opens a file pinned with the keys and a cursor at each of its matches. */
	readonly openWithCursors: (file: TextSearchFileResult) => void;
	/** The Workspace's path rules; null before the search told them. */
	readonly rules: FilePathRules | null;
	/** Searches in the folders given as files to include. */
	readonly searchInFolders: (includes: string) => void;
	readonly state: TextSearchState | null;
}

/** The path a row stands for, which a match and VS Code's Other files have none of. */
function rowPath(item: SearchTreeItem): string | null {
	if (item.kind === 'file') return item.file.path;
	return item.kind === 'group' ? item.group.folder : null;
}

/** The folder a row's search restricts to: a folder itself, or a file's. */
function rowFolder(item: SearchTreeItem, rules: FilePathRules): string | null {
	return item.kind === 'file' ? filePathParent(item.file.path, rules) : rowPath(item);
}

/**
 * VS Code's commands on a row of the results, registered in the view's own scope while it shows:
 * Copy Path on a file or a folder, Restrict Search to Folder on a folder, which takes the selected
 * rows' folders when the row is part of a larger selection, and Add Cursors at Search Results on a
 * file or a match, which opens the file with a cursor at each of its matches.
 */
export function useSearchRowActions({
	actions,
	model,
	openWithCursors,
	rules,
	searchInFolders,
	state,
}: SearchRowActionsOptions): void {
	const copyPath = useMemoizedFn(async (item: SearchTreeItem): Promise<ActionResult<void>> => {
		const path = rowPath(item);
		if (path === null) return GONE;
		try {
			await navigator.clipboard.writeText(path);
		} catch {
			return { failure: { code: 'clipboard-write-failed' }, kind: 'failed' };
		}
		return COMPLETED;
	});
	const restrict = useMemoizedFn((_item: SearchTreeItem, key: string): ActionResult<void> => {
		const root = state?.root ?? null;
		if (model === null || state === null || rules === null || root === null) return GONE;
		// VS Code's `getElementsToOperateOn`: the selection when it holds this row and more.
		const { selection } = model;
		const keys = selection.size > 1 && selection.has(key) ? selection : new Set([key]);
		const folders = [...searchTreeOrder(state.groups)]
			.filter((row) => keys.has(row.key))
			.map((row) => rowFolder(row.item, rules))
			.filter((folder) => folder !== null);
		searchInFolders(searchFolderIncludes(folders, root, rules));
		return COMPLETED;
	});
	const addCursors = useMemoizedFn((item: SearchTreeItem): ActionResult<void> => {
		if (item.kind !== 'file' && item.kind !== 'match') return GONE;
		openWithCursors(item.file);
		return COMPLETED;
	});
	const currentModel = useMemoizedFn(() => model);
	React.useEffect(() => {
		const register = (
			id: (typeof FILE_SEARCH_ACTION_IDS)['addCursors' | 'copyPath' | 'restrictToFolder'],
			title: (typeof fileSearchMessages)['addCursors' | 'copyPath' | 'restrictToFolder'],
			offered: (item: SearchTreeItem) => boolean,
			run: (item: SearchTreeItem, key: string) => ActionResult<void> | Promise<ActionResult<void>>,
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
							return run(row.element, row.key);
						},
					},
					id,
					input: searchRowInput,
					title,
				}),
			);
		const registrations = [
			// VS Code parity: search.action.copyPath.
			register(
				FILE_SEARCH_ACTION_IDS.copyPath,
				fileSearchMessages.copyPath,
				(item) => rowPath(item) !== null,
				copyPath,
			),
			// VS Code parity: search.action.restrictSearchToFolder.
			register(
				FILE_SEARCH_ACTION_IDS.restrictToFolder,
				fileSearchMessages.restrictToFolder,
				(item) => item.kind === 'group' && item.group.folder !== null,
				restrict,
			),
			// VS Code parity: addCursorsAtSearchResults.
			register(
				FILE_SEARCH_ACTION_IDS.addCursors,
				fileSearchMessages.addCursors,
				(item) => item.kind === 'file' || item.kind === 'match',
				addCursors,
			),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actions, addCursors, copyPath, currentModel, restrict]);
}
