import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { ListHover, type ListHoverTarget } from '../../../../list-hover';
import { headsForCard, type PointerPlace } from '../utils/headsForCard';

/** A list whose rows show a card beside them. */
export interface SidebarHoverList<Target extends ListHoverTarget> {
	/** Selects the column that holds the list, beside which the card stands. */
	readonly column: string;
	readonly listReference: React.RefObject<HTMLElement | null>;
	/** Hears of each row the pointer comes to, before its card shows. */
	readonly onPoint?: (() => void) | undefined;
	/** The row the pointer is on; null between rows and on a control that says what it does itself. */
	readonly targetAt: (list: HTMLElement, node: EventTarget | null) => Target | null;
}

/** How long the pointer rests on a row before its card shows, in milliseconds, on every platform. */
const SHOW_DELAY = 500;

/** How far the pointer goes before it has moved, in pixels; less is one place told twice. */
const MOVED = 0.5;

/** Over how long the pointer's heading is read, in milliseconds, which evens out a hand's jitter. */
const HEADING_SPAN = 80;

/** The width a card and the gap before it take beside the column, in pixels. */
const CARD_ROOM = 324;

/** Whether a menu of the row or the chooser of its icon is open, which the card would lie beside. */
function isRowBusy(row: Element): boolean {
	return (
		row.matches('[data-popup-open], [data-menu-open], [data-choosing-icon]') ||
		row.querySelector('[aria-expanded="true"]:not([data-sidebar-fold])') !== null
	);
}

/** Whether a card fits beside the column, as none does where the Sidebar fills the window. */
function hasRoomBeside(row: Element, column: string): boolean {
	const beside = row.closest(column);
	const view = row.ownerDocument.defaultView;
	if (beside === null || view === null) return false;
	const { left, right } = beside.getBoundingClientRect();
	return Math.max(left, view.innerWidth - right) >= CARD_ROOM;
}

/**
 * Decides when a list shows a card beside a row: once the pointer has rested on it, and then at
 * once for each next row, but for those it crosses on its way to the card, which has controls to
 * reach. One set of listeners and one hover serve the whole list. A press, a drag, a menu and a scroll
 * hide the card, and so does a change that takes its row from the list. A row that comes under a
 * pointer at rest shows nothing until the pointer moves.
 */
export function useSidebarHover<Target extends ListHoverTarget>(
	{ column, listReference, onPoint, targetAt }: SidebarHoverList<Target>,
	cardOf: (target: Target) => React.ReactNode,
	/** What the card says, where the pointer heads for; null while no card shows. */
	cardReference: React.RefObject<HTMLElement | null>,
): ListHover<Target> {
	const contentOf = useMemoizedFn(
		(target: Target): React.ReactNode =>
			isRowBusy(target.element) || !hasRoomBeside(target.element, column) ? null : cardOf(target),
	);
	const pointed = useMemoizedFn((): void => onPoint?.());
	const hover = React.useMemo(
		() => new ListHover<Target>({ contentOf, delay: SHOW_DELAY }),
		[contentOf],
	);
	React.useEffect(() => {
		const list = listReference.current;
		if (list === null) return undefined;
		// The places the pointer moved to of late, the last one last, and the row it was on there.
		let places: readonly PointerPlace[] = [];
		let row: Element | null = null;
		let told: Element | null = null;
		const pointerAt = (event: PointerEvent, target: Target | null): void => {
			const { clientX: x, clientY: y, timeStamp: time } = event;
			const last = places.at(-1);
			const moved = last === undefined || Math.hypot(x - last.x, y - last.y) >= MOVED;
			const previous = row;
			row = target?.element ?? null;
			if (moved) {
				// It stayed at each place until it came to the next one.
				const older = places.filter((place) => place.time <= time - HEADING_SPAN).length;
				places = [...places.slice(Math.max(older - 1, 0)), { time, x, y }];
				if (row !== null && row !== told) pointed();
				told = row;
				hover.pointerOn(target, x, headsForCard(places, cardReference.current));
			} else if (row !== previous) {
				// The list moved under a pointer at rest, which may be told before the scroll is.
				hover.forget();
			}
		};
		const onPointer = (event: PointerEvent) => {
			// A held button drags, or is about to.
			if (event.pointerType === 'touch' || event.buttons !== 0) return;
			pointerAt(event, targetAt(list, event.target));
		};
		const onPointerLeave = (event: PointerEvent) => {
			pointerAt(event, null);
		};
		const onScroll = () => {
			hover.forget();
		};
		list.addEventListener('pointerover', onPointer);
		list.addEventListener('pointermove', onPointer);
		list.addEventListener('pointerleave', onPointerLeave);
		list.addEventListener('pointerdown', hover.dismiss, true);
		list.addEventListener('contextmenu', hover.dismiss, true);
		list.addEventListener('scroll', onScroll, { passive: true });
		return () => {
			list.removeEventListener('pointerover', onPointer);
			list.removeEventListener('pointermove', onPointer);
			list.removeEventListener('pointerleave', onPointerLeave);
			list.removeEventListener('pointerdown', hover.dismiss, true);
			list.removeEventListener('contextmenu', hover.dismiss, true);
			list.removeEventListener('scroll', onScroll);
			hover.forget();
		};
	}, [cardReference, hover, listReference, pointed, targetAt]);
	// Rows come and go with folding and data, which the list's own events do not say.
	React.useLayoutEffect(() => {
		if (hover.target?.element.isConnected === false) hover.forget();
	});
	return hover;
}
