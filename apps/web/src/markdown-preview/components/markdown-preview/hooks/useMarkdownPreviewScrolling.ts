import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

import { lineAt, markdownLines, scrollTopOfLine, shownScale } from '../../../markdown-lines';
import type {
	MarkdownPreviewPosition,
	MarkdownPreviewStart,
} from '../../../markdown-preview-ports';
import { openMarkdownSections } from '../../../openMarkdownSections';

interface MarkdownPreviewScrollingOptions {
	/** Whether all of the document shows; until it does, a place that does not show yet waits. */
	readonly complete: boolean;
	/** The element that holds what the document shows as, with an element after it at its end. */
	readonly content: RefObject<HTMLElement | null>;
	/** Told where the preview is as it scrolls, at most every 50 ms. */
	readonly onScroll: (position: MarkdownPreviewPosition) => void;
	readonly scroller: RefObject<HTMLElement | null>;
	/** The source line before which every element of the document shows. */
	readonly shownLine: number;
	readonly start: MarkdownPreviewStart;
	/** Set to whether the preview waits for the document to show the place it was sent to. */
	readonly waiting: RefObject<boolean>;
}

interface MarkdownPreviewScrolling {
	/** Whether the content waits, unseen, for the place the preview starts at to show. */
	readonly concealed: boolean;
	/** Keeps the preview where it is while its content loads again. */
	readonly hold: () => void;
	readonly scrollTo: (place: MarkdownPreviewStart) => void;
}

const REPORT_MILLISECONDS = 50;

/** The element a link's fragment names; null where none has the name. */
function fragmentElement(content: HTMLElement, fragment: string): HTMLElement | null {
	const name = fragment.toLowerCase();
	for (const element of content.querySelectorAll<HTMLElement>('[data-fragment]')) {
		if (element.dataset['fragment']?.toLowerCase() === name) return element;
	}
	return null;
}

/** Whether a place is the document's start, which shows however little of the document does. */
function isStart(place: MarkdownPreviewStart): boolean {
	if (place.kind === 'scroll-top') return place.scrollTop <= 0;
	if (place.kind === 'line') return place.line <= 0;
	return place.fragment === '' || place.fragment.toLowerCase() === 'top';
}

/**
 * How far `scroller` scrolls to show `place`, which is not the start; null for a place the document
 * has not, or one past `shownLine`, the line before which every element shows.
 */
function scrollTopOf(
	place: MarkdownPreviewStart,
	content: HTMLElement,
	scroller: HTMLElement,
	shownLine: number,
): number | null {
	if (place.kind === 'scroll-top') return place.scrollTop;
	if (place.kind === 'line') {
		if (place.line >= shownLine) return null;
		return scrollTopOfLine(markdownLines(content), scroller, place.line);
	}
	const target = fragmentElement(content, place.fragment);
	if (target === null) return null;
	openMarkdownSections(target);
	const below = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
	return scroller.scrollTop + below / shownScale(scroller);
}

/** Whether what shows of the document reaches a view's height past `scrollTop`. */
function fills(content: HTMLElement, scroller: HTMLElement, scrollTop: number): boolean {
	const end = content.lastElementChild;
	if (end === null) return true;
	const below = end.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
	return scroller.scrollTop + below / shownScale(scroller) >= scrollTop + scroller.clientHeight;
}

/**
 * Scrolls the preview to places of its document, and tells where the person scrolled it. Until the
 * person does, it keeps the place it was sent to at its top, as images load and the text changes. A
 * place waits for the document to show it, and a view's height after it, and the place the preview
 * starts at waits unseen.
 */
export function useMarkdownPreviewScrolling({
	complete,
	content,
	onScroll,
	scroller,
	shownLine,
	start,
	waiting,
}: MarkdownPreviewScrollingOptions): MarkdownPreviewScrolling {
	/** Where the preview was sent, until the person scrolls it. */
	const sent = useRef<MarkdownPreviewStart | null>(start);
	/** Where that left it, which tells its own scrolling from the person's. */
	const left = useRef(0);
	/**
	 * Whether it was sent to the document's start, and is there: nothing that loads or shows moves it,
	 * and the page need not lay the document out again to keep it there.
	 */
	const atStart = useRef(false);
	const [concealed, setConcealed] = useState(() => !isStart(start));
	const apply = useMemoizedFn(() => {
		const root = content.current;
		const element = scroller.current;
		const place = sent.current;
		if (root === null || element === null) return;
		waiting.current = false;
		if (place !== null && isStart(place)) {
			if (!atStart.current) {
				element.scrollTop = 0;
				left.current = 0;
				atStart.current = true;
			}
			setConcealed(false);
			return;
		}
		atStart.current = false;
		if (place !== null) {
			const scrollTop = scrollTopOf(place, root, element, complete ? Infinity : shownLine);
			const shows = complete || (scrollTop !== null && fills(root, element, scrollTop));
			if (!shows) {
				left.current = element.scrollTop;
				waiting.current = true;
				return;
			}
			if (scrollTop !== null) element.scrollTop = scrollTop;
		}
		left.current = element.scrollTop;
		setConcealed(false);
	});
	useLayoutEffect(apply, [apply, complete, shownLine]);
	// Its last report, as the preview goes, reads the position while the element is still in the page.
	useLayoutEffect(() => {
		const root = content.current;
		const element = scroller.current;
		const ownerWindow = element?.ownerDocument.defaultView;
		if (root === null || element === null || !ownerWindow) return undefined;
		const resizeObserver = new ownerWindow.ResizeObserver(apply);
		resizeObserver.observe(root);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const report = (): void => {
			timer = undefined;
			onScroll({
				line: lineAt(markdownLines(root), element.getBoundingClientRect().top),
				scrollTop: element.scrollTop,
			});
		};
		const onElementScroll = (): void => {
			// Scroll positions may lose a fraction of a pixel to the display's own.
			const person = sent.current === null || Math.abs(element.scrollTop - left.current) >= 1;
			if (person) {
				sent.current = null;
				atStart.current = false;
				waiting.current = false;
				setConcealed(false);
			}
			// The place of a link is the preview's own, and another line at its top is news to its owner.
			else if (sent.current?.kind !== 'fragment') return;
			timer ??= setTimeout(report, REPORT_MILLISECONDS);
		};
		element.addEventListener('scroll', onElementScroll, { passive: true });
		return () => {
			element.removeEventListener('scroll', onElementScroll);
			resizeObserver.disconnect();
			if (timer === undefined) return;
			clearTimeout(timer);
			report();
		};
	}, [apply, content, onScroll, scroller, waiting]);
	const scrollTo = useMemoizedFn((place: MarkdownPreviewStart) => {
		sent.current = place;
		apply();
	});
	const hold = useMemoizedFn(() => {
		const element = scroller.current;
		if (sent.current !== null || element === null) return;
		scrollTo({ kind: 'scroll-top', scrollTop: element.scrollTop });
	});
	return { concealed, hold, scrollTo };
}
