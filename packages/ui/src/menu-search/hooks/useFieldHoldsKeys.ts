import { useEffect, type RefObject } from 'react';

/** Whether a key goes into a field from anywhere in its menu; a space on a row presses that row. */
function types({ altKey, ctrlKey, key, metaKey }: KeyboardEvent): boolean {
	const typed = key === 'Backspace' || (key.length === 1 && key !== ' ');
	return typed && !altKey && !ctrlKey && !metaKey;
}

/**
 * Leaves the keys of a menu to the field that heads it. A row has them while the pointer rests on it, and
 * the menu itself once the pointer leaves that row or typing takes it off the list: the field takes them
 * back from the menu at once, and what is typed on a row, or on anything else in the menu, goes into it.
 * A touch leaves them with the menu, so that no on-screen keyboard comes up by itself.
 */
export function useFieldHoldsKeys(
	field: RefObject<HTMLInputElement | null>,
	list: RefObject<HTMLElement | null>,
): void {
	useEffect(() => {
		const input = field.current;
		const menu = input?.closest<HTMLElement>('[role="menu"]') ?? null;
		if (input === null || menu === null) return undefined;
		const onFocus = ({ target }: FocusEvent): void => {
			if (target !== menu && target !== list.current) return;
			if (window.matchMedia?.('(pointer: coarse)').matches) return;
			input.focus({ preventScroll: true });
		};
		const onKey = (event: KeyboardEvent): void => {
			if (event.target === input || event.isComposing || !types(event)) return;
			// The menu's own search by first letters must not take what the field is given.
			event.stopPropagation();
			input.focus({ preventScroll: true });
		};
		menu.addEventListener('focusin', onFocus);
		menu.addEventListener('keydown', onKey, true);
		return () => {
			menu.removeEventListener('focusin', onFocus);
			menu.removeEventListener('keydown', onKey, true);
		};
	}, [field, list]);
}
