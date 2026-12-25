import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react';

import { TEXT_FIELD } from '../utils/text-field';

/** What a press does something with. */
const CONTROL = 'a, button, label, [role="button"], [role="checkbox"]';
const CARD = '[data-card]';

/** What the view's root does with the mouse. */
interface MouseLeavesKeys {
	readonly onClickCapture: (event: MouseEvent<HTMLElement>) => void;
	readonly onMouseDown: (event: MouseEvent<HTMLElement>) => void;
	readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
}

/** What the mouse pressed in `root` that takes no keys of its own, as a popup's button does; else null. */
function pressed(root: Element, target: EventTarget): Element | null {
	const control = target instanceof Element ? target.closest(CONTROL) : null;
	if (control === null || !root.contains(control) || control.matches('[aria-haspopup]'))
		return null;
	return control;
}

/**
 * Leaves the keys in the text field of the view that had them as the mouse presses a button, a line
 * or a link there, so that the person goes on typing as before: an input method, which composes only
 * in a text field, loses the first letter anywhere else. A card has keys of its own, which it keeps
 * but where the press was its last, as of an answer.
 */
export function useMouseLeavesKeys(frame: RefObject<HTMLElement | null>): MouseLeavesKeys {
	/** The text field that had the keys as the mouse was pressed; null for none. */
	const typedIn = useRef<HTMLElement | null>(null);
	const onPointerDown = useMemoizedFn(({ button, pointerType }: PointerEvent<HTMLElement>) => {
		const { activeElement } = document;
		const typing =
			button === 0 &&
			pointerType === 'mouse' &&
			activeElement instanceof HTMLElement &&
			activeElement.matches(TEXT_FIELD) &&
			frame.current?.contains(activeElement) === true;
		typedIn.current = typing ? activeElement : null;
	});
	const onMouseDown = useMemoizedFn((event: MouseEvent<HTMLElement>) => {
		if (typedIn.current === null) return;
		const control = pressed(event.currentTarget, event.target);
		if (control?.matches('button') === true && control.closest(CARD) === null) {
			event.preventDefault();
		}
	});
	// A line or a link takes the keys as it is pressed, since a drag over it selects its text.
	const onClickCapture = useMemoizedFn((event: MouseEvent<HTMLElement>) => {
		const field = typedIn.current;
		typedIn.current = null;
		const control = pressed(event.currentTarget, event.target);
		// A key that presses something counts no clicks.
		if (field === null || control === null || event.detail === 0) return;
		const giveBack = (): void => {
			const { activeElement, body } = document;
			const stays = activeElement === null || activeElement === body;
			if (!stays && !control.contains(activeElement) && !activeElement.contains(control)) return;
			if (document.getSelection()?.isCollapsed !== false) field.focus({ preventScroll: true });
		};
		const inCard = control.closest(CARD) !== null;
		// A label hands the keys to what it names only once this is over.
		if (!inCard && !control.matches('label')) {
			giveBack();
			return;
		}
		requestAnimationFrame(() => {
			if (!inCard || !control.isConnected || control.matches(':disabled')) giveBack();
		});
	});
	return { onClickCapture, onMouseDown, onPointerDown };
}
