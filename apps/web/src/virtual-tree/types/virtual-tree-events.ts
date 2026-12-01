import type { VirtualTreeRow, VirtualTreeSegment } from '../model/virtual-tree-types';

/**
 * A row to open, as VS Code's lists ask their view: on a click, a double click, a middle click, or
 * a key that selects one row. Rows that expand are asked for too; a view that opens only files
 * ignores them.
 */
export interface VirtualTreeOpenEvent<K, T> {
	readonly row: VirtualTreeRow<K, T>;
	/** Whether keyboard focus stays in the tree: false only for Enter and a double click. */
	readonly preserveFocus: boolean;
	/** Whether the row opens for good rather than as a preview: Enter, a double click or a middle click. */
	readonly pinned: boolean;
	/** Whether it opens beside the current editor: a click or double click with Ctrl, Cmd or Alt. */
	readonly sideBySide: boolean;
	/** Whether a middle click asked, which VS Code's views read from the open's browser event. */
	readonly middleClick: boolean;
	/** Whether any click asked rather than a key. */
	readonly pointer: boolean;
}

/**
 * The tree's context menu was asked for, by the pointer or by Shift+F10 or the context menu key. The
 * tree has focused the row by then; a view shows its menu from a `ContextMenu` trigger around the
 * tree, which opens at the event's position, beside the focused row, or the focused item of a compact
 * row, for a key.
 */
export interface VirtualTreeContextMenuEvent<K, T> {
	/** The row the menu is for; null on the empty space below the rows. */
	readonly row: VirtualTreeRow<K, T> | null;
	/**
	 * The item the menu is for, as VS Code's Explorer picks one of a compact folder: the item whose
	 * name was right-clicked, the focused item for a key, and otherwise the row's own; null with `row`.
	 */
	readonly segment: VirtualTreeSegment<K, T> | null;
	readonly browserEvent: MouseEvent;
}
