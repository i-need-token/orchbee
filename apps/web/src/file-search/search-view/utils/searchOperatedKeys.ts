import type { VirtualTreeModel } from '../../../virtual-tree';
import type { SearchTreeItem } from '../types/search-tree-item';

/** VS Code's `getElementsToOperateOn`: the selection when it holds the row and more, else the row. */
export function searchOperatedKeys(
	model: VirtualTreeModel<string, SearchTreeItem>,
	key: string,
): ReadonlySet<string> {
	const { selection } = model;
	return new Set(selection.size > 1 && selection.has(key) ? selection : [key]);
}
