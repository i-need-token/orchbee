import type * as React from 'react';

/**
 * Takes the pointer for a divider at its press. The resizable group takes it only at the first move
 * it sees, and a divider no wider than the ground it lies in can be left before that: over a page
 * the window embeds, that move never reaches the window and the drag would not start.
 */
export function captureDividerPointer(event: React.PointerEvent<HTMLElement>): void {
	if (event.button !== 0) return;
	event.currentTarget.setPointerCapture(event.pointerId);
}
