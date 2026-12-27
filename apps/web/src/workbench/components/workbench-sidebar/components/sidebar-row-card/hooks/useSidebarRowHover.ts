import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { ListHover, type ListHoverTarget } from '../../../../../../list-hover';

/** A row the Sidebar shows a card beside. */
export interface SidebarRowTarget extends ListHoverTarget {
	/** The Workspace's ID, or the terminal Presentation of an Agent's row. */
	readonly key: string;
	readonly level: 'agent' | 'workspace';
}

/** How long the pointer rests on a row before its card shows, in milliseconds, on every platform. */
const SHOW_DELAY = 500;

/** The controls in a row, which say what they do themselves; a row's own control covers the row. */
const ROW_CONTROLS = 'button:not([data-sidebar-nav])';

/** How far the pointer goes before it has moved, in pixels; less is one place told twice. */
const MOVED = 0.5;

/** The width a card and the gap before it take beside the Sidebar, in pixels. */
const CARD_ROOM = 324;

function rowTargetAt(list: HTMLElement, node: EventTarget | null): SidebarRowTarget | null {
	if (!(node instanceof Element) || node.closest(ROW_CONTROLS) !== null) return null;
	const element = node.closest('[data-agent-row], [data-workspace-row]');
	if (element === null || !list.contains(element)) return null;
	const workspaceId = element.getAttribute('data-workspace-row');
	const key = workspaceId ?? element.getAttribute('data-presentation-id');
	if (key === null) return null;
	return { element, key, kind: 'card', level: workspaceId === null ? 'agent' : 'workspace' };
}

/** Whether a menu of the row or the chooser of its icon is open, which the card would lie beside. */
function isRowBusy(row: Element): boolean {
	return (
		row.matches('[data-popup-open], [data-choosing-icon]') ||
		row.querySelector('[aria-expanded="true"]:not([data-sidebar-fold])') !== null
	);
}

/** Whether a card fits beside the Sidebar, which fills the window in the mobile layout. */
function hasRoomBeside(row: Element): boolean {
	const sidebar = row.closest('[data-slot="workbench-sidebar"]');
	const view = row.ownerDocument.defaultView;
	if (sidebar === null || view === null) return false;
	const { left, right } = sidebar.getBoundingClientRect();
	return Math.max(left, view.innerWidth - right) >= CARD_ROOM;
}

/**
 * Decides when the Sidebar shows a card beside a row: once the pointer has rested on it, and then at
 * once for each next row. One set of listeners and one hover serve the whole list. A press, a drag, a
 * menu and a scroll hide the card, and so does a change that takes its row from the list. A row that
 * comes under a pointer at rest shows nothing until the pointer moves.
 */
export function useSidebarRowHover(
	listReference: React.RefObject<HTMLElement | null>,
	cardOf: (target: SidebarRowTarget) => React.ReactNode,
): ListHover<SidebarRowTarget> {
	const contentOf = useMemoizedFn(
		(target: SidebarRowTarget): React.ReactNode =>
			isRowBusy(target.element) || !hasRoomBeside(target.element) ? null : cardOf(target),
	);
	const hover = React.useMemo(
		() => new ListHover<SidebarRowTarget>({ contentOf, delay: SHOW_DELAY }),
		[contentOf],
	);
	React.useEffect(() => {
		const list = listReference.current;
		if (list === null) return undefined;
		// Where the pointer last moved to, and the row it was on there.
		let place: { readonly x: number; readonly y: number } | null = null;
		let row: Element | null = null;
		const pointerAt = (event: PointerEvent, target: SidebarRowTarget | null): void => {
			const { clientX: x, clientY: y } = event;
			const moved = place === null || Math.hypot(x - place.x, y - place.y) >= MOVED;
			const previous = row;
			row = target?.element ?? null;
			if (moved) {
				place = { x, y };
				hover.pointerOn(target, x);
			} else if (row !== previous) {
				// The list moved under a pointer at rest, which may be told before the scroll is.
				hover.forget();
			}
		};
		const onPointer = (event: PointerEvent) => {
			// A held button drags, or is about to.
			if (event.pointerType === 'touch' || event.buttons !== 0) return;
			pointerAt(event, rowTargetAt(list, event.target));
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
	}, [hover, listReference]);
	// Rows come and go with folding and data, which the list's own events do not say.
	React.useLayoutEffect(() => {
		if (hover.target?.element.isConnected === false) hover.forget();
	});
	return hover;
}
