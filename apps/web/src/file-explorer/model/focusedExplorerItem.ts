import type { VirtualTreeModel } from '../../virtual-tree';
import type { ExplorerItem } from './explorer-item';

/** The item whose row holds focus, a compact row's focused folder; null without focus. */
export function focusedExplorerItem(
	model: VirtualTreeModel<string, ExplorerItem>,
): ExplorerItem | null {
	const { focus } = model;
	const index = focus === null ? -1 : model.indexOf(focus);
	if (index < 0) return null;
	return model.rowAt(index).segments.find((segment) => segment.key === focus)?.element ?? null;
}
