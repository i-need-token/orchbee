import type * as React from 'react';

/**
 * Whether the focus leaves a field for a button of its own row, such as Restore, which discards the
 * draft instead of saving it first.
 */
export function leavesForRowAction(event: React.FocusEvent<HTMLElement>): boolean {
	const next = event.relatedTarget;
	const row = event.currentTarget.closest('[data-settings-row]');
	return next instanceof HTMLButtonElement && row?.contains(next) === true;
}
