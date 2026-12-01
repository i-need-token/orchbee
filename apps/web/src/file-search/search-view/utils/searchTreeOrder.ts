import type { SearchTreeRow } from '../types/search-tree-item';
import { searchTreeChildren } from './searchTreeChildren';
import { searchTreeKey } from './searchTreeKey';

/** One row of the results in the tree's order, and the rows above it that hold it. */
export interface SearchOrderedRow {
	readonly item: SearchTreeRow;
	readonly key: string;
	readonly within: readonly string[];
}

/** Rows and all below them in the tree's order, collapsed ones' too. */
export function* searchTreeOrder(
	items: readonly SearchTreeRow[],
	within: readonly string[] = [],
): Generator<SearchOrderedRow> {
	for (const item of items) {
		const key = searchTreeKey(item);
		yield { item, key, within };
		if (item.kind !== 'match') yield* searchTreeOrder(searchTreeChildren(item), [...within, key]);
	}
}
