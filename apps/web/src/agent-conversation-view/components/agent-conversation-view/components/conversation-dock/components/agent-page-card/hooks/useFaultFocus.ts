import { useEffect, useRef, type RefObject } from 'react';

/**
 * Moves focus to the box of a page once the Agent finds fault with what that holds, which has to
 * change before anything else, unless focus left the page's card meanwhile. Returns the card's ref.
 */
export function useFaultFocus(fault: boolean): RefObject<HTMLElement | null> {
	const card = useRef<HTMLElement>(null);
	useEffect(() => {
		if (!fault || card.current?.contains(document.activeElement) !== true) return;
		card.current.querySelector<HTMLElement>('[data-page-field]')?.focus();
	}, [fault]);
	return card;
}
