import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { VirtualTreeModel } from '../../../virtual-tree';
import type { SearchResultsTree } from '../model/SearchResultsTree';
import type { SearchTreeItem } from '../types/search-tree-item';
import type { SearchOrderedRow } from '../utils/searchTreeOrder';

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
	 * VS Code's Collapse All, which collapses the deepest level that shows: the files while folder rows
	 * show matches, else the folders right below the folders searched while those show others, and else
	 * every row. Where the focused row goes, the first row takes the keys, the focus and the selection.
	 */
	readonly collapseAll: () => void;
	readonly expandAll: () => void;
	/** The tree over the results; null without a session. */
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	/** The results' rows in the tree's order as they are now, collapsed ones' too. */
	readonly rows: () => readonly SearchOrderedRow[];
}

/** The results' tree as the view shows it, and the view's Collapse All and Expand All. */
export function useSearchResultsTree(
	tree: SearchResultsTree | null,
	treeReference: React.RefObject<HTMLDivElement | null>,
): SearchResultsTreeView {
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
		const shown = Array.from({ length: model.rowCount }, (_, index) => model.rowAt(index));
		const folders = shown.flatMap(({ element }) => (element.kind === 'folder' ? [element] : []));
		// How deep the rows right below the folders searched lie, which one alone has no row for.
		const top = folders.some(({ names }) => names === null) ? 2 : 1;
		if (folders.length > 0 && shown.some(({ element }) => element.kind === 'match')) {
			for (const { collapsed, element, key } of shown) {
				if (element.kind === 'file' && !collapsed) model.collapse(key);
			}
		} else if (folders.length > 0 && shown.some(({ depth }) => depth > top)) {
			for (const { depth, key } of shown) {
				if (depth === top) model.collapse(key, { recursive: true });
			}
		} else {
			model.collapseAll();
		}
		if (model.focus === null || model.indexOf(model.focus) >= 0) return;
		const { key } = model.rowAt(0);
		treeReference.current?.focus({ preventScroll: true });
		model.setFocus(key);
		model.setAnchor(key);
		model.setSelection([key]);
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
	const rows = useMemoizedFn(() => tree?.rows ?? []);
	return { canCollapse, collapseAll, expandAll, model, rows };
}
