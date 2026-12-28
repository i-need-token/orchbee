/** A place in the window, by the edges of what stands there. */
interface WindowPlace {
	readonly left: number;
	readonly top: number;
}

/** The input box and what stands by it, whose texts no message quotes. */
const DOCK = '[data-slot="conversation-dock"]';

function elementAt(node: Node): Element | null {
	return node instanceof Element ? node : node.parentElement;
}

function scrolls(element: Element): boolean {
	const { overflowY } = getComputedStyle(element);
	return overflowY === 'auto' || overflowY === 'scroll';
}

/**
 * What is selected in a frame that shows a conversation's texts: in a view's list or its card of
 * changes, or in the window of all of a turn's. Of a selection that goes on past what it began in, as
 * into the input box, the part that is there. Null for none, and for one that began anywhere else.
 */
export function selectedRange(frame: HTMLElement): Range | null {
	const selection = document.getSelection();
	if (selection === null || selection.isCollapsed || selection.anchorNode === null) return null;
	const anchor = elementAt(selection.anchorNode);
	if (anchor === null || !frame.contains(anchor) || anchor.closest(DOCK) !== null) return null;
	let scroller: Element | null = null;
	for (let at: Element | null = anchor; at !== null && at !== frame; at = at.parentElement) {
		if (scrolls(at)) scroller = at;
	}
	if (scroller === null) return null;
	const range = selection.getRangeAt(0).cloneRange();
	if (!scroller.contains(range.startContainer)) range.setStart(scroller, 0);
	if (!scroller.contains(range.endContainer)) range.setEnd(scroller, scroller.childNodes.length);
	return range.collapsed ? null : range;
}

/**
 * Where a bar stands for what is selected in a frame: above its first line, or below that where the
 * window has no room, and at the top of what it scrolls in once that line is past it. Null while none
 * of the selection shows.
 */
export function placeByRange(
	range: Range,
	frame: HTMLElement,
	{ offsetHeight: height, offsetWidth: width }: HTMLElement,
): WindowPlace | null {
	const first = [...range.getClientRects()].find((line) => line.width > 0 && line.height > 0);
	const { bottom: last, left } = range.getBoundingClientRect();
	let from = 0;
	let to = window.innerHeight;
	let around = elementAt(range.commonAncestorContainer);
	while (around !== null && around !== frame) {
		if (scrolls(around)) {
			const { bottom, top } = around.getBoundingClientRect();
			from = Math.max(from, top);
			to = Math.min(to, bottom);
		}
		around = around.parentElement;
	}
	if (first === undefined || last <= from || first.top >= to) return null;
	const begins = first.top >= from;
	const above = first.top - height;
	let top = from;
	if (begins) top = above >= 0 ? above : first.bottom;
	const { left: start, right: end } = frame.getBoundingClientRect();
	const within = width <= end - start;
	const least = within ? Math.max(0, start) : 0;
	const most = (within ? Math.min(window.innerWidth, end) : window.innerWidth) - width;
	return {
		left: Math.max(least, Math.min(begins ? first.left : left, most)),
		top: Math.max(0, Math.min(top, window.innerHeight - height)),
	};
}
