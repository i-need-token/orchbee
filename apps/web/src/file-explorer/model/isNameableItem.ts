import type { ExplorerItem } from './explorer-item';

/**
 * Whether a request can name an item: not the root, nor the row for a new item's name, which has
 * none, and with a name the machine can spell.
 */
export function isNameableItem(item: ExplorerItem): boolean {
	return item.entry !== null && !item.entry.unrepresentable && item.name.length > 0;
}
