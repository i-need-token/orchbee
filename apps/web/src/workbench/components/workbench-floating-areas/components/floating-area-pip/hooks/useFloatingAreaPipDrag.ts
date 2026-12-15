import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchFloatingAreaCorner } from '../../../../../model/WorkbenchFloatingAreaModes';

/** How far a press travels before it drags the card rather than restoring its window. */
const DRAG_THRESHOLD = 4;

interface Offset {
	readonly x: number;
	readonly y: number;
}

interface PipPress {
	/** How far the card has moved; null until the press travels far enough to drag it. */
	readonly moved: Offset | null;
	readonly pointerId: number;
	readonly x: number;
	readonly y: number;
}

interface FloatingAreaPipDrag {
	/** Whether a click ends a drag, which restores nothing; it asks once per click. */
	readonly consumesClick: () => boolean;
	/** How far the dragged card has moved from its place; null while it is not dragged. */
	readonly moved: Offset | null;
	readonly onLostPointerCapture: () => void;
	readonly onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
	readonly onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
	readonly onPointerUp: (event: React.PointerEvent<HTMLElement>) => void;
}

/** The corner of the terminal area nearest to a point. */
function nearestCorner(area: DOMRect, x: number, y: number): WorkbenchFloatingAreaCorner {
	const left = x < area.left + area.width / 2;
	if (y < area.top + area.height / 2) return left ? 'top-left' : 'top-right';
	return left ? 'bottom-left' : 'bottom-right';
}

/**
 * Drags a picture in picture to another corner of the terminal area: once a press travels, the card
 * follows the pointer and settles in the corner nearest where it is let go, and the click that ends
 * the drag restores nothing. Escape puts the card back where it was.
 */
export function useFloatingAreaPipDrag(
	onMove: (corner: WorkbenchFloatingAreaCorner) => void,
): FloatingAreaPipDrag {
	const [press, setPress] = React.useState<PipPress | null>(null);
	const draggedReference = React.useRef(false);
	const onPointerDown = useMemoizedFn((event: React.PointerEvent<HTMLElement>) => {
		if (event.button !== 0) return;
		draggedReference.current = false;
		event.currentTarget.setPointerCapture(event.pointerId);
		setPress({ moved: null, pointerId: event.pointerId, x: event.clientX, y: event.clientY });
	});
	const onPointerMove = useMemoizedFn((event: React.PointerEvent<HTMLElement>) => {
		if (press?.pointerId !== event.pointerId) return;
		const moved = { x: event.clientX - press.x, y: event.clientY - press.y };
		if (press.moved === null && Math.hypot(moved.x, moved.y) < DRAG_THRESHOLD) return;
		draggedReference.current = true;
		setPress({ ...press, moved });
	});
	const onPointerUp = useMemoizedFn((event: React.PointerEvent<HTMLElement>) => {
		if (press?.pointerId !== event.pointerId) return;
		setPress(null);
		const area = event.currentTarget
			.closest('[data-slot="workbench-floating-areas"]')
			?.getBoundingClientRect();
		if (press.moved !== null && area !== undefined) {
			onMove(nearestCorner(area, event.clientX, event.clientY));
		}
	});
	const onLostPointerCapture = useMemoizedFn(() => setPress(null));
	const consumesClick = useMemoizedFn((): boolean => {
		const dragged = draggedReference.current;
		draggedReference.current = false;
		return dragged;
	});
	const dragging = press?.moved !== null && press !== null;
	// Escape puts a dragged card back where it was.
	React.useEffect(() => {
		if (!dragging) return undefined;
		const cancel = (event: KeyboardEvent): void => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			setPress(null);
		};
		window.addEventListener('keydown', cancel, true);
		return () => window.removeEventListener('keydown', cancel, true);
	}, [dragging]);
	return {
		consumesClick,
		moved: press?.moved ?? null,
		onLostPointerCapture,
		onPointerDown,
		onPointerMove,
		onPointerUp,
	};
}
