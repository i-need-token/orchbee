import { rowKeyAt } from '../../../model/graph-row-keys';
import type { ShownHistory } from '../../../model/shown-history';

/** The key of the row a part of the list is in; null outside the rows. */
export function hitRow(history: ShownHistory, target: EventTarget | null): string | null {
	const row = target instanceof Element ? target.closest('[data-row]') : null;
	return row === null ? null : rowKeyAt(history, Number(row.getAttribute('data-row')));
}

/**
 * The branch or tag a part of the list names, by its full name: the one whose label it is in, or the
 * remote branch whose remote it is within a label.
 */
export function hitLabel(target: EventTarget | null): string | null {
	const label = target instanceof Element ? target.closest('[data-reference]') : null;
	return label?.getAttribute('data-reference') ?? null;
}

/** Whether a part of the list is the button that shows more of a row's labels, or fewer again. */
export function hitLabelsButton(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest('[data-row-labels]') !== null;
}

/** The button that opens a row's menu, if a part of the list is in it. */
export function hitMenuButton(target: EventTarget | null): Element | null {
	return target instanceof Element ? target.closest('[data-row-menu]') : null;
}
