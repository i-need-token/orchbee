import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, type RefObject } from 'react';

/** What a menu in the input box's row of controls takes to hand the keys on. */
export interface MenuFocus {
	/** Where the keys go as the menu closes, by what closed it; true for the button that opened it. */
	readonly finalFocus: (closedBy: string) => HTMLElement | true;
	/** The menu opens or closes, by what and why, as the menu itself tells it. */
	readonly onOpenChange: (
		open: boolean,
		details: { readonly event: Event; readonly reason: string },
	) => void;
	/** A command typed in the box opened the menu, so the keys go back there however it closes. */
	readonly openedFromBox: () => void;
}

/**
 * Hands the keys on as a menu in the input box's row of controls closes: to `box` once something was
 * chosen, as the person goes on writing the message, and where the mouse or a command typed there
 * opened the menu; else back to the menu's button. A finger brings up the screen's keyboard with the
 * box, so after one the keys stay there only where the choice itself put them.
 */
export function useMenuFocus(box: RefObject<HTMLElement | null>): MenuFocus {
	const toBox = useRef(false);
	const finalFocus = useMemoizedFn((closedBy: string) => {
		const takes = closedBy === 'touch' ? document.activeElement === box.current : toBox.current;
		return (takes ? box.current : null) ?? true;
	});
	const onOpenChange: MenuFocus['onOpenChange'] = useMemoizedFn((open, { event, reason }) => {
		// The mouse opens a menu as it is pressed, a key with the click it makes.
		if (open) toBox.current = event.type === 'mousedown';
		else if (reason === 'item-press') toBox.current = true;
	});
	const openedFromBox = useMemoizedFn(() => {
		toBox.current = true;
	});
	return { finalFocus, onOpenChange, openedFromBox };
}
