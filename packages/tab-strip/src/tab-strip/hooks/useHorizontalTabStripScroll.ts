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
	/** Whether the row moves to the offset at the pace its items move, as it shows what it keeps in view. */
	readonly glides: boolean;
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
 * it along either axis, the kept span glides into view whenever it changes and stands there at once
 * as the row changes its width, and a drag held at either end of the Tab area moves it in Chromium's
 * drag steps. Rows that fit never move.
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
	// The wheel and a drag move the row in steps of their own, and a row of another width than it was
	// asked at has no old place to come from.
	const [requested, setRequested] = useState({ inSteps: true, offset: 0, width: viewportWidth });
	const resized = requested.width !== viewportWidth;
	const offset = Math.min(Math.max(0, requested.offset), extent);
	const offsetRef = useRef(offset);
	const extentRef = useRef(extent);
	const viewportWidthRef = useRef(viewportWidth);
	const shownOffsetRef = useRef(offset);
	const keptWidthRef = useRef<number | null>(null);
	const notifyScrolled = useMemoizedFn(onScrolled);
	const scrollTo = useMemoizedFn((next: number, inSteps: boolean): boolean => {
		const clamped = Math.min(Math.max(0, Math.round(next)), extentRef.current);
		if (clamped === offsetRef.current) return false;
		offsetRef.current = clamped;
		setRequested({ inSteps, offset: clamped, width: viewportWidthRef.current });
		return true;
	});
	const readOffset = useMemoizedFn((): number => offsetRef.current);
	const show = useMemoizedFn((span: HorizontalTabStripSpan, inSteps: boolean): void => {
		const width = viewportWidthRef.current;
		if (extentRef.current === 0 || width === null || width <= 0) return;
		const current = offsetRef.current;
		const end = span.start + span.size;
		const clear = span.size + 2 * FADED_END <= width ? FADED_END : 0;
		if (span.size <= width && end + clear > current + width) {
			scrollTo(end + clear - width, inSteps);
		} else if (span.start - clear < current || span.size > width) {
			scrollTo(span.start - clear, inSteps);
		}
	});
	const reveal = useMemoizedFn((span: HorizontalTabStripSpan): void => show(span, false));

	// The refs take each render's values first, for the effects below and for handlers that run before
	// the next render.
	useLayoutEffect(() => {
		extentRef.current = extent;
		offsetRef.current = offset;
		viewportWidthRef.current = viewportWidth;
		if (requested.offset !== offset || (resized && extent > 0)) {
			setRequested({ inSteps: resized, offset, width: viewportWidth });
		}
		if (shownOffsetRef.current === offset) return;
		shownOffsetRef.current = offset;
		notifyScrolled();
	}, [extent, notifyScrolled, offset, requested, resized, viewportWidth]);

	useLayoutEffect(() => {
		if (keptSpanStart === null || viewportWidth === null) return;
		// A row that just came to be stands where it belongs from the start, as one of a new width does.
		show({ start: keptSpanStart, size: keptSpanSize }, keptWidthRef.current !== viewportWidth);
		keptWidthRef.current = viewportWidth;
	}, [keptSpanSize, keptSpanStart, show, viewportWidth]);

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
			else if (event.deltaMode === event.DOM_DELTA_PAGE) unit = viewportWidthRef.current ?? 0;
			if (scrollTo(offsetRef.current + delta * unit, true)) event.preventDefault();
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
			scrollTo(offsetRef.current + dragDirection * TAB_DRAG_SCROLL_INCREMENT, true);
		}, TAB_DRAG_SCROLL_INTERVAL_MS);
		return () => window.clearInterval(timer);
	}, [dragDirection, scrollTo]);

	return {
		// Fewer items than the row showed bring it back along with them.
		glides: !resized && (!requested.inSteps || requested.offset !== offset),
		goesOnAfter: offset < extent,
		goesOnBefore: offset > 0,
		offset,
		overflowing: extent > 0,
		readOffset,
		reveal,
	};
}
