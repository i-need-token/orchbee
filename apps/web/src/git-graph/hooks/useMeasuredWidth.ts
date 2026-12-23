import { useLayoutEffect, useState, type RefObject } from 'react';

/** Widths are told in steps, so that a drag of an edge draws the view a few times, not at each pixel. */
const STEP = 20;

/** The width an element has, in steps of 20 pixels, followed as it changes; 0 before it shows. */
export function useMeasuredWidth(reference: RefObject<HTMLElement | null>): number {
	const [width, setWidth] = useState(0);
	useLayoutEffect(() => {
		const element = reference.current;
		if (element === null) return undefined;
		const measure = (): void => setWidth(Math.floor(element.clientWidth / STEP) * STEP);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [reference]);
	return width;
}
