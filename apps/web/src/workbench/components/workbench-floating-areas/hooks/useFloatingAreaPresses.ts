import * as React from 'react';

import { WORKBENCH_RESIZE_TARGET_SIZE_PX } from '../../../model/workbench-resize-target';

/** A window, or a picture in picture card, standing over the terminal area. */
const FLOATING_SELECTOR =
	'[data-slot="workbench-floating-window"], [data-slot="workbench-floating-pip"]';

/** A divider between two parts of a layout, whose group of parts is its parent. */
const DIVIDER_SELECTOR = '[data-slot="resizable-handle"]';

/**
 * Whether the point `x`, `y` falls in the target a divider widens to `size`, centered on its line,
 * as the divider's own library measures it, with a pixel to spare for the neighboring part's edge,
 * which it measures too.
 */
function inDividerTarget(divider: Element, x: number, y: number, size: number): boolean {
	const line = divider.getBoundingClientRect();
	const reachX = Math.max(line.width, size) / 2 + 1;
	const reachY = Math.max(line.height, size) / 2 + 1;
	const centerX = line.left + line.width / 2;
	const centerY = line.top + line.height / 2;
	return Math.abs(x - centerX) <= reachX && Math.abs(y - centerY) <= reachY;
}

/**
 * Keeps the presses on a window or a card in `layer`, the terminal area's floating windows, from a
 * divider of the layout around it, as the Sidebar's or the File Bar's, whose target reaches under
 * the window's edge: the window, standing over the divider, takes them, and its own edge resizes
 * it. The dividers' library hears a press on the whole document before anything else does, and
 * leaves one already taken; it sees past what stands over the dividers of any other layout itself.
 */
export function useFloatingAreaPresses(layer: HTMLElement | null): void {
	React.useEffect(() => {
		const view = layer?.ownerDocument.defaultView;
		if (layer === null || !view) return undefined;
		const take = (event: MouseEvent) => {
			const { target } = event;
			if (event.defaultPrevented || !(target instanceof view.Element)) return;
			if (!layer.contains(target) || target.closest(FLOATING_SELECTOR) === null) return;
			const { coarse, fine } = WORKBENCH_RESIZE_TARGET_SIZE_PX;
			const size = view.matchMedia('(pointer: coarse)').matches ? coarse : fine;
			for (const divider of layer.ownerDocument.querySelectorAll(DIVIDER_SELECTOR)) {
				if (
					divider.parentElement?.contains(layer) === true &&
					inDividerTarget(divider, event.clientX, event.clientY, size)
				) {
					event.preventDefault();
					return;
				}
			}
		};
		const onPointerDown = (event: PointerEvent) => {
			// The library resizes with the primary button of a mouse, and with any touch or pen.
			if (event.pointerType === 'mouse' && event.button > 0) return;
			take(event);
		};
		// Before the document hears them, where the library listens.
		view.addEventListener('pointerdown', onPointerDown, true);
		view.addEventListener('dblclick', take, true);
		return () => {
			view.removeEventListener('pointerdown', onPointerDown, true);
			view.removeEventListener('dblclick', take, true);
		};
	}, [layer]);
}
