import { useEffect, useState, type RefObject } from 'react';

/** How far around what shows counts as near: as much again above and below it. */
const NEAR = '100% 0px';

/**
 * Whether an element of the part `room` that scrolls has come near sight, which it stays from then on;
 * at once where `atOnce`, for what is to show first.
 */
export function useNearSight(
	element: RefObject<HTMLElement | null>,
	room: RefObject<HTMLElement | null>,
	atOnce: boolean,
): boolean {
	const [near, setNear] = useState(atOnce);
	if (atOnce && !near) setNear(true);
	useEffect(() => {
		const { current } = element;
		if (near || current === null) return undefined;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some(({ isIntersecting }) => isIntersecting)) setNear(true);
			},
			{ root: room.current, rootMargin: NEAR },
		);
		observer.observe(current);
		return () => observer.disconnect();
	}, [element, near, room]);
	return near;
}
