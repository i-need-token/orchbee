import { useLayoutEffect, useState, type RefObject } from 'react';

/** Widths are told in steps, so that a drag of an edge draws the view a few times, not at each pixel. */
const STEP = 20;

/**
 * The width an element has, in steps of 20 pixels, followed as it changes; 0 before it shows. An
 * element that comes and goes while its owner stays is followed anew each time it comes, which
 * `drawn` tells; while it is away, the width it had last stays.
 */
export function useMeasuredWidth(reference: RefObject<HTMLElement | null>, drawn = true): number {
	const [width, setWidth] = useState(0);
	useLayoutEffect(() => {
		const element = reference.current;
		if (!drawn || element === null) return undefined;
		const measure = (): void => setWidth(Math.floor(element.clientWidth / STEP) * STEP);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [drawn, reference]);
	return width;
}
