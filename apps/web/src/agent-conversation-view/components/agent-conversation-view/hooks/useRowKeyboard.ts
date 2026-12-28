import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

import type { ConversationRow } from '../../../../agent-conversation-policy';
import type { ConversationViewport } from '../../../ConversationViewport';
import { TEXT_FIELD } from '../utils/text-field';

/** Where a row the keys move to shows when it was out of sight, below the list's top edge. */
const KEYED_OFFSET = 48;
/** Where the keys keep to themselves: a text field, controls that take the arrows, and what they scroll. */
const OWN_KEYS = `${TEXT_FIELD}, [role="menu"], [role="listbox"], [role="radiogroup"], [role="tablist"], [role="slider"], [data-changes-card]`;

function rowElement(list: HTMLElement | null, key: string): HTMLElement | null {
	return list?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(key)}"]`) ?? null;
}

/** Whether all of an element shows in the list. */
function inSight(list: HTMLElement, element: HTMLElement): boolean {
	const shown = list.getBoundingClientRect();
	const { bottom, top } = element.getBoundingClientRect();
	return top >= shown.top && bottom <= shown.bottom;
}

/**
 * The keys of a conversation's list: once Tab takes focus into it, the up and down arrows move it from
 * row to row, bringing a row out of sight into it, and Enter or Space opens or folds the row that has
 * it. A row's own controls keep their keys.
 */
export function useRowKeyboard(
	list: RefObject<HTMLElement | null>,
	rows: readonly ConversationRow[],
	viewport: ConversationViewport,
): (event: KeyboardEvent<HTMLElement>) => void {
	/** A row the keys moved to before it was drawn, which takes focus once it is. */
	const pending = useRef<string | null>(null);
	useLayoutEffect(() => {
		const key = pending.current;
		const element = key === null ? null : rowElement(list.current, key);
		if (element === null) return;
		pending.current = null;
		element.focus({ preventScroll: true });
	});
	return useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		const { key, target } = event;
		const root = list.current;
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (root === null || !(target instanceof HTMLElement) || target.closest(OWN_KEYS) !== null) {
			return;
		}
		const row = target.closest<HTMLElement>('[data-row-key]');
		if (key === 'Enter' || key === ' ') {
			if (row !== target) return;
			const control = row.querySelector<HTMLElement>('[aria-expanded]');
			if (control === null) return;
			event.preventDefault();
			control.click();
			return;
		}
		if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
		const step = key === 'ArrowDown' ? 1 : -1;
		let index: number;
		if (row === null) {
			const shown = viewport.inSight();
			const edge = step > 0 ? shown[0] : shown.at(-1);
			index = edge === undefined ? -1 : rows.indexOf(edge);
		} else {
			const at = rows.findIndex((one) => one.key === row.dataset['rowKey']);
			index = at < 0 ? -1 : at + step;
		}
		while (rows[index]?.kind === 'placeholder') index += step;
		const next = rows[index];
		if (next === undefined) return;
		event.preventDefault();
		const element = rowElement(root, next.key);
		if (element !== null && inSight(root, element)) {
			element.focus({ preventScroll: true });
			return;
		}
		pending.current = next.key;
		viewport.reveal(next.key, step > 0 ? root.clientHeight - KEYED_OFFSET * 2 : KEYED_OFFSET);
	});
}
