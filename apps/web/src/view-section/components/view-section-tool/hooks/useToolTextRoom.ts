import { useLayoutEffect, type RefObject } from 'react';

/** The least room a tool's text is cut in: three or four letters and the dots. */
const LEAST_TEXT_ROOM = 32;

/**
 * Marks a tool whose text has less room than a few letters need with `data-text-short`, which hides
 * the text and leaves the icon alone, so that a narrow column never shows one letter and two dots.
 * The hidden text keeps its place in the layout, so the mark never changes what it is measured by,
 * and the tool marks itself as its room or its text changes, so a resize renders nothing.
 */
export function useToolTextRoom(
	textReference: RefObject<HTMLElement | null>,
	text: string | undefined,
): void {
	useLayoutEffect(() => {
		const element = textReference.current;
		const tool = element?.parentElement ?? null;
		if (element === null || tool === null || text === undefined) return undefined;
		// A whole pixel, so the rounding of a fractional width never hides a text that shows whole.
		const mark = () => {
			const cut = element.scrollWidth - element.clientWidth >= 1;
			tool.toggleAttribute('data-text-short', cut && element.clientWidth < LEAST_TEXT_ROOM);
		};
		mark();
		const observer = new ResizeObserver(mark);
		observer.observe(element);
		return () => {
			observer.disconnect();
		};
	}, [text, textReference]);
}
