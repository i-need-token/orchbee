import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useRef, type RefObject } from 'react';

/**
 * Moves focus to the first box of a page whenever `cause` becomes another one: that the Agent finds
 * fault with what the box holds, which has to change before anything else, or the next form after
 * the one the person handed in. `asked` is the box the Agent asks for on top of those, from 0, which
 * takes it in the same way; -1 for none. Focus outside the page's card stays there. Returns the
 * card's ref.
 */
export function useBoxFocus(cause: string | null, asked: number): RefObject<HTMLElement | null> {
	const card = useRef<HTMLElement>(null);
	const focusBox = useMemoizedFn((at: number) => {
		if (card.current?.contains(document.activeElement) !== true) return;
		card.current.querySelectorAll<HTMLElement>('[data-page-field]')[at]?.focus();
	});
	useEffect(() => {
		if (cause !== null) focusBox(0);
	}, [cause, focusBox]);
	useEffect(() => {
		if (asked !== -1) focusBox(asked);
	}, [asked, focusBox]);
	return card;
}
