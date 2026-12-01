import * as React from 'react';

import type { TreeRowElement, TreeViewport } from '../layout/TreeViewport';

/** How long the rows must hold still under the pointer, in milliseconds, for one to be hovered. */
const SCROLL_PAUSE = 100;

/** The row element an element is in; null outside the rows and in one that holds its own controls. */
function rowElementOf(element: Element | null): TreeRowElement | null {
	const row = element?.closest('[data-row-index], [data-sticky-index]') ?? null;
	if (row === null || row.hasAttribute('data-control')) return null;
	const sticky = row.getAttribute('data-sticky-index');
	return sticky === null
		? { row: Number(row.getAttribute('data-row-index')) }
		: { sticky: Number(sticky) };
}

/**
 * Tells the viewport which row the pointer is over. One pair of listeners serves every row, and the
 * rows hear it in the event, so what they draw for it paints with their `:hover`. While the tree
 * scrolls no row is hovered, so a scroll under a resting pointer draws nothing for the rows it passes.
 */
export function useHoveredRow<K, T>(
	frameReference: React.RefObject<HTMLElement | null>,
	viewport: TreeViewport<K, T>,
): void {
	React.useEffect(() => {
		const frame = frameReference.current;
		if (frame === null) return undefined;
		let over: Element | null = null;
		let pause: ReturnType<typeof setTimeout> | undefined;
		let { scrollTop } = viewport;
		const pointTo = (element: Element | null) => {
			over = element;
			if (pause === undefined) viewport.setHovered(rowElementOf(over));
		};
		const onPointerOver = (event: PointerEvent) => {
			if (event.pointerType === 'touch') return;
			pointTo(event.target instanceof Element ? event.target : null);
		};
		const onPointerLeave = () => {
			pointTo(null);
		};
		const onViewport = () => {
			if (viewport.scrollTop === scrollTop) return;
			({ scrollTop } = viewport);
			if (over === null) return;
			clearTimeout(pause);
			pause = setTimeout(() => {
				pause = undefined;
				viewport.setHovered(rowElementOf(over));
			}, SCROLL_PAUSE);
		};
		frame.addEventListener('pointerover', onPointerOver);
		frame.addEventListener('pointerleave', onPointerLeave);
		const unsubscribe = viewport.subscribe(onViewport);
		return () => {
			frame.removeEventListener('pointerover', onPointerOver);
			frame.removeEventListener('pointerleave', onPointerLeave);
			unsubscribe();
			clearTimeout(pause);
			viewport.setHovered(null);
		};
	}, [frameReference, viewport]);
}
