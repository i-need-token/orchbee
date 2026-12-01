import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import {
	followReorderPress,
	type PointerDragCargo,
	type ReorderGesture,
} from '../../../../../../../../../pointer-drag';

/** The runtime custom properties of a tab while a drag reorders the row. */
const REORDER_PROPERTIES = {
	gather: '--ob-comp-file-tab-reorder-gather',
	offset: '--ob-comp-file-tab-reorder-offset',
} as const;

interface FileTabDragOptions {
	/** What a drag of a tab carries to the places outside the row that take it; null for nothing. */
	readonly carry: (tabId: string) => PointerDragCargo | null;
	/** Gives the active tab's content the keys, as a click on a tab does. */
	readonly giveKeys: () => void;
	/** The ids of the tabs that a drag of one holds, itself included, in the row's order. */
	readonly heldWith: (tabId: string) => readonly string[];
	/** The tab list, whose children are the row's tabs in its order. */
	readonly listReference: RefObject<HTMLElement | null>;
	/** Moves tabs to stand before another, or last for null, as the release of a drag asks. */
	readonly moveTabs: (tabIds: readonly string[], before: string | null) => void;
	/** The tabs' ids in the row's order, as one string; another order ends a drag that holds tabs. */
	readonly order: string;
	readonly platform: KeyboardShortcutPlatform;
	/** The row, which scrolls the list sideways. */
	readonly rowReference: RefObject<HTMLElement | null>;
	/** The tabs in the row's order. */
	readonly tabs: readonly { readonly id: string }[];
}

/**
 * Lets the pointer reorder the row's tabs by dragging one along it, or every selected one as one of
 * them is dragged, with the squeeze motion of the direct reorder vocabulary; the release runs the
 * move. Where something outside the row takes what the tabs carry, as a terminal takes their files'
 * paths, the release drops it there instead. Once any other drag ends, the active tab's content has
 * the keys, as after a click. A touch scrolls the row instead, and a press on a tab's button or a
 * Control-press on a Mac never drags.
 */
export function useFileTabDrag({
	carry,
	giveKeys,
	heldWith,
	listReference,
	moveTabs,
	order,
	platform,
	rowReference,
	tabs,
}: FileTabDragOptions): void {
	const gesture = useRef<ReorderGesture | null>(null);
	const latest = useRef({ carry, giveKeys, heldWith, moveTabs, platform, tabs });
	useLayoutEffect(() => {
		latest.current = { carry, giveKeys, heldWith, moveTabs, platform, tabs };
	});
	useLayoutEffect(() => {
		gesture.current?.listChanged();
	}, [order]);
	useEffect(() => {
		const list = listReference.current;
		const row = rowReference.current;
		if (list === null || row === null) return undefined;
		const onPointerDown = (event: PointerEvent): void => {
			if (event.button !== 0 || !event.isPrimary) return;
			if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
			// A Control-press on a Mac asks for the tab's menu.
			if (event.ctrlKey && latest.current.platform === 'apple') return;
			const { target } = event;
			if (!(target instanceof Element)) return;
			if (target.closest('[data-slot="file-tab-action"]') !== null) return;
			const pressed = target.closest<HTMLElement>('[role="tab"]');
			if (pressed === null || pressed.parentElement !== list) return;
			if (gesture.current !== null) {
				if (!gesture.current.settling()) return;
				gesture.current.dispose();
			}
			const place = [...list.querySelectorAll(':scope > [role="tab"]')].indexOf(pressed);
			const pressedId = latest.current.tabs[place]?.id;
			if (pressedId === undefined) return;
			let elements: readonly HTMLElement[] = [];
			let started: ReorderGesture | null = null;
			started = followReorderPress({
				axis: 'inline',
				list,
				// The elements go with their tabs.
				movedElements: () => elements,
				onDragEnd: () => latest.current.giveKeys(),
				onEnd: () => {
					if (gesture.current === started) gesture.current = null;
				},
				onRelease: (held, before) => {
					const ids = latest.current.tabs.map(({ id }) => id);
					latest.current.moveTabs(
						held.flatMap((index) => ids[index] ?? []),
						before === null ? null : (ids[before] ?? null),
					);
				},
				press: event,
				properties: REORDER_PROPERTIES,
				scroll: (clientX) => {
					// The faster the farther in the pointer goes.
					const bounds = row.getBoundingClientRect();
					const edge = Math.min(bounds.height, bounds.width / 4);
					const before = Math.min(edge, bounds.left + edge - clientX);
					const after = Math.min(edge, clientX - (bounds.right - edge));
					if (before > 0) row.scrollLeft -= Math.ceil(before / 4);
					else if (after > 0) row.scrollLeft += Math.ceil(after / 4);
				},
				start: () => {
					elements = [...list.querySelectorAll<HTMLElement>(':scope > [role="tab"]')];
					const held = latest.current.heldWith(pressedId);
					return {
						cargo: latest.current.carry(pressedId),
						elements,
						held: latest.current.tabs.flatMap(({ id }, index) => (held.includes(id) ? index : [])),
						pressed: elements.indexOf(pressed),
					};
				},
			});
			gesture.current = started;
		};
		list.addEventListener('pointerdown', onPointerDown);
		return () => {
			list.removeEventListener('pointerdown', onPointerDown);
			gesture.current?.dispose();
			gesture.current = null;
		};
	}, [listReference, rowReference]);
}
