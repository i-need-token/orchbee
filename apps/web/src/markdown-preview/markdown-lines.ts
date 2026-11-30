/** An element of a preview, and the line of the source it starts at. */
export interface MarkdownLineElement {
	readonly element: HTMLElement;
	/** The last line of the code block the element is; null for any other element. */
	readonly endLine: number | null;
	/** From 0; the preview itself, before every line, has -1. */
	readonly line: number;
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

/** The elements of a preview that show a line of its source, in the order they stand. */
export function markdownLineElements(content: HTMLElement): readonly MarkdownLineElement[] {
	const elements: MarkdownLineElement[] = [{ element: content, endLine: null, line: -1 }];
	for (const element of content.querySelectorAll<HTMLElement>(LINE_SELECTOR)) {
		const line = lineNumber(element.dataset['line']);
		if (line === null) continue;
		const endLine = lineNumber(element.dataset['endLine']);
		// A list starts where its first item does, which places a line better, and code that only its
		// indentation makes a block does not say where it ends.
		if (['ol', 'ul'].includes(element.localName)) continue;
		if (element.localName === 'pre' && endLine === null) continue;
		elements.push({ element, endLine: endLine !== null && endLine > line ? endLine : null, line });
	}
	return elements;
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

function placeOfLine(elements: readonly MarkdownLineElement[], line: number): LinePlace | null {
	const whole = Math.floor(line);
	let previous: MarkdownLineElement | undefined = elements[0];
	if (previous === undefined) return null;
	for (const element of elements) {
		if (element.line === whole) return { next: null, previous: element };
		if (element.line > whole) return { next: element, previous };
		previous = element;
	}
	return { next: null, previous };
}

/**
 * How far `scroller` scrolls to show a line of the source at its top, as VS Code's preview finds it:
 * the element the line starts, a part of the way through a code block that holds it, or a part of the
 * way between the two elements around it.
 */
export function scrollTopOfLine(
	elements: readonly MarkdownLineElement[],
	scroller: HTMLElement,
	line: number,
): number {
	if (line <= 0) return 0;
	const place = placeOfLine(elements, line);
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

/** The shown elements around the viewport's line `position`. */
function placeAt(elements: readonly MarkdownLineElement[], position: number): LinePlace | null {
	const shown = elements.filter(isShown);
	let before = -1;
	let at = shown.length - 1;
	while (before + 1 < at) {
		const middle = Math.floor((before + at) / 2);
		const element = shown[middle];
		if (element === undefined) return null;
		const { height, top } = extentOf(element);
		if (top + height >= position) at = middle;
		else before = middle;
	}
	const element = shown[at];
	if (element === undefined) return null;
	const { height, top } = extentOf(element);
	const previous = shown[before];
	if (previous !== undefined && top > position) return { next: element, previous };
	if (at > 1 && top + height > position) return { next: shown[at + 1] ?? null, previous: element };
	return { next: null, previous: element };
}

/**
 * The line of the source at the viewport's line `position`, and how far past its start that is, as
 * VS Code's preview finds it: the other way around from `scrollTopOfLine`.
 */
export function lineAt(elements: readonly MarkdownLineElement[], position: number): number {
	const place = placeAt(elements, position);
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
