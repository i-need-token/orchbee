import type { PointerEvent } from 'react';

/** Keeps the keys in the field as the pointer presses something else of a session. */
export function keepFocus(event: PointerEvent): void {
	event.preventDefault();
}
