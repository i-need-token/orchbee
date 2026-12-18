import type { PointerDragPoint } from '../../../../pointer-drag';

/**
 * Where a dragged Panel aims: where the pointer is, in the body of the Panel beneath it, whose title
 * bar stands for the top of its body; null over no Panel.
 */
export function aimPanelDrag(
	ownerDocument: Document,
	pointer: Pick<PointerDragPoint, 'clientX' | 'clientY'>,
): PointerDragPoint | null {
	const panel = ownerDocument
		.elementFromPoint(pointer.clientX, pointer.clientY)
		?.closest('[data-slot="workbench-panel"]');
	if (panel === null || panel === undefined) return null;
	const bounds = panel.getBoundingClientRect();
	const header = panel.querySelector('[data-slot="workbench-panel-header"]');
	const top = header?.getBoundingClientRect().bottom ?? bounds.top;
	return {
		clientX: pointer.clientX,
		clientY: Math.max(top, Math.min(bounds.bottom, pointer.clientY)),
		element: panel,
	};
}
