/** An element of a preview, and the line of the source it starts at. */
interface MarkdownLineElement {
	readonly element: HTMLElement;
	/** The last line of the code block the element is; null for any other element. */
	readonly endLine: number | null;
	/** From 0; the preview itself, before every line, has -1. */
	readonly line: number;
}

/**
 * The elements of a preview that may show a line of its source, in the order they stand: the preview
 * itself, and each element that names a line. Each is read as it is first asked for, which leaves a
 * long document's elements to the few that finding a place asks for.
 */
export interface MarkdownLines {
	/** The element at an index as one that shows a line; null where it shows none. */
	readonly at: (index: number) => MarkdownLineElement | null;
	readonly length: number;
}

interface Extent {
	readonly height: number;
	readonly top: number;
}

/** A place between two elements, or within the first where the other is null. */
interface LinePlace {
	readonly next: MarkdownLineElement | null;
	readonly previous: MarkdownLineElement;
}

const LINE_SELECTOR = '[data-line]';

function lineNumber(value: string | undefined): number | null {
	return value !== undefined && /^\d+$/u.test(value) ? Number(value) : null;
}

function lineElementOf(element: HTMLElement): MarkdownLineElement | null {
	const line = lineNumber(element.dataset['line']);
	if (line === null) return null;
	const endLine = lineNumber(element.dataset['endLine']);
	// A list starts where its first item does, which places a line better, and code that only its
	// indentation makes a block does not say where it ends.
	if (element.localName === 'ol' || element.localName === 'ul') return null;
	if (element.localName === 'pre' && endLine === null) return null;
	return { element, endLine: endLine !== null && endLine > line ? endLine : null, line };
}

/** The elements of a preview that may show a line of its source. */
export function markdownLines(content: HTMLElement): MarkdownLines {
	const named = content.querySelectorAll<HTMLElement>(LINE_SELECTOR);
	const read = new Map<number, MarkdownLineElement | null>([
		[0, { element: content, endLine: null, line: -1 }],
	]);
	const at = (index: number): MarkdownLineElement | null => {
		let entry = read.get(index);
		if (entry === undefined) {
			const element = named[index - 1];
			entry = element === undefined ? null : lineElementOf(element);
			read.set(index, entry);
		}
		return entry;
	};
	return { at, length: named.length + 1 };
}

type LineTest = (element: MarkdownLineElement) => boolean;

/** The first index from `index` on, before `end`, of an element that passes `holds`; else `end`. */
function firstFrom(lines: MarkdownLines, index: number, end: number, holds: LineTest): number {
	for (let at = index; at < end; at += 1) {
		const element = lines.at(at);
		if (element !== null && holds(element)) return at;
	}
	return end;
}

/** The last index before `index` of an element that passes `holds`; -1 for none. */
function lastBefore(lines: MarkdownLines, index: number, holds: LineTest): number {
	for (let at = index - 1; at >= 0; at -= 1) {
		const element = lines.at(at);
		if (element !== null && holds(element)) return at;
	}
	return -1;
}

/**
 * The index of the first element that passes `holds` and has `reached`, of the elements that pass
 * `holds`, which have not reached it up to one and have from there on; `lines.length` for none.
 */
function firstReached(lines: MarkdownLines, holds: LineTest, reached: LineTest): number {
	let low = 0;
	// Each element from `high` on that passes `holds` has reached it.
	let high = lines.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		const at = firstFrom(lines, middle, high, holds);
		const element = lines.at(at);
		if (at >= high || element === null || reached(element)) high = middle;
		else low = at + 1;
	}
	return firstFrom(lines, low, lines.length, holds);
}

function isLine(): boolean {
	return true;
}

/** How many of the viewport's pixels show one of the scroller's, which an owner may scale. */
export function shownScale(scroller: HTMLElement): number {
	const { height } = scroller.getBoundingClientRect();
	return height > 0 ? height / scroller.offsetHeight : 1;
}

/** How far `value` is along `whole`, which has no parts when it is empty. */
function part(value: number, whole: number): number {
	return whole > 0 ? value / whole : 0;
}

function isShown({ element }: MarkdownLineElement): boolean {
	if (element.closest('details:not([open]) > :not(summary)') !== null) return false;
	const { height, width } = element.getBoundingClientRect();
	return height > 0 && width > 0 && getComputedStyle(element).visibility !== 'hidden';
}

