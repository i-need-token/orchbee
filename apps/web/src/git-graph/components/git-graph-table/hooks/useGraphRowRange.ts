import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

import { GRAPH_ROW, type GraphRowPlaces } from '../../../graph/graph-row-places';
import { NO_ROW } from '../../../graph/graph-rows';

/** The rows that are drawn, from `first` up to `last`. */
interface GraphRowRange {
	readonly first: number;
	readonly last: number;
}

/** How many rows are drawn beyond the ones in sight, and by how many the range moves on. */
const BEYOND = 12;
const STEP = 8;

/** The rows in sight. */
function rowsInSight(
	{ clientHeight, scrollTop }: HTMLElement,
	places: GraphRowPlaces,
): GraphRowRange {
	return {
		first: places.rowAt(scrollTop),
		last: Math.min(places.count, places.rowAt(scrollTop + clientHeight) + 1),
	};
}

function rangeOf(element: HTMLElement, places: GraphRowPlaces): GraphRowRange {
	const { first, last } = rowsInSight(element, places);
	return {
		first: Math.max(0, Math.floor((first - BEYOND) / STEP) * STEP),
		last: Math.min(places.count, Math.ceil((last + BEYOND) / STEP) * STEP),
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
	places: GraphRowPlaces,
	active: number,
): GraphRowRangeFollowed {
	const [range, setRange] = useState<GraphRowRange>({ first: 0, last: 0 });
	const followScroll = useMemoizedFn(() => {
		const element = scroller.current;
		if (element === null) return;
		const next = rangeOf(element, places);
		if (next.first === range.first && next.last === range.last) return;
		const { first, last } = rowsInSight(element, places);
		if (first >= range.first && last <= range.last) setRange(next);
		else flushSync(() => setRange(next));
	});
	const followPlaced = useMemoizedFn(() => {
		const element = scroller.current;
		if (element === null) return;
		const next = rangeOf(element, places);
		if (next.first !== range.first || next.last !== range.last) setRange(next);
	});
	const keepActive = useMemoizedFn((element: HTMLElement, lost: number) => {
		if (active === NO_ROW) return;
		// The rows stand below a header as high as a line of them.
		const end = places.top(active + 1) + GRAPH_ROW;
		const hidden = end - element.scrollTop - element.clientHeight;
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
	}, [followPlaced, keepActive, places, scroller]);
	return { followPlaced, followScroll, range };
}
