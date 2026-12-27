import type { HoverCardAnchor } from '@orchbee/ui/components';

/** The room the list's search field and a few of its rows take, in pixels. */
const ENOUGH_ROOM = 320;

/** Where a list stands: by what, and on which side of it. */
interface ListStand {
	readonly anchor: HoverCardAnchor;
	readonly side: 'bottom' | 'top';
}

/**
 * Where a list that opens at `element` stands while it is open, however many rows it has by then: on
 * the side asked for, or on the other where that has too little room and the other more. An element
 * that goes, as a button of a header that folds, leaves the list where it was.
 */
export function placeAt(element: Element, wanted: ListStand['side']): ListStand {
	let last = element.getBoundingClientRect();
	const rooms = { bottom: window.innerHeight - last.bottom, top: last.top };
	const other = wanted === 'top' ? 'bottom' : 'top';
	return {
		anchor: {
			contextElement: element,
			getBoundingClientRect: () => {
				const place = element.getBoundingClientRect();
				if (place.width > 0 || place.height > 0) last = place;
				return last;
			},
		},
		side: rooms[wanted] < ENOUGH_ROOM && rooms[other] > rooms[wanted] ? other : wanted,
	};
}
