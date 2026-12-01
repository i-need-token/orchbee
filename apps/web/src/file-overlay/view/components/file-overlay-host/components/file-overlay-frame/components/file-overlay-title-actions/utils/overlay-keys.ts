import type { MouseEvent } from 'react';

/** What has the keys inside the overlay that a control of its title row is in; null where nothing has. */
export function overlayKeys(control: HTMLElement): HTMLElement | null {
	const { activeElement } = control.ownerDocument;
	const frame = control.closest('[data-slot="file-overlay-frame"]');
	return activeElement instanceof HTMLElement && frame?.contains(activeElement) === true
		? activeElement
		: null;
}

/** A press leaves the keys inside the overlay where they are, as VS Code's title actions do. */
export function keepOverlayKeys(event: MouseEvent<HTMLElement>): void {
	if (overlayKeys(event.currentTarget) !== null) event.preventDefault();
}
