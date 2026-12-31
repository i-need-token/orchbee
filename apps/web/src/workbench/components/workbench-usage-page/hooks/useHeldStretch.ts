import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

/** Points of the curve next to each other, by their places. */
export interface Stretch {
	readonly from: number;
	readonly to: number;
}

/** Where the pointer or the keys began, and where they have come to. */
interface Held {
	readonly began: number;
	readonly now: number;
}

interface HeldStretchOptions {
	readonly count: number;
	/** The point below a place of the element, as a share of its width from its start. */
	readonly pointAt: (share: number) => number;
	/** Goes back to where the person came from; null where that is nowhere. */
	readonly onLeave: (() => void) | null;
	readonly onPick: (stretch: Stretch) => void;
}

export type FigureHandlers = Required<
	Pick<
		React.SVGProps<SVGSVGElement>,
		| 'onBlur'
		| 'onKeyDown'
		| 'onPointerCancel'
		| 'onPointerDown'
		| 'onPointerLeave'
		| 'onPointerMove'
		| 'onPointerUp'
	>
>;

/**
 * The points that the pointer is over or drags over, or that the arrow keys are at; with Shift they
 * take in more of them. A press, or Enter, picks them.
 */
export function useHeldStretch({ count, onLeave, onPick, pointAt }: HeldStretchOptions): {
	readonly dragging: boolean;
	readonly handlers: FigureHandlers;
	readonly held: Stretch | null;
} {
	const [at, setAt] = React.useState<Held | null>(null);
	const [dragging, setDragging] = React.useState(false);
	// The curve may have fewer points than when the pointer came to it.
	const held =
		at === null || Math.max(at.began, at.now) >= count
			? null
			: { from: Math.min(at.began, at.now), to: Math.max(at.began, at.now) };
	const pointOf = (event: React.PointerEvent): number => {
		const { left, width } = event.currentTarget.getBoundingClientRect();
		return pointAt(Math.min(1, Math.max(0, (event.clientX - left) / Math.max(1, width))));
	};

	const onBlur = useMemoizedFn(() => setAt(null));
	const onKeyDown = useMemoizedFn((event: React.KeyboardEvent) => {
		const moves = new Map([
			['ArrowLeft', -1],
			['ArrowRight', 1],
			['End', count],
			['Home', -count],
		]);
		const by = moves.get(event.key);
		if (by !== undefined) {
			const now = at === null ? count - 1 : Math.min(count - 1, Math.max(0, at.now + by));
			setAt({ began: event.shiftKey && at !== null ? at.began : now, now });
		} else if ((event.key === 'Enter' || event.key === ' ') && held !== null) onPick(held);
		else if (event.key === 'Escape' && at !== null) setAt(null);
		else if (event.key === 'Escape' && onLeave !== null) onLeave();
		else return;
		event.preventDefault();
		event.stopPropagation();
	});
	const onPointerCancel = useMemoizedFn(() => {
		setDragging(false);
		setAt(null);
	});
	const onPointerDown = useMemoizedFn((event: React.PointerEvent) => {
		if (event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const point = pointOf(event);
		setDragging(true);
		setAt({ began: point, now: point });
	});
	const onPointerLeave = useMemoizedFn(() => {
		if (!dragging) setAt(null);
	});
	const onPointerMove = useMemoizedFn((event: React.PointerEvent) => {
		const now = pointOf(event);
		const began = dragging && at !== null ? at.began : now;
		if (at?.now !== now || at.began !== began) setAt({ began, now });
	});
	const onPointerUp = useMemoizedFn(() => {
		if (dragging && held !== null) onPick(held);
		setDragging(false);
	});
	return {
		dragging,
		handlers: {
			onBlur,
			onKeyDown,
			onPointerCancel,
			onPointerDown,
			onPointerLeave,
			onPointerMove,
			onPointerUp,
		},
		held,
	};
}
