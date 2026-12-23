import type { PointerDrag, PointerDragCargo, PointerDragPoint } from '../../pointer-drag';
import type { VirtualTreeRow, VirtualTreeSegment } from '../model/virtual-tree-types';

/** A side of a row: above it, where the row before it ends, or below it. */
export type VirtualTreeDropSide = 'after' | 'before';

/** How the tree takes a drag over a row that the view accepts, as VS Code's drag-over reaction says. */
export interface VirtualTreeDropReaction {
	/**
	 * Which rows show the drop: `down`, the default, shows the row and its visible descendants; `up`
	 * shows its parent and the parent's, or the whole tree for a top-level row, as a file hands VS
	 * Code's Explorer drops to its folder. An item a compact row joins shows a drop on it alone.
	 */
	readonly bubble?: 'down' | 'up' | undefined;
	/** Expands the row, while it is collapsed, once the pointer rests on it for 500 ms. */
	readonly autoExpand?: boolean | undefined;
	/**
	 * The drop would go between the row under the pointer and the next one on that side of it, as VS
	 * Code's Open Editors take files; a line there shows it.
	 */
	readonly between?: boolean | undefined;
	/** The drop would copy what the drag carries rather than move it, which the drag's label says. */
	readonly copies?: boolean | undefined;
}

/**
 * A view's part in dragging rows and dropping on them; each part is optional. The parts take items:
 * a row is its own item, and in a compact row each item it shows is one, as `segments` lists them.
 */
export interface VirtualTreeDragAndDrop<K, T> {
	/**
	 * What dragging `items` carries, or null to leave them where they are: the rows a drag takes, in
	 * tree order, or, for a drag that takes one compact row alone, the item whose name was pressed.
	 * `pressed` is the one of them the pointer is on, for a tree some of whose rows start no drag.
	 */
	readonly drag?:
		| ((
				items: readonly VirtualTreeSegment<K, T>[],
				pressed: VirtualTreeSegment<K, T>,
		  ) => PointerDragCargo | null)
		| undefined;
	/**
	 * Whether `drag` may drop on `target`, or on the tree itself for null, below the rows or over its
	 * scrollbar, and how the tree shows it; null refuses. The target is the row under the pointer, or
	 * the item of a compact row whose name is under it. It runs again when the target or the keys
	 * held change. Files dragged in from outside Orchbee arrive as a `SYSTEM_FILE_DRAG`.
	 */
	readonly over?:
		| ((
				drag: PointerDrag,
				target: VirtualTreeSegment<K, T> | null,
		  ) => VirtualTreeDropReaction | null)
		| undefined;
	/**
	 * Whether the tree takes what `drag` carries at all. One it does not take goes through to the drop
	 * target around the tree, as a whole Tab dragged to the File Bar's edge does. Absent, the tree takes
	 * every drag and refuses through `over`.
	 */
	readonly takes?: ((drag: PointerDrag) => boolean) | undefined;
	/**
	 * Drops `drag` on `target`, or on the tree for null, where `over` accepted it. `side` is the half of
	 * the target's row under the pointer, and `point` is where the pointer let go.
	 */
	readonly drop?:
		| ((
				drag: PointerDrag,
				target: VirtualTreeSegment<K, T> | null,
				side: VirtualTreeDropSide,
				point: PointerDragPoint,
		  ) => void)
		| undefined;
	/**
	 * Puts rows of a flat list before another, or last for null. With it a drag reorders the rows among
	 * themselves as it moves, with the squeeze motion of the direct reorder vocabulary, and what `drag`
	 * answers is carried only to places outside the list.
	 */
	readonly reorder?:
		| ((rows: readonly VirtualTreeRow<K, T>[], before: VirtualTreeRow<K, T> | null) => void)
		| undefined;
}
