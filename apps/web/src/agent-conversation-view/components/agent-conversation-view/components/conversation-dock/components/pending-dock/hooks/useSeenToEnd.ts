import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface SeenToEnd {
	/** The card's body, which scrolls where it is taller than the card may be. */
	readonly body: RefObject<HTMLDivElement | null>;
	/** A mark at the body's end. */
	readonly end: RefObject<HTMLDivElement | null>;
	/** Whether the body's end has been in sight since its content showed. */
	readonly seen: boolean;
	readonly scrollToEnd: () => void;
}

/**
 * Whether the person has had all of a card's content in sight, which answering it takes: at once for
 * content that fits, otherwise once they scrolled to its end. New content asks it again.
 */
export function useSeenToEnd(content: string): SeenToEnd {
	const body = useRef<HTMLDivElement>(null);
	const end = useRef<HTMLDivElement>(null);
	const [seen, setSeen] = useState<string | null>(null);
	useLayoutEffect(() => {
		const root = body.current;
		const mark = end.current;
		if (root === null || mark === null) return undefined;
		// Content that fits is seen before it is drawn, so its buttons never change under the pointer.
		if (mark.getBoundingClientRect().top <= root.getBoundingClientRect().bottom) {
			setSeen(content);
			return undefined;
		}
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				setSeen(content);
				observer.disconnect();
			},
			{ root },
		);
		observer.observe(mark);
		return () => observer.disconnect();
	}, [content]);
	const scrollToEnd = useMemoizedFn(() => {
		const root = body.current;
		if (root !== null) root.scrollTop = root.scrollHeight;
	});
	return { body, end, scrollToEnd, seen: seen === content };
}
