import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { VirtualTreeModel } from '../../../virtual-tree';
import type { SearchResultsTree } from '../model/SearchResultsTree';
import type { SearchTreeItem } from '../types/search-tree-item';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** Whether a row shows expanded, which Collapse All needs and Expand All does without. */
function hasExpandedRow(model: VirtualTreeModel<string, SearchTreeItem>): boolean {
	for (let index = 0; index < model.rowCount; index += 1) {
		const row = model.rowAt(index);
		if (row.collapsible && !row.collapsed) return true;
	}
	return false;
}

interface SearchResultsTreeView {
	/** Whether a row shows expanded, when VS Code's title offers Collapse All in place of Expand All. */
	readonly canCollapse: boolean;
	/**
	 * VS Code's Collapse All, which collapses the deepest level that shows: the files while folder
	 * rows show matches, and every row otherwise.
	 */
	readonly collapseAll: () => void;
	readonly expandAll: () => void;
	/** The tree over the results; null without a session. */
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
}

/** The results' tree as the view shows it, and the view's Collapse All and Expand All. */
export function useSearchResultsTree(tree: SearchResultsTree | null): SearchResultsTreeView {
	const model = React.useSyncExternalStore(
		tree === null ? subscribeToNothing : tree.subscribe,
		() => tree?.model ?? null,
	);
	const canCollapse = React.useSyncExternalStore(
		model === null ? subscribeToNothing : (listener) => model.subscribe(listener),
		() => model !== null && hasExpandedRow(model),
	);
	const collapseAll = useMemoizedFn(() => {
		if (model === null) return;
		const rows = Array.from({ length: model.rowCount }, (_, index) => model.rowAt(index));
		const folders = rows.some((row) => row.element.kind === 'group');
		if (!folders || !rows.some((row) => row.element.kind === 'match')) {
			model.collapseAll();
			return;
		}
		for (const row of rows) {
			if (row.element.kind === 'file' && !row.collapsed) model.collapse(row.key);
		}
	});
	const expandAll = useMemoizedFn(() => {
		if (model === null) return;
		const tops: string[] = [];
		for (let index = 0; index < model.rowCount; index += 1) {
			const row = model.rowAt(index);
			if (row.depth === 1) tops.push(row.key);
		}
		for (const key of tops) void model.expand(key, { recursive: true });
	});
	return { canCollapse, collapseAll, expandAll, model };
}
