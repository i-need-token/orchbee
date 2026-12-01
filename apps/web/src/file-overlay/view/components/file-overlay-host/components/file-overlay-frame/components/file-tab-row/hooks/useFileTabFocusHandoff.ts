import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Keeps the keys in the overlay while a tab holds them. When a key shows another tab than the focused
 * one, or the focused tab leaves the row, as when its close button or a middle click closes it, the
 * active tab takes them by `giveKeys` and hands them on to its content, as VS Code's editors take the
 * focus as they open; the focus would otherwise stay behind, or fall to the page and leave the next
 * keys going nowhere. Returns what a tab calls as it leaves with the focus; the row gives the keys
 * once the change has rendered.
 */
export function useFileTabFocusHandoff(
	rowReference: RefObject<HTMLElement | null>,
	activeId: string | null,
	giveKeys: () => void,
): () => void {
	const handoff = useRef(false);
	// Without dependencies it runs after every render of the row, and a closed tab renders the row.
	useLayoutEffect(() => {
		if (!handoff.current) return;
		handoff.current = false;
		giveKeys();
	});
	useLayoutEffect(() => {
		const row = rowReference.current;
		const focused = row?.ownerDocument.activeElement ?? null;
		if (row === null || focused === null || !row.contains(focused)) return;
		if (!focused.matches('[data-active]')) giveKeys();
	}, [activeId, giveKeys, rowReference]);
	return useMemoizedFn(() => {
		handoff.current = true;
	});
}