/** Where the element shows, in the viewport: one that holds other lines reaches to the first. */
function extentOf({ element, endLine }: MarkdownLineElement): Extent {
	const { height, top } = element.getBoundingClientRect();
	const inner = endLine === null ? element.querySelector(LINE_SELECTOR) : null;
	if (inner === null) return { height, top };
	return { height: Math.max(1, inner.getBoundingClientRect().top - top), top };
}

/** Where a code block's code shows, inside its padding. */
function codeExtent(element: HTMLElement): Extent {
	const { height, top } = element.getBoundingClientRect();
	const style = getComputedStyle(element);
	const above = Number.parseFloat(style.paddingTop) || 0;
	const below = Number.parseFloat(style.paddingBottom) || 0;
	return { height: height - above - below, top: top + above };
}

/** The elements around a line, which stand in the order of their lines. */
function placeOfLine(lines: MarkdownLines, line: number): LinePlace | null {
	const whole = Math.floor(line);
	const at = firstReached(lines, isLine, (element) => element.line >= whole);
	const next = lines.at(at);
	if (next !== null && next.line === whole) return { next: null, previous: next };
	const previous = lines.at(lastBefore(lines, at, isLine));
	return previous === null ? null : { next, previous };
}

/**
 * How far `scroller` scrolls to show a line of the source at its top, as VS Code's preview finds it:
 * the element the line starts, a part of the way through a code block that holds it, or a part of the
 * way between the two elements around it.
 */
export function scrollTopOfLine(lines: MarkdownLines, scroller: HTMLElement, line: number): number {
	if (line <= 0) return 0;
	const place = placeOfLine(lines, line);
	if (place === null) return 0;
	const { next, previous } = place;
	const { height, top } = extentOf(previous);
	const between = (from: number): number => {
		if (next === null) return top + height;
		const nextTop = next.element.getBoundingClientRect().top;
		return top + height + part(line - from, next.line - from) * (nextTop - top - height);
	};
	let shown: number;
	if (previous.endLine === null) {
		shown = next === null ? top + height * (line - Math.floor(line)) : between(previous.line);
	} else if (line < previous.endLine) {
		const code = codeExtent(previous.element);
		shown = code.top + code.height * part(line - previous.line, previous.endLine - previous.line);
	} else {
		shown = between(previous.endLine);
	}
	const below = shown - scroller.getBoundingClientRect().top;
	return Math.max(1, scroller.scrollTop + below / shownScale(scroller));
}

/**
 * The shown elements around the viewport's line `position`: the first that reaches to it, else the
 * last, and the one before it or after it, as VS Code's preview finds them.
 */
function placeAt(lines: MarkdownLines, position: number): LinePlace | null {
	const reaches = (element: MarkdownLineElement): boolean => {
		const { height, top } = extentOf(element);
		return top + height >= position;
	};
	let at = firstReached(lines, isShown, reaches);
	if (at === lines.length) at = lastBefore(lines, at, isShown);
	const element = lines.at(at);
	if (element === null) return null;
	const { height, top } = extentOf(element);
	const before = lastBefore(lines, at, isShown);
	const previous = lines.at(before);
	if (previous !== null && top > position) return { next: element, previous };
	// Where two shown elements come before it.
	if (before > 0 && lastBefore(lines, before, isShown) >= 0 && top + height > position) {
		return { next: lines.at(firstFrom(lines, at + 1, lines.length, isShown)), previous: element };
	}
	return { next: null, previous: element };
}

/**
 * The line of the source at the viewport's line `position`, and how far past its start that is, as
 * VS Code's preview finds it: the other way around from `scrollTopOfLine`.
 */
export function lineAt(lines: MarkdownLines, position: number): number {
	const place = placeAt(lines, position);
	if (place === null || place.previous.line < 0) return 0;
	const { next, previous } = place;
	const { height, top } = extentOf(previous);
	if (previous.endLine !== null) {
		const code = codeExtent(previous.element);
		const past = position - code.top;
		if (past >= 0 && past <= code.height) {
			return previous.line + part(past, code.height) * (previous.endLine - previous.line);
		}
		if (next !== null && past > code.height) {
			const gap = extentOf(next).top - code.top - code.height;
			return previous.endLine + part(past - code.height, gap) * (next.line - previous.endLine);
		}
	}
	const past = position - top;
	if (next === null) return previous.line + part(past, height);
	return previous.line + part(past, extentOf(next).top - top) * (next.line - previous.line);
}
