import type { ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import type { RefObject } from 'react';

import type { VirtualTreeModel } from '../../../virtual-tree';
import type { FileTextSearch } from '../../text-search';
import type { SearchTreeItem, SearchTreeMatch } from '../types/search-tree-item';
import { focusSearchRow, searchFocusAfter, searchNextFocus } from '../utils/search-row-focus';
import { searchOperatedKeys } from '../utils/searchOperatedKeys';
import { searchRowTargets } from '../utils/searchRowTargets';
import type { SearchOrderedRow } from '../utils/searchTreeOrder';

interface SearchDismissOptions {
	readonly model: VirtualTreeModel<string, SearchTreeItem> | null;
	/** Opens the match Dismiss moved to as a preview that leaves the keys in the results. */
	readonly openPreview: (item: SearchTreeMatch) => void;
	/** The results' rows in the tree's order as they are now. */
	readonly resultRows: () => readonly SearchOrderedRow[];
	readonly search: FileTextSearch | null;
	readonly treeReference: RefObject<HTMLDivElement | null>;
}

/**
 * VS Code's Dismiss: takes the row with `key` out of the results, or the selection when it holds the
 * row and more. Where the focused row goes too, the next row of its kind takes the focus and the
 * selection, and a match opens as VS Code's list opens what its keys select; elsewhere the selection
 * is left with the focused row. The results then take the keys.
 */
export function useSearchDismiss({
	model,
	openPreview,
	resultRows,
	search,
	treeReference,
}: SearchDismissOptions): (key: string) => Promise<ActionResult<void>> {
	return useMemoizedFn(async (key: string): Promise<ActionResult<void>> => {
		if (model === null || search === null) return { code: 'scope-changed', kind: 'blocked' };
		const rows = resultRows();
		const row = rows.find((each) => each.key === key);
		if (row === undefined) return { code: 'scope-changed', kind: 'blocked' };
		const keys = searchOperatedKeys(model, key);
		const leaves = (each: SearchOrderedRow): boolean =>
			keys.has(each.key) || each.within.some((within) => keys.has(within));
		const focused = rows.find((each) => each.key === model.focus) ?? row;
		const next = leaves(focused) ? searchNextFocus(rows, focused, leaves) : null;
		search.dismiss(searchRowTargets(rows, keys));
		if (leaves(focused)) {
			const target = searchFocusAfter(model, resultRows(), next, focused.item.kind);
			if (target !== null) {
				await focusSearchRow(model, target);
				if (target.item.kind === 'match') openPreview(target.item);
			}
		} else {
			model.setSelection(model.focus === null ? [] : [model.focus]);
		}
		treeReference.current?.focus({ preventScroll: true });
		return { kind: 'completed' };
	});
}
