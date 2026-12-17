import type { PointerDragPoint } from '../../../../pointer-drag';

/** The card a dragged Panel shows as, in the window's coordinates. */
interface PanelDragPreview {
	readonly height: number;
	readonly left: number;
	readonly top: number;
	readonly width: number;
}

/**
 * How many times as fast as the pointer the aim nears an edge, which the middle of a card held by its
 * title bar would not reach before the pointer left the Panels.
 */
const EDGE_REACH = 3;

/** `aim` along one axis, drawn to an edge of the Panels from `start` to `end` as `pointer` nears it. */
function reach(start: number, end: number, pointer: number, aim: number): number {
	const furthest = Math.max(start, start + EDGE_REACH * (pointer - start));
	if (aim > furthest) return furthest;
	return Math.max(aim, Math.min(end, end - EDGE_REACH * (end - pointer)));
}

function within(start: number, end: number, value: number): number {
	return Math.max(start, Math.min(end, value));
}

/**
 * Where a dragged Panel aims, in the body of a Panel: at the middle of its card, which shows where the
 * Panel would go better than the pointer, since that holds the card by its title bar. Close to an outer
 * edge of the Panels the pointer is over, the aim goes to that edge with the pointer, so every side
 * stays in reach. A title bar stands for the top of its Panel's body. Where the middle is over no
 * Panel, the one under the pointer takes it at the nearest place; null where that is none either.
 */
export function aimPanelDrag(
	ownerDocument: Document,
	pointer: Pick<PointerDragPoint, 'clientX' | 'clientY'>,
	preview: PanelDragPreview,
): PointerDragPoint | null {
	const middle = { x: preview.left + preview.width / 2, y: preview.top + preview.height / 2 };
	const held = ownerDocument.elementFromPoint(pointer.clientX, pointer.clientY);
	const region =
		held?.closest('[data-slot="workbench-panel-workspace"]') ??
		ownerDocument
			.elementFromPoint(middle.x, middle.y)
			?.closest('[data-slot="workbench-panel-workspace"]');
	if (region === null || region === undefined) return null;
	const panels = region.getBoundingClientRect();
	const x = reach(panels.left, panels.right, pointer.clientX, middle.x);
	const y = reach(panels.top, panels.bottom, pointer.clientY, middle.y);
	const panel =
		ownerDocument.elementFromPoint(x, y)?.closest('[data-slot="workbench-panel"]') ??
		held?.closest('[data-slot="workbench-panel"]');
	if (panel === null || panel === undefined) return null;
	const bounds = panel.getBoundingClientRect();
	const header = panel.querySelector('[data-slot="workbench-panel-header"]');
	return {
		clientX: within(bounds.left, bounds.right, x),
		clientY: within(header?.getBoundingClientRect().bottom ?? bounds.top, bounds.bottom, y),
		element: panel,
	};
}
