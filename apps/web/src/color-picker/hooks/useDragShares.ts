import { useMemoizedFn } from '@orchbee/foundation/react';
import type { PointerEvent } from 'react';

interface DragShares {
	readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
	readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
}

function share(at: number, start: number, length: number, inset: number): number {
	const room = length - inset * 2;
	return room <= 0 ? 0 : Math.min(1, Math.max(0, (at - start - inset) / room));
}

/**
 * A press and drag on a control that reports where the pointer is across and down it, each from 0
 * to 1. The control holds the pointer from the press on, so a drag keeps reporting outside it.
 * `inset` is the room a thumb keeps at each edge, in pixels: the shares run between those rooms.
 */
export function useDragShares(
	onShares: (across: number, down: number) => void,
	inset: number,
): DragShares {
	const report = useMemoizedFn((event: PointerEvent<HTMLElement>) => {
		const box = event.currentTarget.getBoundingClientRect();
		onShares(
			share(event.clientX, box.left, box.width, inset),
			share(event.clientY, box.top, box.height, inset),
		);
	});
	const onPointerDown = useMemoizedFn((event: PointerEvent<HTMLElement>) => {
		if (event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		report(event);
	});
	const onPointerMove = useMemoizedFn((event: PointerEvent<HTMLElement>) => {
		if (event.currentTarget.hasPointerCapture(event.pointerId)) report(event);
	});
	return { onPointerDown, onPointerMove };
}
