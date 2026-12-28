import { useLayoutEffect, type RefObject } from 'react';

/**
 * Marks each end of the list that rows lie past, which the list fades out toward: `data-more-above` while
 * it has scrolled from its top, and `data-more-below` while its rows reach past its foot. It marks the
 * list itself, as the list scrolls, changes height or shows other rows, so a scroll renders nothing.
 */
export function useRowsPastEnds(list: RefObject<HTMLElement | null>): void {
	useLayoutEffect(() => {
		const element = list.current;
		if (element === null) return undefined;
		// A whole pixel, so the rounding of a fractional scroll never marks an end that hides nothing.
		const mark = (): void => {
			const { clientHeight, scrollHeight, scrollTop } = element;
			element.toggleAttribute('data-more-above', scrollTop >= 1);
			element.toggleAttribute('data-more-below', scrollHeight - clientHeight - scrollTop >= 1);
		};
		mark();
		element.addEventListener('scroll', mark, { passive: true });
		const observer = new ResizeObserver(mark);
		observer.observe(element);
		return () => {
			element.removeEventListener('scroll', mark);
			observer.disconnect();
		};
	});
}
