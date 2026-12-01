import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import type { PointerDragCargo } from '../../../../../../../../../pointer-drag';
import { followFileTabPress, type FileTabGesture } from '../utils/followFileTabPress';

interface FileTabDragOptions {
	/** What a tab carries to the places outside the row that take it; null for nothing. */
	readonly carry: (tabId: string) => PointerDragCargo | null;
	/** Gives a tab's content the keys that the tab holds, as a click on the tab does. */
	readonly handContentFocus: (tabId: string, tab: HTMLElement) => void;
	/** The tab list, whose children are the row's tabs in its order. */
	readonly listReference: RefObject<HTMLElement | null>;
	/** Moves a tab to a place in the row, counted from 0, as the release of a drag asks. */
	readonly moveTab: (tabId: string, index: number) => void;
	/** The tabs' ids in the row's order, as one string; another order ends a drag that holds a tab. */
	readonly order: string;
	readonly platform: KeyboardShortcutPlatform;
	/** The row, which scrolls the list sideways. */
	readonly rowReference: RefObject<HTMLElement | null>;
	/** The tabs in the row's order. */
	readonly tabs: readonly { readonly id: string }[];
}

/**
 * Lets the pointer reorder the row's tabs by dragging one along it, with the squeeze motion of the
 * direct reorder vocabulary; the release runs the move. Where something outside the row takes what
 * the tab carries, as a terminal takes its file's path, the release drops it there instead. The press
 * showed the tab, and once any other drag ends its content has the keys, as after a click. A touch
 * scrolls the row instead, and a press on a tab's button or a Control-press on a Mac never drags.
 */
export function useFileTabDrag({
	carry,
	handContentFocus,
	listReference,
	moveTab,
	order,
	platform,
	rowReference,
	tabs,
}: FileTabDragOptions): void {
	const gesture = useRef<FileTabGesture | null>(null);
	const latest = useRef({ carry, handContentFocus, moveTab, platform, tabs });
	useLayoutEffect(() => {
		latest.current = { carry, handContentFocus, moveTab, platform, tabs };
	});
	useLayoutEffect(() => {
		gesture.current?.rowChanged();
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
			let started: FileTabGesture | null = null;
			started = followFileTabPress({
				carry: () => (pressedId === undefined ? null : latest.current.carry(pressedId)),
				list,
				onDragEnd: () => {
					if (pressedId !== undefined) latest.current.handContentFocus(pressedId, pressed);
				},
				onEnd: () => {
					if (gesture.current === started) gesture.current = null;
				},
				onRelease: (from, to) => {
					const tab = latest.current.tabs[from];
					if (tab !== undefined) latest.current.moveTab(tab.id, to);
				},
				press: event,
				pressed,
				row,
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
