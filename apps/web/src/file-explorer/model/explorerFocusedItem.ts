import type { VirtualTreeModel } from '../../virtual-tree';
import type { ExplorerItem } from './explorer-item';

/**
 * The item VS Code's Explorer commands that act on one item act on, its `getContext(false)`: the
 * focused item, a compact row's focused folder; null without focus.
 */
export function explorerFocusedItem(
	model: VirtualTreeModel<string, ExplorerItem>,
): ExplorerItem | null {
	const key = model.focus;
	if (key === null) return null;
	const index = model.indexOf(key);
	if (index < 0) return null;
	return model.rowAt(index).segments.find((segment) => segment.key === key)?.element ?? null;
}
