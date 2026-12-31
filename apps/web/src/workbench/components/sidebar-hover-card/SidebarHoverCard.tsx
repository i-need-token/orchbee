import { AnchoredHoverCard, type HoverCardAnchor } from '@orchbee/ui/components';
import * as React from 'react';

import type { ListHoverTarget } from '../../../list-hover';
import { useCardedRow } from './hooks/useCardedRow';
import { useSidebarHover, type SidebarHoverList } from './hooks/useSidebarHover';

interface SidebarHoverCardProps<Target extends ListHoverTarget> extends SidebarHoverList<Target> {
	/** What the card says of a row now; null for one with nothing to say. */
	readonly cardOf: (target: Target) => React.ReactNode;
}

/** How far below its anchor's top the shared card starts, in pixels, which the anchor takes back. */
const CARD_DROP = 4;

/** A card is beside the row's column, its top level with the row's. */
function anchorOf(row: Element, column: string): HoverCardAnchor {
	return {
		contextElement: row,
		getBoundingClientRect: () => {
			const { height, top } = row.getBoundingClientRect();
			const { left, right, width } = (row.closest(column) ?? row).getBoundingClientRect();
			const y = top - CARD_DROP;
			return { bottom: y + height, height, left, right, top: y, width, x: left, y };
		},
	};
}

function readSide(row: Element): 'left' | 'right' {
	const direction = row.ownerDocument.defaultView?.getComputedStyle(row).direction;
	return direction === 'rtl' ? 'left' : 'right';
}

/**
 * The one card of a list at the window's start, the Sidebar's or the rail's, beside the row the
 * pointer rests on: what the row leaves out so that the list stays easy to scan. It follows its row's
 * facts while it shows.
 */
export function SidebarHoverCard<Target extends ListHoverTarget>({
	cardOf,
	column,
	listReference,
	targetAt,
}: SidebarHoverCardProps<Target>): React.ReactNode {
	const cardReference = React.useRef<HTMLDivElement>(null);
	const hover = useSidebarHover({ column, listReference, targetAt }, cardOf, cardReference);
	const view = React.useSyncExternalStore(hover.subscribe, hover.getSnapshot);
	const row = view?.target.element;
	useCardedRow(row, view?.open ?? false);
	const place = React.useMemo(
		() => (row === undefined ? null : { anchor: anchorOf(row, column), side: readSide(row) }),
		[column, row],
	);
	if (view === null || place === null) return null;
	return (
		<AnchoredHoverCard
			anchor={place.anchor}
			focused={false}
			kind='card'
			open={view.open}
			side={place.side}
			onClose={hover.dismiss}
			onPointerInside={hover.pointerInside}
		>
			<div ref={cardReference}>{cardOf(view.target) ?? view.content}</div>
		</AnchoredHoverCard>
	);
}
