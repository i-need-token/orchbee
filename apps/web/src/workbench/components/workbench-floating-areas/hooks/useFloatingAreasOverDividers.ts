import * as React from 'react';

import { WORKBENCH_RESIZE_TARGET_SIZE_PX } from '../../../model/workbench-resize-target';

/** A window, or a picture in picture card, standing over the terminal area. */
const FLOATING_SELECTOR =
	'[data-slot="workbench-floating-window"], [data-slot="workbench-floating-pip"]';

/** A divider between two parts of a layout, a child of the group that holds them. */
const DIVIDER_SELECTOR = '[data-slot="resizable-handle"]';

/** On the layer while the pointer stands on a window or card where a divider's target reaches. */
const OVER_DIVIDER_ATTRIBUTE = 'data-over-divider';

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
 * Lets a window or a card in `layer`, the terminal area's floating windows, stand over a divider of
 * the layout around it, as the Sidebar's or the File Bar's, whose target reaches under the window's
 * edge: the window takes the presses there, so its own edge resizes it, and the layer carries
 * `data-over-divider` while the pointer stands there, where the divider shows no hover. The
 * dividers' library counts what stands inside a divider's layout, as these windows do, as part of
 * it, so it would take the presses there and light the divider; it hears presses on the whole
 * document only after this, and leaves one already taken.
 */
export function useFloatingAreasOverDividers(layer: HTMLElement | null): void {
	React.useEffect(() => {
		const view = layer?.ownerDocument.defaultView;
		if (layer === null || !view) return undefined;
		const coarse = view.matchMedia('(pointer: coarse)');
		const overDivider = (event: MouseEvent): boolean => {
			const { target } = event;
			if (!(target instanceof view.Element)) return false;
			if (!layer.contains(target) || target.closest(FLOATING_SELECTOR) === null) return false;
			const { coarse: coarseSize, fine } = WORKBENCH_RESIZE_TARGET_SIZE_PX;
			const size = coarse.matches ? coarseSize : fine;
			// The groups of the layouts around the layer are its ancestors, holding their dividers.
			for (let group = layer.parentElement; group !== null; group = group.parentElement) {
				for (const divider of group.children) {
					if (
						divider.matches(DIVIDER_SELECTOR) &&
						inDividerTarget(divider, event.clientX, event.clientY, size)
					) {
						return true;
					}
				}
			}
			return false;
		};
		const take = (event: MouseEvent) => {
			if (!event.defaultPrevented && overDivider(event)) event.preventDefault();
		};
		const onPointerDown = (event: PointerEvent) => {
			// The library resizes with the primary button of a mouse, and with any touch or pen.
			if (event.pointerType === 'mouse' && event.button > 0) return;
			take(event);
		};
		const onPointerMove = (event: PointerEvent) => {
			layer.toggleAttribute(OVER_DIVIDER_ATTRIBUTE, overDivider(event));
		};
		// Before the document hears them, where the library listens.
		view.addEventListener('pointerdown', onPointerDown, true);
		view.addEventListener('dblclick', take, true);
		view.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
		return () => {
			view.removeEventListener('pointerdown', onPointerDown, true);
			view.removeEventListener('dblclick', take, true);
			view.removeEventListener('pointermove', onPointerMove, true);
			layer.removeAttribute(OVER_DIVIDER_ATTRIBUTE);
		};
	}, [layer]);
}
