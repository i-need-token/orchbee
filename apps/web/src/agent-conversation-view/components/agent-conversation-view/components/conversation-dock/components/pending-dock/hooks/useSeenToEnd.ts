import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface SeenToEnd {
	/** The card's body, which scrolls where it is taller than the card may be. */
	readonly body: RefObject<HTMLDivElement | null>;
	/** A mark at the body's end. */
	readonly end: RefObject<HTMLDivElement | null>;
	/**
	 * How often a press scrolled to the end. The answers come under the pointer then, so each is to
	 * take no second press of a double click.
	 */
	readonly jumps: number;
	/** Whether nothing of the content is left below that has yet to be in sight. */
	readonly seen: boolean;
	readonly scrollToEnd: () => void;
}

/**
 * Whether the person has had all of a card's content in sight, which answering it takes: at once for
 * content that fits, otherwise once they scrolled to its end. New content asks it again, so `content`
 * changes with whatever makes the card longer by itself.
 */
export function useSeenToEnd(content: string): SeenToEnd {
	const body = useRef<HTMLDivElement>(null);
	const end = useRef<HTMLDivElement>(null);
	const [unseen, setUnseen] = useState<string | null>(null);
	const [jumps, setJumps] = useState(0);
	useLayoutEffect(() => {
		const root = body.current;
		const mark = end.current;
		if (root === null || mark === null) return undefined;
		// Looked at before it is drawn, so that a card's buttons never change under the pointer, and
		// without the way down in its foot, which would take the room content needs to fit.
		const fits = mark.getBoundingClientRect().top <= root.getBoundingClientRect().bottom;
		setUnseen(fits ? null : content);
		if (fits) return undefined;
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				setUnseen(null);
				observer.disconnect();
			},
			{ root },
		);
		observer.observe(mark);
		return () => observer.disconnect();
	}, [content]);
	const scrollToEnd = useMemoizedFn(() => {
		const root = body.current;
		if (root === null) return;
		root.scrollTop = root.scrollHeight;
		setJumps((count) => count + 1);
	});
	return { body, end, jumps, scrollToEnd, seen: unseen !== content };
}
