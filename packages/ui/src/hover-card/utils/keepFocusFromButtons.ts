import type { MouseEvent } from 'react';

/** A press on one of a card's buttons leaves the keys, which would go with the button. */
export function keepFocusFromButtons(event: MouseEvent): void {
	if (event.target instanceof Element && event.target.closest('button') !== null) {
		event.preventDefault();
	}
}
