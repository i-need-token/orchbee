import { useEffect, useRef, type RefObject } from 'react';

/**
 * Keeps the keys in the conversation where they would fall out of it, as the Agent exits and as it
 * runs again: in the input box, which holds on to them while it takes no text. On a touch screen
 * they leave the box as the Agent exits, whose keyboard would cover the list, and go into the list
 * once the Agent runs again, where the button that opened it goes.
 */
export function useKeysAcrossExit(
	away: boolean,
	touch: boolean,
	list: RefObject<HTMLElement | null>,
	focusInput: () => boolean,
): void {
	const was = useRef(away);
	useEffect(() => {
		if (was.current === away) return;
		was.current = away;
		const { activeElement, body } = document;
		if (touch && away) {
			if (activeElement instanceof HTMLTextAreaElement && activeElement.readOnly) {
				activeElement.blur();
			}
			return;
		}
		if (activeElement !== body || (!touch && focusInput())) return;
		list.current?.focus({ preventScroll: true });
	}, [away, focusInput, list, touch]);
}
