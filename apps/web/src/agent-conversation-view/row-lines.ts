/**
 * A line of a conversation's drawn row, found again once the row is drawn anew or wraps at another
 * width: the path of child elements from the row to the element that holds it, and how many
 * characters of that element's text come before the line's first, or null for the element's own
 * top, as an image's.
 */
export interface RowLine {
	readonly path: readonly number[];
	readonly text: number | null;
	/** How far the line's top was below the row's top, in CSS pixels. */
	readonly top: number;
}

/** Where a line starts in a row as drawn now: a character of a text node, or an element's top. */
export interface RowLineStart {
	readonly node: Node;
	/** The character's index in its text node; 0 for an element. */
	readonly offset: number;
}

/** A line found in a drawn row, and where it starts as drawn now. */
export interface FoundRowLine {
	readonly line: RowLine;
	readonly start: RowLineStart;
}

/** How many characters past one that shows nothing, as a space that folds away, a look goes on. */
const NEAR = 16;

function shows(box: DOMRect): boolean {
	return box.width > 0 || box.height > 0;
}

/** The box of the first character that shows at or just after `offset` in `node`; null for none. */
function characterBox(range: Range, node: Text, offset: number): DOMRect | null {
	const end = Math.min(node.length, offset + NEAR);
	for (let at = offset; at < end; at += 1) {
		range.setStart(node, at);
		range.setEnd(node, at + 1);
		const box = range.getClientRects().item(0);
		if (box !== null && shows(box)) return box;
	}
	return null;
}

/**
 * Whether an element goes with the text around it: not one that stays in sight as the rest scrolls
 * by, as a code block's heading does, or stands over it.
 */
function flows(element: Element): boolean {
	const { position } = getComputedStyle(element);
	return position !== 'sticky' && position !== 'absolute' && position !== 'fixed';
}

/** Whether an element's lines are its own text, as a paragraph's are beside the words it marks. */
function holdsLines(element: Element): boolean {
	// Code keeps its text whether or not it is highlighted, which changes the elements inside it.
	if (element.localName === 'pre') return true;
	for (const child of element.childNodes) {
		if (child instanceof Text && child.data.trim() !== '') return true;
	}
	return false;
}

/**
 * The index of the first of the children in the flow whose box ends below `edge`, a client Y
 * coordinate; -1 for none. The children of a flow go down in order, so it halves them, taking one
 * out of the flow or that shows nothing, as a hidden one, as the next one in the flow that shows.
 */
function firstBelow(children: HTMLCollection, edge: number): number {
	const next = (index: number): number => {
		for (let at = index; at < children.length; at += 1) {
			const child = children.item(at);
			if (child !== null && shows(child.getBoundingClientRect()) && flows(child)) return at;
		}
		return children.length;
	};
	let low = 0;
	let high = children.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		const box = children.item(next(middle))?.getBoundingClientRect();
		if (box !== undefined && box.bottom > edge) high = middle;
		else low = middle + 1;
	}
	const found = next(low);
	return found < children.length ? found : -1;
}

/** The box of a text node's last line; null where it shows nothing. */
function lastBox(range: Range, node: Text): DOMRect | null {
	range.selectNodeContents(node);
	const boxes = range.getClientRects();
	return boxes.item(boxes.length - 1);
}

/**
 * The index of the first of an element's text nodes whose last line ends below `edge`; the count of
 * `nodes` for none. Its text goes down in order, so it halves the nodes, taking one that shows
 * nothing as the next one that shows does; a long block of code, a node each word, costs no more.
 */
function firstTextBelow(range: Range, nodes: readonly Text[], edge: number): number {
	const below = (index: number): boolean => {
		const end = Math.min(nodes.length, index + NEAR);
		for (let at = index; at < end; at += 1) {
			const node = nodes[at];
			const box = node === undefined ? null : lastBox(range, node);
			if (box !== null && shows(box)) return box.bottom > edge;
		}
		return false;
	};
	let low = 0;
	let high = nodes.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		if (below(middle)) high = middle;
		else low = middle + 1;
	}
	return low;
}

/** The first character of `node` whose line ends below `edge`, of one whose last line does. */
function firstCharacterBelow(range: Range, node: Text, edge: number): number {
	let low = 0;
	let high = node.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		const box = characterBox(range, node, middle);
		if (box !== null && box.bottom > edge) high = middle;
		else low = middle + 1;
	}
	return Math.min(low, node.length - 1);
}

/**
 * The first line of a drawn row whose bottom is below `edge`, a client Y coordinate: the line the
 * edge cuts, or the first after it. Null where none is.
 */
export function lineAcross(row: HTMLElement, edge: number): FoundRowLine | null {
	const rowTop = row.getBoundingClientRect().top;
	const path: number[] = [];
	let element: Element = row;
	while (!holdsLines(element)) {
		const index = firstBelow(element.children, edge);
		const child = element.children.item(index);
		if (child === null) break;
		path.push(index);
		element = child;
		const top = child.getBoundingClientRect().top;
		// What starts below the edge starts the line.
		if (top >= edge) {
			return { line: { path, text: null, top: top - rowTop }, start: { node: child, offset: 0 } };
		}
	}
	const range = row.ownerDocument.createRange();
	const nodes: Text[] = [];
	const walker = row.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
		if (node instanceof Text) nodes.push(node);
	}
	const first = firstTextBelow(range, nodes, edge);
	let before = 0;
	for (const node of nodes.slice(0, first)) before += node.length;
	for (const node of nodes.slice(first)) {
		const last = lastBox(range, node);
		const offset =
			last === null || last.bottom <= edge ? -1 : firstCharacterBelow(range, node, edge);
		const box = offset < 0 ? null : characterBox(range, node, offset);
		if (box !== null) {
			return {
				line: { path, text: before + offset, top: box.top - rowTop },
				start: { node, offset },
			};
		}
		before += node.length;
	}
	// An element with no text below the edge, as an image, stands for its line by its top.
	const box = element.getBoundingClientRect();
	if (element === row || !shows(box) || box.bottom <= edge) return null;
	return { line: { path, text: null, top: box.top - rowTop }, start: { node: element, offset: 0 } };
}

/** Where a line starts in the row as drawn now, found by its path; null where none is there. */
export function lineStart(row: HTMLElement, line: RowLine): RowLineStart | null {
	let element: Element = row;
	for (const index of line.path) {
		const child = element.children.item(index);
		if (child === null) return null;
		element = child;
	}
	if (line.text === null) return { node: element, offset: 0 };
	const walker = row.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	let before = 0;
	for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
		if (!(node instanceof Text)) continue;
		if (line.text < before + node.length) return { node, offset: line.text - before };
		before += node.length;
	}
	return null;
}

/**
 * How far below the row's top the line that starts at `start` is now, in CSS pixels; null where the
 * row no longer holds it or it shows nothing.
 */
export function startTop(row: HTMLElement, start: RowLineStart): number | null {
	const { node, offset } = start;
	if (node === row || !row.contains(node)) return null;
	let box: DOMRect | null = null;
	if (node instanceof Text) {
		if (offset < node.length) box = characterBox(row.ownerDocument.createRange(), node, offset);
	} else if (node instanceof Element) {
		box = node.getBoundingClientRect();
	}
	if (box === null || !shows(box)) return null;
	return box.top - row.getBoundingClientRect().top;
}
