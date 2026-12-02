import {
	findInMarkdown,
	readFindText,
	type MarkdownFindMatch,
	type MarkdownFindText,
} from './markdown-find';
import { shownScale } from './markdown-lines';
import { openMarkdownSections } from './openMarkdownSections';

/** What the preview's styles paint: every match, and over it the one the person is at. */
const MATCHES_HIGHLIGHT = 'markdown-find-matches';
const ACTIVE_HIGHLIGHT = 'markdown-find-active';
/** How many matches show at most, as many as VS Code's editor shows of one text. */
const MAXIMUM_SHOWN_MATCHES = 19_999;
/** How long a document may change on before its matches are found again. */
const CHANGE_MILLISECONDS = 100;

/** The highlights of one find; null where the browser paints none. */
type FindHighlights = { readonly active: Highlight; readonly matches: Highlight } | null;

function createHighlights(): FindHighlights {
	if (!('highlights' in CSS)) return null;
	const active = new Highlight();
	active.priority = 1;
	const matches = new Highlight();
	CSS.highlights.set(ACTIVE_HIGHLIGHT, active);
	CSS.highlights.set(MATCHES_HIGHLIGHT, matches);
	return { active, matches };
}

/** Takes the highlights off the page, unless a later find's took their place. */
function removeHighlights(highlights: FindHighlights): void {
	if (highlights === null) return;
	const named = [
		[ACTIVE_HIGHLIGHT, highlights.active],
		[MATCHES_HIGHLIGHT, highlights.matches],
	] as const;
	for (const [name, highlight] of named) {
		if (CSS.highlights.get(name) === highlight) CSS.highlights.delete(name);
	}
}

function rangeOf(match: MarkdownFindMatch): Range {
	const range = new Range();
	range.setStart(match.startContainer, match.startOffset);
	range.setEnd(match.endContainer, match.endOffset);
	return range;
}

function pointAt(node: Node, offset: number): Range {
	const point = new Range();
	point.setStart(node, offset);
	return point;
}

/** How far a view scrolls to show a stretch: to its middle, or by the part that does not show. */
function scrollBy(start: number, end: number, viewStart: number, viewEnd: number): number {
	if (end <= viewStart || start >= viewEnd) return (start + end - viewStart - viewEnd) / 2;
	if (start < viewStart) return start - viewStart;
	return Math.max(0, end - viewEnd);
}

/** Scrolls a view that holds more than it shows to a range in it. */
function scrollTo(view: HTMLElement, range: Range): void {
	if (view.scrollHeight <= view.clientHeight && view.scrollWidth <= view.clientWidth) return;
	const { left, top } = view.getBoundingClientRect();
	const target = range.getBoundingClientRect();
	const scale = shownScale(view);
	// Without its scrollbars, which the match would show under.
	const bottom = top + view.clientHeight * scale;
	const right = left + view.clientWidth * scale;
	view.scrollTop += scrollBy(target.top, target.bottom, top, bottom) / scale;
	view.scrollLeft += scrollBy(target.left, target.right, left, right) / scale;
}

/**
 * Finds text in one preview as Chromium's find in page does, which VS Code's preview uses and which
 * would find in the whole page here: on from where the person is and around the document's ends,
 * through collapsed sections, which open to show a match. It changes nothing in the document: its
 * matches are highlights, which it finds again as the document renders anew. While only part of the
 * document shows, finding waits for the rest.
 */
export class MarkdownFinder {
	/** The index of the match the person is at; null for none. */
	#active: number | null = null;
	readonly #changes: MutationObserver;
	/** Whether all of the document shows. */
	#complete: boolean;
	readonly #content: HTMLElement;
	readonly #highlights = createHighlights();
	#matches: readonly MarkdownFindMatch[] = [];
	readonly #onFound: (found: boolean) => void;
	/** What the person asked for while only part of the document showed, in order. */
	#pending: (() => void)[] = [];
	#query = '';
	readonly #scroller: HTMLElement;
	/** What the person selected in the preview since the last find, which the next one goes on from. */
	#selected: Range | null = null;
	/** Whether the document changed while only part of it showed. */
	#stale = false;
	/** The document's text as find compares it, until the document changes. */
	#text: MarkdownFindText | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;

	/**
	 * `complete` tells whether all of the document shows, and `onFound` is told whether a find has
	 * matches, each time that is found out.
	 */
	constructor(
		content: HTMLElement,
		scroller: HTMLElement,
		complete: boolean,
		onFound: (found: boolean) => void,
	) {
		this.#complete = complete;
		this.#content = content;
		this.#onFound = onFound;
		this.#scroller = scroller;
		this.#noteSelection();
		content.ownerDocument.addEventListener('selectionchange', this.#noteSelection);
		this.#changes = new MutationObserver(() => {
			this.#text = null;
			if (this.#complete) this.#timer ??= setTimeout(() => this.#findAgain(), CHANGE_MILLISECONDS);
			else this.#stale = true;
		});
		this.#changes.observe(content, { characterData: true, childList: true, subtree: true });
	}

	/** Tells whether all of the document shows, which what the person asked for meanwhile waits for. */
	setComplete(complete: boolean): void {
		this.#complete = complete;
		if (!complete) return;
		this.#settle();
		const pending = this.#pending;
		this.#pending = [];
		for (const action of pending) action();
	}

