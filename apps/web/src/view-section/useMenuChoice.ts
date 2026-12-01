import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, type RefObject } from 'react';

/** A menu's chosen row, as its content and its rows take part in it. */
export interface MenuChoice {
	/** Keeps what a chosen row runs. */
	readonly choose: (run: () => void) => void;
	/** The content's `finalFocus`, which runs the chosen row. */
	readonly finalFocus: () => HTMLElement | false;
}

/**
 * VS Code hides a menu and gives the keys back before the chosen command runs, so the command acts
 * from where the person was and one that opens a picker or a question keeps the keys there. A chosen
 * row therefore runs as the closed menu leaves, once `target`, the tree or button the menu opened
 * over, has the keys.
 */
export function useMenuChoice(target: RefObject<HTMLElement | null>): MenuChoice {
	const chosen = useRef<(() => void) | null>(null);
	const choose = useMemoizedFn((run: () => void) => {
		chosen.current = run;
	});
	// Base UI asks where the keys go as the closed menu leaves the document, after the focus it holds
	// while open could take them back from a chosen command.
	const finalFocus = useMemoizedFn((): HTMLElement | false => {
		const run = chosen.current;
		chosen.current = null;
		const element = target.current;
		// What left the document or lies in a hidden view cannot take the keys.
		const taking =
			element !== null && element.isConnected && element.closest('[hidden]') === null
				? element
				: null;
		if (run === null) {
			if (taking === null) return false;
			const { activeElement, body } = taking.ownerDocument;
			// A press outside has placed the keys already; Base UI would take them back.
			const placed =
				activeElement !== null &&
				activeElement !== body &&
				activeElement.closest('[role="menu"]') === null;
			return placed ? false : taking;
		}
		taking?.focus({ preventScroll: true });
		run();
		return false;
	});
	return { choose, finalFocus };
}
