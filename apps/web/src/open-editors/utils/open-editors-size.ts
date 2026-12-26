import { VIRTUAL_TREE_ROW_HEIGHT } from '../../virtual-tree';

/** A list row's height, in CSS pixels. */
export const OPEN_EDITOR_ROW_HEIGHT = VIRTUAL_TREE_ROW_HEIGHT;

/** VS Code's `explorer.openEditors.visible` by default: the rows the list keeps in sight. */
const VISIBLE_ROWS = 9;

/** How low and how tall the list of `count` tabs may get, in CSS pixels. */
export function openEditorsHeights(count: number): {
	readonly maximum: number;
	readonly minimum: number;
} {
	return {
		maximum: count * OPEN_EDITOR_ROW_HEIGHT,
		minimum: Math.min(count, VISIBLE_ROWS) * OPEN_EDITOR_ROW_HEIGHT,
	};
}
