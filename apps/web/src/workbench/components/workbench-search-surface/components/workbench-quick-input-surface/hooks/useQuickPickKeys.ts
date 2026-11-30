import { useMemoizedFn } from '@orchbee/foundation/react';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import type { KeyboardEvent } from 'react';

import type {
	WorkbenchQuickInputSession,
	WorkbenchQuickInputSessions,
} from '../../../model/WorkbenchQuickInputSessions';
import { quickPickKeyMove } from '../utils/quickPickKeyMove';
import { quickPickPageItem } from '../utils/quickPickPageItem';
import { quickPickSectionLabel } from '../utils/quickPickSectionLabel';

interface QuickPickKeysOptions {
	/** The list's element; null until it mounts. */
	readonly list: HTMLElement | null;
	readonly platform: KeyboardShortcutPlatform;
	readonly session: WorkbenchQuickInputSession;
	readonly sessions: WorkbenchQuickInputSessions;
}

/** Scrolls a list so that an element in it is at its top, if none of the element shows. */
function scrollToTopUnlessShown(list: HTMLElement, element: Element): void {
	const top = list.getBoundingClientRect().top + list.clientTop;
	const bounds = element.getBoundingClientRect();
	if (bounds.bottom > top && bounds.top < top + list.clientHeight) return;
	list.scrollTop += bounds.top - top;
}

/**
 * VS Code's list keys for a pick, which its field hands over: they move the active item by one, by
 * as much of the list as shows, to either end, or to another section. A section whose label is out
 * of sight then shows from its label on. Answers whether the key was one of them.
 */
export function useQuickPickKeys({
	list,
	platform,
	session,
	sessions,
}: QuickPickKeysOptions): (event: KeyboardEvent) => boolean {
	return useMemoizedFn((event: KeyboardEvent): boolean => {
		if (session.kind !== 'pick' || event.nativeEvent.isComposing) return false;
		const move = quickPickKeyMove(event, platform);
		if (move === null) return false;
		const items = list === null ? [] : [...list.querySelectorAll('[role="option"]')];
		const ids = session.rows.flatMap((row) => (row.kind === 'item' ? [row.id] : []));
		if (move === 'next-page' || move === 'previous-page') {
			if (list === null) return true;
			const active = session.activeId === null ? -1 : ids.indexOf(session.activeId);
			const direction = move === 'next-page' ? 'next' : 'previous';
			const id = ids[quickPickPageItem(list, items, active, direction) ?? -1];
			if (id !== undefined) sessions.activate(session.id, id);
			return true;
		}
		const moved = sessions.moveActive(session.id, move);
		if (list === null || moved === null) return true;
		if (move === 'first') list.scrollTop = 0;
		else if (move === 'last') list.scrollTop = list.scrollHeight;
		else if (move !== 'next' && move !== 'previous') {
			const item = items[ids.indexOf(moved)];
			const label = item === undefined ? null : quickPickSectionLabel(item);
			if (label !== null) scrollToTopUnlessShown(list, label);
		}
		return true;
	});
}
