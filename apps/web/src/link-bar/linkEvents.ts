import type { KeyboardEvent, MouseEvent } from 'react';

/** How a person chose a link: by a click, a tap or the middle button, or by Enter on it. */
export type LinkChoice = KeyboardEvent<HTMLElement> | MouseEvent<HTMLElement>;

/** What an element that is a link does with the pointer and the keys. */
interface LinkEvents {
	readonly onAuxClick: (event: MouseEvent<HTMLElement>) => void;
	readonly onClick: (event: MouseEvent<HTMLElement>) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
	readonly onMouseDown: (event: MouseEvent<HTMLElement>) => void;
}

/**
 * Has `follow` take every way a person chooses a link, in place of the browser, which would go to its
 * address: a click, the middle button, and Enter with whatever is held with it, once however long it
 * is down. The Enter serves nothing else then, as what `Ctrl`/`Cmd`+Enter does around the link.
 */
export function linkEvents(follow: (choice: LinkChoice) => void): LinkEvents {
	return {
		onAuxClick: (event) => {
			if (event.button !== 1) return;
			event.preventDefault();
			follow(event);
		},
		onClick: (event) => {
			event.preventDefault();
			follow(event);
		},
		onKeyDown: (event) => {
			if (event.key !== 'Enter') return;
			event.preventDefault();
			event.stopPropagation();
			if (!event.repeat) follow(event);
		},
		// Chromium starts scrolling on a middle press before the click that follows the link.
		onMouseDown: (event) => {
			if (event.button === 1) event.preventDefault();
		},
	};
}
