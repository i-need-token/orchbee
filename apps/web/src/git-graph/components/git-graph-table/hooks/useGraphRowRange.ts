import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

import { GRAPH_ROW } from '../../../graph/graph-drawing';
import { NO_ROW } from '../../../graph/graph-rows';

/** The rows that are drawn, from `first` up to `last`. */
interface GraphRowRange {
	readonly first: number;
	readonly last: number;
}

/** How many rows are drawn beyond the ones in sight, and by how many the range moves on. */
const BEYOND = 12;
const STEP = 8;

function rangeOf({ clientHeight, scrollTop }: HTMLElement, count: number): GraphRowRange {
	const top = scrollTop / GRAPH_ROW;
	const bottom = (scrollTop + clientHeight) / GRAPH_ROW;
	return {
		first: Math.max(0, Math.floor((top - BEYOND) / STEP) * STEP),
		last: Math.min(count, Math.ceil((bottom + BEYOND) / STEP) * STEP),
	};
}

interface GraphRowRangeFollowed {
	/** Follows a scroll the view itself made while React was placing it. */
	readonly followPlaced: () => void;
	/** Follows a scroll as it happens. */
	readonly followScroll: () => void;
	readonly range: GraphRowRange;
}

/**
 * Follows which rows of a scrolled list are near enough to be drawn. A scroll that outruns them draws
 * the new ones before the frame it moves, so no row is ever missing. As the list gets shorter, which
 * the details of a commit make it, the active row stays in sight.
 */
export function useGraphRowRange(
	scroller: RefObject<HTMLElement | null>,
	count: number,
	active: number,
): GraphRowRangeFollowed {
	const [range, setRange] = useState<GraphRowRange>({ first: 0, last: 0 });
	const followScroll = useMemoizedFn(() => {
		const element = scroller.current;
		if (element === null) return;
		const next = rangeOf(element, count);
		if (next.first === range.first && next.last === range.last) return;
		const top = element.scrollTop / GRAPH_ROW;
		const bottom = Math.min(count, top + element.clientHeight / GRAPH_ROW);
		if (top >= range.first && bottom <= range.last) setRange(next);
		else flushSync(() => setRange(next));
	});
	const followPlaced = useMemoizedFn(() => {
		const element = scroller.current;
		if (element === null) return;
		const next = rangeOf(element, count);
		if (next.first !== range.first || next.last !== range.last) setRange(next);
	});
	const keepActive = useMemoizedFn((element: HTMLElement, lost: number) => {
		if (active === NO_ROW) return;
		// The rows stand below a header as high as one of them.
		const hidden = (active + 2) * GRAPH_ROW - element.scrollTop - element.clientHeight;
		if (hidden > 0 && hidden <= lost) element.scrollTop += hidden;
	});
	useLayoutEffect(() => {
		const element = scroller.current;
		if (element === null) return undefined;
		followPlaced();
		let height = element.clientHeight;
		const observer = new ResizeObserver(() => {
			keepActive(element, height - element.clientHeight);
			height = element.clientHeight;
			followPlaced();
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [count, followPlaced, keepActive, scroller]);
	return { followPlaced, followScroll, range };
}
