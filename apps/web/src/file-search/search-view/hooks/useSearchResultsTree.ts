import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { VirtualTreeModel } from '../../../virtual-tree';
import type { TextSearchGroup, TextSearchState } from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';
import { searchTreeKey } from '../utils/searchTreeKey';

const INPUT: SearchTreeItem = { kind: 'input' };
const NO_GROUPS: readonly TextSearchGroup[] = [];

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * VS Code's results tree: the files of the one place the results lie in, or a row for each folder
 * searched and for Other files when they lie in more than one, then each file's matches.
 */
function childrenOf(
	item: SearchTreeItem,
	groups: readonly TextSearchGroup[],
): readonly SearchTreeItem[] {
	switch (item.kind) {
		case 'input': {
			const [only] = groups;
			if (groups.length === 1 && only !== undefined) {
				return only.files.map((file) => ({ file, kind: 'file' }));
			}
			return groups.map((group) => ({ group, kind: 'group' }));
		}
		case 'group':
			return item.group.files.map((file) => ({ file, kind: 'file' }));
		case 'file':
			return item.file.matches.map((match) => ({ file: item.file, kind: 'match', match }));
		case 'match':
			return [];
	}
}

/** Whether a row shows expanded, which Collapse All needs and Expand All does without. */
function hasExpandedRow(model: VirtualTreeModel<string, SearchTreeItem>): boolean {
	for (let index = 0; index < model.rowCount; index += 1) {
		const row = model.rowAt(index);
		if (row.collapsible && !row.collapsed) return true;
	}
	return false;
}

interface SearchResultsTree {
	/** Whether a row shows expanded, when VS Code's title offers Collapse All in place of Expand All. */
	readonly canCollapse: boolean;
	/**
	 * VS Code's Collapse All, which collapses the deepest level that shows: the files while folder
	 * rows show matches, and every row otherwise.
	 */
	readonly collapseAll: () => void;
	readonly expandAll: () => void;
	/** The tree over the results; null before the first search. */
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	/**
	 * Brings the rows to the results at once, ahead of the render that would, and settles once they
	 * show them, as a replace needs before it moves the focus.
	 */
	readonly showGroups: (groups: readonly TextSearchGroup[]) => Promise<void>;
}

/**
 * The results as VS Code's Search view shows them, everything expanded as its `alwaysExpand` default
 * has them. Each search starts a tree of its own, without the focus, selection and collapsed rows of
 * the one before, as VS Code's view gives its tree a new input; rows follow the results as they
 * stream in.
 */
export function useSearchResultsTree(state: TextSearchState | null): SearchResultsTree {
	const serial = state?.serial ?? null;
	const groups = state?.groups ?? NO_GROUPS;
	const groupsReference = React.useRef(groups);
	const [model, setModel] = React.useState<VirtualTreeModel<string, SearchTreeItem> | null>(null);
	React.useEffect(() => {
		if (serial === null) return undefined;
		const built = new VirtualTreeModel<string, SearchTreeItem>({
			compressed: false,
			expandedByDefault: () => true,
			input: INPUT,
			source: {
				children: (item) => childrenOf(item, groupsReference.current),
				hasChildren: (item) => item.kind !== 'match',
				key: searchTreeKey,
			},
		});
		setModel(built);
		return () => {
			setModel(null);
			built.dispose();
		};
	}, [serial]);
	React.useLayoutEffect(() => {
		groupsReference.current = groups;
		void model?.refresh(null, { recursive: true });
	}, [groups, model]);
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
	const showGroups = useMemoizedFn(async (next: readonly TextSearchGroup[]) => {
		groupsReference.current = next;
		await model?.refresh(null, { recursive: true });
	});
	return { canCollapse, collapseAll, expandAll, model, showGroups };
}
