import type { FileSearchRowInput } from '../../../file-search-actions';
import type { VirtualTreeModel, VirtualTreeRow } from '../../../virtual-tree';
import type { SearchTreeItem } from '../types/search-tree-item';

/** The row a row's command acts on: the one its input names, else the focused one; null for none. */
export function searchCommandRow(
	model: VirtualTreeModel<string, SearchTreeItem> | null,
	input: FileSearchRowInput,
): VirtualTreeRow<string, SearchTreeItem> | null {
	if (model === null) return null;
	const key = input === undefined ? model.focus : input.row;
	const index = key === null ? -1 : model.indexOf(key);
	return index < 0 ? null : model.rowAt(index);
}
