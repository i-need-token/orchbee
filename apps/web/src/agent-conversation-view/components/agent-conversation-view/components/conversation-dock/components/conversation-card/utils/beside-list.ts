import type { HoverCardAnchor } from '@orchbee/ui/components';

/** The width a card and the gap before it take beside a list, in pixels. */
const CARD_ROOM = 324;

/** How far below its anchor's top the shared card starts, in pixels, which the anchor takes back. */
const CARD_DROP = 4;

function placeOf(row: Element, holder: string): DOMRect {
	return (row.closest(holder) ?? row).getBoundingClientRect();
}

/**
 * The side of what holds the list, which `holder` selects, that has room for a card; null where
 * neither has.
 */
export function sideWithRoom(row: Element, holder: string): 'left' | 'right' | null {
	const view = row.ownerDocument.defaultView;
	if (view === null) return null;
	const { left, right } = placeOf(row, holder);
	if (view.innerWidth - right >= CARD_ROOM) return 'right';
	return left >= CARD_ROOM ? 'left' : null;
}

/** A card stands beside what holds the list, its top level with the row's. */
export function anchorBeside(row: Element, holder: string): HoverCardAnchor {
	return {
		contextElement: row,
		getBoundingClientRect: () => {
			const { height, top } = row.getBoundingClientRect();
			const { left, right, width } = placeOf(row, holder);
			const y = top - CARD_DROP;
			return { bottom: y + height, height, left, right, top: y, width, x: left, y };
		},
	};
}
