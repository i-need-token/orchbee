import { useLayoutEffect, useRef, type RefObject } from 'react';

/** How close to its end what a box shows still counts as shown to the end, in pixels. */
const NEAR_END = 8;

/**
 * A box that shows the end of `shown`, and goes on showing it as that changes, until the person
 * scrolls away from there.
 */
export function useEndFollowed(shown: unknown): RefObject<HTMLDivElement | null> {
	const box = useRef<HTMLDivElement>(null);
	const atEnd = useRef(true);
	useLayoutEffect(() => {
		const element = box.current;
		if (element === null) return undefined;
		if (atEnd.current) element.scrollTop = element.scrollHeight;
		const note = (): void => {
			atEnd.current = element.scrollTop + element.clientHeight >= element.scrollHeight - NEAR_END;
		};
		element.addEventListener('scroll', note);
		return () => element.removeEventListener('scroll', note);
	}, [shown]);
	return box;
}
