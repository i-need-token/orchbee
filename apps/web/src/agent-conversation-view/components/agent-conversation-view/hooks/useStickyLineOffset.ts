import { useLayoutEffect, type RefObject } from 'react';

/**
 * Keeps the headers of an opened process's code blocks in sight under the fold line that stays
 * above the process: while the line shows, they stay as far below the top as it is tall. Only the
 * process at the top has the line above it, so the headers of the rest stay at the top itself.
 */
export function useStickyLineOffset(
	rowsReference: RefObject<HTMLElement | null>,
	lineReference: RefObject<HTMLElement | null>,
	shows: boolean,
): void {
	useLayoutEffect(() => {
		const rows = rowsReference.current;
		if (rows === null) return;
		const line = shows ? lineReference.current?.firstElementChild : null;
		const height = line?.getBoundingClientRect().height ?? 0;
		rows.style.setProperty('--ob-comp-markdown-message-code-header-offset', `${String(height)}px`);
	}, [lineReference, rowsReference, shows]);
}
