import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useState } from 'react';

/**
 * How high an element is, in pixels, followed as it changes; 0 before it shows. While more of what it
 * says is on its way it stays as high as it was, so that what stands below it moves once, not twice.
 */
export function useNeededHeight(element: HTMLElement | null, settled: boolean): number {
	const [height, setHeight] = useState(0);
	const measure = useMemoizedFn(() => {
		if (element === null || (!settled && height > 0)) return;
		// Its rectangle would be smaller where the window draws a small picture of what it shows.
		const { offsetHeight } = element;
		// A pixel more, for the fraction of one that is left out. Hidden, it has no height to tell of.
		if (offsetHeight > 0) setHeight(offsetHeight + 1);
	});
	// What a render changes is measured before it shows; the observer tells of everything else.
	useLayoutEffect(measure);
	useLayoutEffect(() => {
		if (element === null) return undefined;
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [element, measure]);
	return height;
}
