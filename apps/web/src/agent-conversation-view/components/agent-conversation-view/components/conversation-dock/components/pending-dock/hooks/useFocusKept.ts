import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Keeps focus with the dock's requests when what held it leaves: where focus was in a card that was
 * answered or withdrawn, it moves to the card that shows next, otherwise back to the input box.
 * Focus elsewhere never moves.
 */
export function useFocusKept(
	root: RefObject<HTMLElement | null>,
	/** What shows, which changes as a card leaves or another takes its place. */
	shown: string,
	focusNext: () => boolean,
	fallback: () => void,
): void {
	const inside = useRef(false);
	useEffect(() => {
		const element = root.current;
		if (element === null) return undefined;
		const enter = (): void => {
			inside.current = true;
		};
		const leave = (event: FocusEvent): void => {
			const next = event.relatedTarget;
			if (next instanceof Node && !element.contains(next)) inside.current = false;
		};
		element.addEventListener('focusin', enter);
		element.addEventListener('focusout', leave);
		return () => {
			element.removeEventListener('focusin', enter);
			element.removeEventListener('focusout', leave);
		};
	}, [root]);
	useLayoutEffect(() => {
		if (!inside.current) return;
		const active = document.activeElement;
		if (active !== null && active !== document.body) return;
		inside.current = false;
		if (!focusNext()) fallback();
	}, [fallback, focusNext, shown]);
}
