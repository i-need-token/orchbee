import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

interface SectionResize {
	/** The height the drag asks for now, else the one the section remembers. */
	readonly height: number | null;
	readonly onDrag: (offset: number) => void;
	readonly onDragEnd: () => void;
	readonly onDragStart: () => void;
	readonly reference: React.RefObject<HTMLDivElement | null>;
}

/**
 * Resizes a section from the sash below it, or above it with `upward`. A finished drag keeps the height
 * the room gave the section, which is what the next drag starts from.
 */
export function useSectionResize(
	remembered: number | null,
	upward: boolean,
	keep: (height: number) => void,
): SectionResize {
	const reference = React.useRef<HTMLDivElement>(null);
	const origin = React.useRef(0);
	const [dragged, setDragged] = React.useState<number | null>(null);
	const onDragStart = useMemoizedFn(() => {
		origin.current = reference.current?.offsetHeight ?? 0;
	});
	const onDrag = useMemoizedFn((offset: number) => {
		setDragged(Math.max(0, origin.current + (upward ? -offset : offset)));
	});
	const onDragEnd = useMemoizedFn(() => {
		const height = reference.current?.offsetHeight;
		if (dragged !== null && height !== undefined) keep(height);
		setDragged(null);
	});
	return { height: dragged ?? remembered, onDrag, onDragEnd, onDragStart, reference };
}
