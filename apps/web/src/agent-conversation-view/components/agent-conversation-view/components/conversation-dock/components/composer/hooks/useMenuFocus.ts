import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, type RefObject } from 'react';

/** What a menu in the input box's row of controls takes to hand the keys on. */
export interface MenuFocus {
	/** Where the keys go as the menu closes; true for the button that opened it. */
	readonly finalFocus: () => HTMLElement | true;
	/** The menu opens or closes, and why, as the menu itself tells it. */
	readonly onOpenChange: (open: boolean, details: { readonly reason: string }) => void;
	/** A command typed in the box opened the menu, so the keys go back there however it closes. */
	readonly openedFromBox: () => void;
}

/**
 * Hands the keys on as a menu in the input box's row of controls closes: to `box` once something was
 * chosen, as the person goes on writing the message, and where a command typed there opened the menu;
 * else back to the menu's button.
 */
export function useMenuFocus(box: RefObject<HTMLElement | null>): MenuFocus {
	const toBox = useRef(false);
	const finalFocus = useMemoizedFn(() => (toBox.current ? box.current : null) ?? true);
	const onOpenChange = useMemoizedFn((open: boolean, { reason }: { readonly reason: string }) => {
		toBox.current = !open && (toBox.current || reason === 'item-press');
	});
	const openedFromBox = useMemoizedFn(() => {
		toBox.current = true;
	});
	return { finalFocus, onOpenChange, openedFromBox };
}
