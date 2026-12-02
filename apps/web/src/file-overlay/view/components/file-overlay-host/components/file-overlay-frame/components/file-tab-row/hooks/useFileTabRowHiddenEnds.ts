import { useLayoutEffect, type RefObject } from 'react';

/**
 * Marks each end of the row that tabs lie hidden past, which the row fades out toward: the row
 * carries `data-hidden-start` while it has scrolled from its start, and `data-hidden-end` while its
 * tabs reach past its end. It marks the row itself as the row scrolls or either it or its tabs change
 * width, so a scroll renders nothing. `listReference` holds the tabs inside the row.
 */
export function useFileTabRowHiddenEnds(
	rowReference: RefObject<HTMLElement | null>,
	listReference: RefObject<HTMLElement | null>,
): void {
	useLayoutEffect(() => {
		const row = rowReference.current;
		const list = listReference.current;
		if (row === null || list === null) return undefined;
		// A whole pixel, so the rounding of a fractional scroll never marks an end that hides nothing.
		const mark = () => {
			const scrolled = Math.abs(row.scrollLeft);
			row.toggleAttribute('data-hidden-start', scrolled >= 1);
			row.toggleAttribute('data-hidden-end', row.scrollWidth - row.clientWidth - scrolled >= 1);
		};
		mark();
		row.addEventListener('scroll', mark, { passive: true });
		const observer = new ResizeObserver(mark);
		observer.observe(row);
		observer.observe(list);
		return () => {
			row.removeEventListener('scroll', mark);
			observer.disconnect();
		};
	}, [listReference, rowReference]);
}
