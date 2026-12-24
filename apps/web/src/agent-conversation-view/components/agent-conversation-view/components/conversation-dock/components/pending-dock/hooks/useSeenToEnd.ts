import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface SeenToEnd {
	/** The card's body, which scrolls where it is taller than the card may be. */
	readonly body: RefObject<HTMLDivElement | null>;
	/** A mark at the body's end. */
	readonly end: RefObject<HTMLDivElement | null>;
	/**
	 * How often a press scrolled the body. The answers move under the pointer then, so each time they
	 * are to take no second press of a double click.
	 */
	readonly jumps: number;
	/** Whether nothing of the content is left below that has yet to be in sight. */
	readonly seen: boolean;
	readonly scrollToEnd: () => void;
	/**
	 * Whether what a press answers with has been in sight: all of `answer`, one of those in the body,
	 * or for null, an answer given from the foot, all of the content. Where it has not, the body
	 * scrolls to it.
	 */
	readonly shown: (answer: HTMLElement | null) => boolean;
}

/**
 * How far `root` scrolls until all of `answer` is in sight, or as much of it as fits; 0 where it is.
 * The answer moves by no more than was cut of it, so it stays under the pointer that pressed it. Its
 * outermost pixel stays cut: at the content's end the foot goes, which would move it once more.
 */
function wayTo(root: HTMLElement, answer: HTMLElement): number {
	const { top } = root.getBoundingClientRect();
	const box = answer.getBoundingClientRect();
	const above = top - box.top;
	const below = box.bottom - (top + root.clientHeight);
	if (below >= 2 && above <= -1) return Math.min(below - 1, -above);
	if (above >= 2 && below <= -1) return Math.max(1 - above, below);
	return 0;
}

/**
 * Whether the person has had a card's content in sight, which answering it takes: at once for content
 * that fits, otherwise once they scrolled to its end, or to the one answer they press in the content
 * itself. New content asks it again, so `content` changes with whatever makes the card longer by
 * itself.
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
	const seen = unseen !== content;
	const shown = useMemoizedFn((answer: HTMLElement | null) => {
		if (answer === null) {
			if (!seen) scrollToEnd();
			return seen;
		}
		const root = body.current;
		const way = root === null ? 0 : wayTo(root, answer);
		if (root === null || way === 0) return true;
		root.scrollTop += way;
		setJumps((count) => count + 1);
		return false;
	});
	return { body, end, jumps, scrollToEnd, seen, shown };
}
