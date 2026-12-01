import type { MouseEvent } from 'react';

/** A press of a button leaves the keys where they are, as VS Code's toolbars and hints do. */
export function keepKeys(event: MouseEvent<HTMLElement>): void {
	event.preventDefault();
}