	/** Finds a text as the person types it, which the match they are at may go on to match. */
	start(query: string): void {
		if (!this.#complete) {
			this.#pending.push(() => this.start(query));
			return;
		}
		const selected = this.#takeSelected();
		this.#settle();
		const active = this.#activeMatch();
		const from = selected ?? (active === undefined ? null : rangeOf(active));
		this.#find(query);
		if (from === null) {
			this.#goTo(0);
			return;
		}
		const index = this.#countStartingBefore(from.startContainer, from.startOffset);
		const match = this.#matches[index];
		// The same range again is where the person is already.
		const same =
			match !== undefined &&
			match.startContainer === from.startContainer &&
			match.startOffset === from.startOffset &&
			match.endContainer === from.endContainer &&
			match.endOffset === from.endOffset;
		this.#goTo(same ? index + 1 : index);
	}

	/** Goes to the next match of a text, or the one before; a text it did not find yet starts. */
	step(query: string, direction: 'next' | 'previous'): void {
		if (!this.#complete) {
			this.#pending.push(() => this.step(query, direction));
			return;
		}
		if (query !== this.#query) {
			this.start(query);
			return;
		}
		const selected = this.#takeSelected();
		this.#settle();
		if (selected !== null) {
			this.#goTo(
				direction === 'next'
					? this.#countStartingBefore(selected.endContainer, selected.endOffset)
					: this.#countEndingBefore(selected.startContainer, selected.startOffset) - 1,
			);
		} else if (direction === 'next') {
			this.#goTo((this.#active ?? -1) + 1);
		} else {
			this.#goTo((this.#active ?? 0) - 1);
		}
	}

	/** Forgets the text, with its matches. */
	stop(): void {
		this.#pending = [];
		this.#find('');
		this.#goTo(0);
	}

	/** Selects the match the person is at, or without one what they had selected in the preview. */
	select(): void {
		this.#settle();
		const match = this.#activeMatch();
		const range = match === undefined ? this.#selected : rangeOf(match);
		if (range === null) return;
		const selection = this.#content.ownerDocument.getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
	}

	dispose(): void {
		clearTimeout(this.#timer);
		this.#changes.disconnect();
		this.#content.ownerDocument.removeEventListener('selectionchange', this.#noteSelection);
		removeHighlights(this.#highlights);
	}

	readonly #noteSelection = (): void => {
		const selection = this.#content.ownerDocument.getSelection();
		if (selection === null || selection.rangeCount === 0) return;
		const range = selection.getRangeAt(0);
		// The find box takes the page's one selection, and the preview's is still where the person is.
		if (this.#content.contains(range.commonAncestorContainer)) this.#selected = range.cloneRange();
	};

	#takeSelected(): Range | null {
		const selected = this.#selected;
		this.#selected = null;
		return selected;
	}

	#activeMatch(): MarkdownFindMatch | undefined {
		return this.#active === null ? undefined : this.#matches[this.#active];
	}

	/** Finds the matches again in a document that changed since. */
	#settle(): void {
		const changed = this.#stale || this.#timer !== undefined;
		if (changed || this.#changes.takeRecords().length > 0) this.#findAgain();
	}

	#findAgain(): void {
		clearTimeout(this.#timer);
		this.#timer = undefined;
		this.#changes.takeRecords();
		this.#stale = false;
		this.#text = null;
		if (this.#query === '') return;
		const at = this.#activeMatch()?.position;
		this.#find(this.#query);
		if (at === undefined) return;
		const index = this.#matches.findIndex((match) => match.position >= at);
		this.#active = this.#matches.length === 0 ? null : Math.max(0, index);
		this.#paintActive();
	}

	#find(query: string): void {
		this.#query = query;
		this.#matches = query === '' ? [] : findInMarkdown(this.#readText(), query);
		this.#active = null;
		if (this.#highlights !== null) {
			const { matches } = this.#highlights;
			matches.clear();
			for (const match of this.#matches.slice(0, MAXIMUM_SHOWN_MATCHES)) {
				matches.add(new StaticRange(match));
			}
		}
		this.#onFound(this.#matches.length > 0);
	}

	#readText(): MarkdownFindText {
		this.#text ??= readFindText(this.#content);
		return this.#text;
	}

	/** Goes to the match at an index, which goes on around the first and the last. */
	#goTo(index: number): void {
		const count = this.#matches.length;
		this.#active = count === 0 ? null : (index + count) % count;
		this.#paintActive();
		const match = this.#activeMatch();
		let view = match?.startContainer.parentElement ?? null;
		if (match === undefined || view === null) return;
		openMarkdownSections(view);
		const range = rangeOf(match);
		while (view !== null) {
			scrollTo(view, range);
			if (view === this.#scroller) return;
			view = view.parentElement;
		}
	}

	#paintActive(): void {
		if (this.#highlights === null) return;
		const { active } = this.#highlights;
		const match = this.#activeMatch();
		active.clear();
		if (match !== undefined) active.add(new StaticRange(match));
	}

	#countStartingBefore(node: Node, offset: number): number {
		const point = pointAt(node, offset);
		return this.#countWhile((match) => {
			return point.comparePoint(match.startContainer, match.startOffset) < 0;
		});
	}

	#countEndingBefore(node: Node, offset: number): number {
		const point = pointAt(node, offset);
		return this.#countWhile((match) => {
			return point.comparePoint(match.endContainer, match.endOffset) <= 0;
		});
	}

	/** How many matches at the start are such that `holds`, which no match after another one is. */
	#countWhile(holds: (match: MarkdownFindMatch) => boolean): number {
		let low = 0;
		let high = this.#matches.length;
		while (low < high) {
			const middle = Math.floor((low + high) / 2);
			const match = this.#matches[middle];
			if (match !== undefined && holds(match)) low = middle + 1;
			else high = middle;
		}
		return low;
	}
}
