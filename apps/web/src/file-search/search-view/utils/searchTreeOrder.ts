import type { TextSearchGroup } from '../../text-search';
import type { SearchTreeItem } from '../types/search-tree-item';
import { searchTreeKey } from './searchTreeKey';

/** One row of the results in the tree's order, and the rows above it that hold it. */
export interface SearchOrderedRow {
	readonly item: Exclude<SearchTreeItem, { readonly kind: 'input' }>;
	readonly key: string;
	readonly within: readonly string[];
}

/** The results' rows in the tree's order, collapsed ones' too: folders only for more than one. */
export function* searchTreeOrder(groups: readonly TextSearchGroup[]): Generator<SearchOrderedRow> {
	const grouped = groups.length !== 1;
	for (const group of groups) {
		const groupItem = { group, kind: 'group' } as const;
		const groupKey = searchTreeKey(groupItem);
		if (grouped) yield { item: groupItem, key: groupKey, within: [] };
		const outer = grouped ? [groupKey] : [];
		for (const file of group.files) {
			const fileItem = { file, kind: 'file' } as const;
			const fileKey = searchTreeKey(fileItem);
			yield { item: fileItem, key: fileKey, within: outer };
			const inner = [...outer, fileKey];
			for (const match of file.matches) {
				const matchItem = { file, kind: 'match', match } as const;
				yield { item: matchItem, key: searchTreeKey(matchItem), within: inner };
			}
		}
	}
}
