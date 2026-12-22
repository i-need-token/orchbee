import { useEffect, useRef, type RefObject } from 'react';

/**
 * Keeps the keys in the conversation where they would fall out of it: into the list as the Agent
 * exits, whose input box takes none from then on, and into the input box once the Agent runs again,
 * where the button that opened it goes, but into the list on a touch screen, whose keyboard would
 * cover it.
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
		const fell =
			activeElement === body ||
			(activeElement instanceof HTMLTextAreaElement && activeElement.disabled);
		if (!fell || (!away && !touch && focusInput())) return;
		list.current?.focus({ preventScroll: true });
	}, [away, focusInput, list, touch]);
}
