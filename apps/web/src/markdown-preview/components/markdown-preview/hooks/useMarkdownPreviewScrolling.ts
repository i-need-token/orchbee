import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, type RefObject } from 'react';

import { lineAt, markdownLineElements, scrollTopOfLine, shownScale } from '../../../markdown-lines';
import type {
	MarkdownPreviewPosition,
	MarkdownPreviewStart,
} from '../../../markdown-preview-ports';

interface MarkdownPreviewScrollingOptions {
	/** The element that holds what the document shows as. */
	readonly content: RefObject<HTMLElement | null>;
	/** Told where the preview is as it scrolls, at most every 50 ms. */
	readonly onScroll: (position: MarkdownPreviewPosition) => void;
	readonly scroller: RefObject<HTMLElement | null>;
	readonly start: MarkdownPreviewStart;
}

interface MarkdownPreviewScrolling {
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

/** Opens the collapsed sections that hide an element. */
function reveal(element: HTMLElement): void {
	let section = element.closest('details');
	while (section !== null) {
		section.open = true;
		section = section.parentElement?.closest('details') ?? null;
	}
}

/** How far `scroller` scrolls to show `place`; null for a place the document has not. */
function scrollTopOf(
	place: MarkdownPreviewStart,
	content: HTMLElement,
	scroller: HTMLElement,
): number | null {
	if (place.kind === 'scroll-top') return place.scrollTop;
	if (place.kind === 'line') {
		return scrollTopOfLine(markdownLineElements(content), scroller, place.line);
	}
	const { fragment } = place;
	const target = fragmentElement(content, fragment);
	if (target === null) return fragment === '' || fragment.toLowerCase() === 'top' ? 0 : null;
	reveal(target);
	const below = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
	return scroller.scrollTop + below / shownScale(scroller);
}

/**
 * Scrolls the preview to places of its document, and tells where the person scrolled it. Until the
 * person does, it keeps the place it was sent to at its top, as images load and the text changes.
 */
export function useMarkdownPreviewScrolling({
	content,
	onScroll,
	scroller,
	start,
}: MarkdownPreviewScrollingOptions): MarkdownPreviewScrolling {
	/** Where the preview was sent, until the person scrolls it. */
	const sent = useRef<MarkdownPreviewStart | null>(start);
	/** Where that left it, which tells its own scrolling from the person's. */
	const left = useRef(0);
	const apply = useMemoizedFn(() => {
		const root = content.current;
		const element = scroller.current;
		const place = sent.current;
		if (root === null || element === null || place === null) return;
		const scrollTop = scrollTopOf(place, root, element);
		if (scrollTop !== null) element.scrollTop = scrollTop;
		left.current = element.scrollTop;
	});
	useLayoutEffect(apply, [apply]);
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
				line: lineAt(markdownLineElements(root), element.getBoundingClientRect().top),
				scrollTop: element.scrollTop,
			});
		};
		const onElementScroll = (): void => {
			// Scroll positions may lose a fraction of a pixel to the display's own.
			const person = sent.current === null || Math.abs(element.scrollTop - left.current) >= 1;
			if (person) sent.current = null;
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
	}, [apply, content, onScroll, scroller]);
	const scrollTo = useMemoizedFn((place: MarkdownPreviewStart) => {
		sent.current = place;
		apply();
	});
	const hold = useMemoizedFn(() => {
		const element = scroller.current;
		if (sent.current !== null || element === null) return;
		scrollTo({ kind: 'scroll-top', scrollTop: element.scrollTop });
	});
	return { hold, scrollTo };
}
