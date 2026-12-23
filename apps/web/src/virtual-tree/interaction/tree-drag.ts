import type { VirtualTreeModel } from '../model/VirtualTreeModel';
import type { VirtualTreeRow } from '../model/virtual-tree-types';

/** How long VS Code's tree waits, with a drag resting on a collapsed row, before it expands it. */
export const HOVER_EXPAND_DELAY = 500;

/**
 * The rows a drag from `row` carries, as VS Code's lists choose them: the selection in tree order when
 * it holds the row, or the row alone. Selected rows hidden in a collapsed row stay behind.
 */
export function rowsToDrag<K, T>(
	model: VirtualTreeModel<K, T>,
	row: VirtualTreeRow<K, T>,
): readonly VirtualTreeRow<K, T>[] {
	const { selection } = model;
	if (!selection.has(row.key)) return [row];
	const indexes = new Int32Array(selection.size);
	let count = 0;
	// A selection made in tree order, as Select All and Shift-click make it, needs no sort.
	let sorted = true;
	for (const key of selection) {
		const index = model.indexOf(key);
		if (index < 0) continue;
		if (count > 0 && index < (indexes[count - 1] ?? 0)) sorted = false;
		indexes[count] = index;
		count += 1;
	}
	const visible = indexes.subarray(0, count);
	if (!sorted) visible.sort();
	return Array.from(visible, (index) => model.rowAt(index));
}
