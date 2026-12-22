import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
	TAB_DRAG_SCROLL_INCREMENT,
	TAB_DRAG_SCROLL_INTERVAL_MS,
} from '../dragging/tab-drag-scroll-handler';

/** Chromium's distance for one line of a wheel that counts in lines. */
const WHEEL_LINE_DISTANCE = 40;

/** How far the row fades out at an end it goes on past, which a revealed span stays clear of. */
const FADED_END = 24;

/** A stretch of the row, measured from the start of its first item. */
export interface HorizontalTabStripSpan {
	readonly start: number;
	readonly size: number;
}

export interface HorizontalTabStripScroll {
	/** Whether items lie past the end of what the row shows. */
	readonly goesOnAfter: boolean;
	/** Whether items lie before the start of what the row shows. */
	readonly goesOnBefore: boolean;
	/** How far past its start the row shows its items: 0 while they all fit. */
	readonly offset: number;
	/** Whether the items are wider than the row, which then shows them only in its Tab area. */
	readonly overflowing: boolean;
	/** The offset the row shows now, for handlers that run between renders. */
	readonly readOffset: () => number;
	/**
	 * Scrolls the least that shows the span whole and clear of a faded end, or shows its start when it
	 * is wider.
	 */
	readonly reveal: (span: HorizontalTabStripSpan) => void;
}

/**
 * Scrolls a horizontal row whose items no longer fit, as VS Code scrolls its Tabs: the wheel moves
 * it along either axis, the kept span comes into view whenever it or the row's width changes, and a
 * drag held at either end of the Tab area moves it in Chromium's drag steps. Rows that fit never
 * move.
 */
export function useHorizontalTabStripScroll({
	contentEnd,
	draggedSpan,
	keptSpanSize,
	keptSpanStart,
	onScrolled,
	trackRef,
	viewportWidth,
}: {
	/** Where the last item ends. */
	readonly contentEnd: number;
	/** Where a moving drag's Tabs lie in the visible row, or null without one. */
	readonly draggedSpan: HorizontalTabStripSpan | null;
	/** How wide the span kept in view is. */
	readonly keptSpanSize: number;
	/** Where the span kept in view starts, or null while nothing is kept there. */
	readonly keptSpanStart: number | null;
	/** Runs after the row moves. */
	readonly onScrolled: () => void;
	/** The element that takes the wheel. */
	readonly trackRef: RefObject<HTMLElement | null>;
	/** The width that shows items, or null for a row that is not measured or not horizontal. */
	readonly viewportWidth: number | null;
}): HorizontalTabStripScroll {
	const extent = viewportWidth === null ? 0 : Math.max(0, Math.round(contentEnd - viewportWidth));
	const [requestedOffset, setRequestedOffset] = useState(0);
	const offset = Math.min(Math.max(0, requestedOffset), extent);
	const offsetRef = useRef(offset);
	const extentRef = useRef(extent);
	const viewportWidthRef = useRef(viewportWidth ?? 0);
	const shownOffsetRef = useRef(offset);
	const notifyScrolled = useMemoizedFn(onScrolled);
	const scrollTo = useMemoizedFn((next: number): boolean => {
		const clamped = Math.min(Math.max(0, Math.round(next)), extentRef.current);
		if (clamped === offsetRef.current) return false;
		offsetRef.current = clamped;
		setRequestedOffset(clamped);
		return true;
	});
	const readOffset = useMemoizedFn((): number => offsetRef.current);
	const reveal = useMemoizedFn((span: HorizontalTabStripSpan): void => {
		const width = viewportWidthRef.current;
		if (extentRef.current === 0 || width <= 0) return;
		const current = offsetRef.current;
		const end = span.start + span.size;
		const clear = span.size + 2 * FADED_END <= width ? FADED_END : 0;
		if (span.size <= width && end + clear > current + width) scrollTo(end + clear - width);
		else if (span.start - clear < current || span.size > width) scrollTo(span.start - clear);
	});

	// The refs take each render's values first, for the effects below and for handlers that run before
	// the next render.
	useLayoutEffect(() => {
		extentRef.current = extent;
		offsetRef.current = offset;
		viewportWidthRef.current = viewportWidth ?? 0;
		if (requestedOffset !== offset) setRequestedOffset(offset);
		if (shownOffsetRef.current === offset) return;
		shownOffsetRef.current = offset;
		notifyScrolled();
	}, [extent, notifyScrolled, offset, requestedOffset, viewportWidth]);

	useLayoutEffect(() => {
		if (keptSpanStart === null || viewportWidth === null) return;
		reveal({ start: keptSpanStart, size: keptSpanSize });
	}, [keptSpanSize, keptSpanStart, reveal, viewportWidth]);

	const measured = viewportWidth !== null;
	useEffect(() => {
		const track = trackRef.current;
		if (track === null || !measured) return;
		const onWheel = (event: WheelEvent) => {
			// A pinch arrives as a wheel with Control held, and zooms instead.
			if (event.ctrlKey) return;
			const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
			let unit = 1;
			if (event.deltaMode === event.DOM_DELTA_LINE) unit = WHEEL_LINE_DISTANCE;
			else if (event.deltaMode === event.DOM_DELTA_PAGE) unit = viewportWidthRef.current;
			if (scrollTo(offsetRef.current + delta * unit)) event.preventDefault();
		};
		track.addEventListener('wheel', onWheel, { passive: false });
		return () => track.removeEventListener('wheel', onWheel);
	}, [measured, scrollTo, trackRef]);

	let dragDirection: -1 | 0 | 1 = 0;
	if (draggedSpan !== null && viewportWidth !== null) {
		if (draggedSpan.start <= 0 && offset > 0) dragDirection = -1;
		else if (draggedSpan.start + draggedSpan.size >= viewportWidth && offset < extent) {
			dragDirection = 1;
		}
	}
	useEffect(() => {
		if (dragDirection === 0) return;
		const timer = window.setInterval(() => {
			scrollTo(offsetRef.current + dragDirection * TAB_DRAG_SCROLL_INCREMENT);
		}, TAB_DRAG_SCROLL_INTERVAL_MS);
		return () => window.clearInterval(timer);
	}, [dragDirection, scrollTo]);

	return {
		goesOnAfter: offset < extent,
		goesOnBefore: offset > 0,
		offset,
		overflowing: extent > 0,
		readOffset,
		reveal,
	};
}
