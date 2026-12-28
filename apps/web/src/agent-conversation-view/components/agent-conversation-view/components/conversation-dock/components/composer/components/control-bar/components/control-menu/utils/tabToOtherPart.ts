import type { KeyboardEvent } from 'react';

/**
 * Tab in the model's menu goes from its models to the efforts below them, and from there back to the
 * field that finds a model, since the arrows would pass every model on the way.
 */
export function tabToOtherPart(event: KeyboardEvent<HTMLElement>): void {
	const { currentTarget, key, target } = event;
	if (key !== 'Tab') return;
	const atEfforts = target instanceof Element && target.closest('[data-effort]') !== null;
	const next = atEfforts
		? currentTarget.querySelector<HTMLElement>('input, [role="menuitemradio"][aria-checked="true"]')
		: (currentTarget.querySelector<HTMLElement>('[data-effort][aria-checked="true"]') ??
			currentTarget.querySelector<HTMLElement>('[data-effort]'));
	if (next === null) return;
	event.preventDefault();
	event.stopPropagation();
	next.focus();
}
