import type { VirtualTreeModel } from '../../../virtual-tree';
import type { SearchTreeItem, SearchTreeRow } from '../types/search-tree-item';
import type { SearchOrderedRow } from './searchTreeOrder';

/**
 * Where the focus goes once its row left the results: a folder or a file by its key, or a match by its
 * place among its file's matches that stay, since a replace moves the rest.
 */
type SearchNextFocus =
	| { readonly key: string; readonly kind: 'row' }
	| { readonly file: string; readonly index: number; readonly kind: 'match' };

/**
 * VS Code's `getElementToFocusAfterRemoved`: the next row of the same kind as `from` that stays, past
 * collapsed rows too; null for none.
 */
export function searchNextFocus(
	rows: readonly SearchOrderedRow[],
	from: SearchOrderedRow,
	leaves: (row: SearchOrderedRow) => boolean,
): SearchNextFocus | null {
	const kept = new Map<string, number>();
	let passed = false;
	for (const row of rows) {
		const { item } = row;
		const stays = !leaves(row);
		let index = 0;
		if (item.kind === 'match' && stays) {
			index = kept.get(item.file.key) ?? 0;
			kept.set(item.file.key, index + 1);
		}
		if (row.key === from.key) {
			passed = true;
			continue;
		}
		if (!passed || !stays || item.kind !== from.item.kind) continue;
		return item.kind === 'match'
			? { file: item.file.key, index, kind: 'match' }
			: { key: row.key, kind: 'row' };
	}
	return null;
}

/**
 * The row `next` names among the rows left, else VS Code's `getLastNodeFromSameType`: the last file or
 * match, or the folder that the last row showing is or lies in.
 */
export function searchFocusAfter(
	model: VirtualTreeModel<string, SearchTreeItem>,
	rows: readonly SearchOrderedRow[],
	next: SearchNextFocus | null,
	kind: SearchTreeRow['kind'],
): SearchOrderedRow | null {
	const lowest = model.rowCount === 0 ? null : model.rowAt(model.rowCount - 1).key;
	const lowestRow = rows.find(({ key }) => key === lowest);
	const above = new Set(lowestRow === undefined ? [] : [...lowestRow.within, lowestRow.key]);
	let last: SearchOrderedRow | null = null;
	let fileIndex = 0;
	for (const row of rows) {
		const { item } = row;
		if (item.kind === 'file') fileIndex = 0;
		if (next?.kind === 'row' && row.key === next.key) return row;
		if (next?.kind === 'match' && item.kind === 'match' && item.file.key === next.file) {
			if (fileIndex === next.index) return row;
			fileIndex += 1;
		}
		if (item.kind === kind && (kind !== 'folder' || above.has(row.key))) last = row;
	}
	return last;
}

/** Reveals, focuses and selects a row of the results, expanding the rows that hold it. */
export async function focusSearchRow(
	model: VirtualTreeModel<string, SearchTreeItem>,
	row: SearchOrderedRow,
): Promise<void> {
	// VS Code's walk expands the rows it passes, so a collapsed row's children load first.
	for (const within of row.within) await model.expand(within);
	model.reveal(row.key);
	model.setFocus(row.key);
	model.setAnchor(row.key);
	model.setSelection([row.key]);
}
