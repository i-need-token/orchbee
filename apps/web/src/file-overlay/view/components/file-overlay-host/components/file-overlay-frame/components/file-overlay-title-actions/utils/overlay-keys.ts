import type { MouseEvent } from 'react';

/**
 * Where a title row's controls leave the keys: the view they act for, as a Panel's whose title bar
 * holds them. Absent, it is the overlay's frame the control is in.
 */
export type OverlayKeysArea = () => Element | null;

/** What has the keys inside the view a control of its title acts for; null where nothing has. */
export function overlayKeys(control: HTMLElement, area?: OverlayKeysArea): HTMLElement | null {
	const { activeElement } = control.ownerDocument;
	const view = area === undefined ? control.closest('[data-slot="file-overlay-frame"]') : area();
	return activeElement instanceof HTMLElement && view?.contains(activeElement) === true
		? activeElement
		: null;
}

/** A press leaves the keys inside the view where they are, as VS Code's title actions do. */
export function keepOverlayKeys(event: MouseEvent<HTMLElement>, area?: OverlayKeysArea): void {
	if (overlayKeys(event.currentTarget, area) !== null) event.preventDefault();
}
