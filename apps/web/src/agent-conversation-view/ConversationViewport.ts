import { HeightIndex } from '../list-scrolling';
import type { ConversationRow } from '../agent-conversation-policy';
import { estimatedRowHeight } from './estimatedRowHeight';
import {
	lineAcross,
	lineStart,
	startTop,
	type FoundRowLine,
	type RowLine,
	type RowLineStart,
} from './row-lines';
import { entryAt } from './row-scopes';

/** The rows a view draws, one after another from where the first of them starts. */
export interface ConversationRowsView {
	/** The first drawn row's index among all the rows. */
	readonly first: number;
	readonly rows: readonly ConversationRow[];
	/** Where the first drawn row starts, in CSS pixels below the first row's top. */
	readonly offset: number;
	/** How tall all the rows are together, drawn or not. */
	readonly height: number;
	/** The opened fold line whose process fills the top of the list, which stays in sight above it. */
	readonly sticky: ConversationRow | null;
	/** Whether the list keeps to its end as it grows, which a person ends by scrolling away from it. */
	readonly followsEnd: boolean;
	/** Whether rows go on above the list's top edge, out of sight. */
	readonly moreAbove: boolean;
	/** Whether rows go on below the list's bottom edge, out of sight. */
	readonly moreBelow: boolean;
}

/** A row that keeps its place in sight while rows before it turn out to be of another height. */
interface Anchor {
	readonly key: string;
	/** How far its top is below the list's top edge; negative where it starts above it. */
	readonly offset: number;
	/**
	 * Where the list's top edge cuts the row, its line there, which keeps its place as the row wraps
	 * anew at another width or what comes before the line in the row changes height; null where the
	 * row keeps its place as a whole.
	 */
	readonly line: RowLine | null;
}

/** Where a list shows: at its end as it grows, or at a row placed below its top edge. */
export type ConversationListPlace =
	| { readonly kind: 'end' }
	| ({
			/** The entry of the conversation the row is of, or the last one before it; null for none. */
			readonly entry: string | null;
			readonly kind: 'row';
	  } & Anchor);

const END: ConversationListPlace = { kind: 'end' };

/** Where a row someone jumps to shows, below the top edge, clear of a fold line stuck there. */
const REVEAL_OFFSET = 48;
/** Half a pixel of leeway, as fractional layout puts an edge a little past where it shows. */
const LEEWAY = 0.5;
/** How near the end a person can scroll and still have the list keep to the end as it grows. */
const END_LEEWAY = 4;
/** How many times one settling measures and scrolls before it leaves the rest to the next draw. */
const PASSES = 6;
/** How much of a screen of rows not drawn yet a jump draws a frame, as a share of the screen. */
const JUMP_SHARE = 1 / 3;

const EMPTY_VIEW: ConversationRowsView = {
	first: 0,
	followsEnd: true,
	height: 0,
	moreAbove: false,
	moreBelow: false,
	offset: 0,
	rows: [],
	sticky: null,
};

function sameView(one: ConversationRowsView, other: ConversationRowsView): boolean {
	return (
		one.first === other.first &&
		one.height === other.height &&
		one.offset === other.offset &&
		one.sticky === other.sticky &&
		one.followsEnd === other.followsEnd &&
		one.moreAbove === other.moreAbove &&
		one.moreBelow === other.moreBelow &&
		one.rows.length === other.rows.length &&
		one.rows.every((row, index) => row === other.rows[index])
	);
}

/**
 * The window a conversation view shows onto its rows, which draws only those in sight and a screen
 * either side of them. Rows differ in height and change it as they open, fold or finish loading, so a
 * row's height is what it measured once drawn and an estimate from its text until then; the scrollbar
 * stands for all of them. Measuring never moves what shows: the row at the top keeps its place, or
 * the row a person just opened or folded keeps its, and the list starts at the end and keeps to it
 * until scrolled away. A pinned row keeps its place before all others for as long as it is pinned.
 *
 * Where most of what comes into sight was not drawn, as after a scroll far away or as a long process
 * opens, the list draws only what shows, then the screen below and the screen above a frame apart,
 * so that no frame lays out three screens of new rows at once. A jump, which also opens what holds
 * the row it goes to, draws less a frame: from that row and what shows above it, down and then up,
 * as far as a third of a screen of rows not drawn yet, until the screens about what shows are.
 *
 * What shows stays where it is until the person moves it, whatever else changes: where the top edge
 * cuts a row, the line there keeps its place as the row wraps anew at another width or grows above
 * that line, as when an image in it loads, and a list given a place, as by a view that takes over
 * from another, starts there, or at its end once all the rows are read without that place.
 *
 * Views read it through `subscribe` and `viewOf`, which returns the same object until what it
 * describes changes, give each drawn row `rowRef` and the row's key in `data-row-key`, and call
 * `settle` each time they have drawn it.
 */
export class ConversationViewport {
	readonly #listeners = new Set<() => void>();
	/** Measures a row again when its height changes after it was drawn, as when its content loads. */
	readonly #observer: ResizeObserver | null =
		typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.#resized()) : null;
	#list: HTMLElement | null = null;
	#rows: readonly ConversationRow[] = [];
	#indexes = new Map<string, number>();
	#heights = new HeightIndex();
	/** Heights measured at the current width, by what a row's height depends on. */
	readonly #measured = new Map<string, number>();
	/** Estimates at the current width, by row, which a row keeps while it comes out the same. */
	#estimates = new WeakMap<ConversationRow, number>();
	#width = 0;
	#height = 0;
	#top = 0;
	/** The room the list leaves before its first row. */
	#padding = 0;
	/** The room the list leaves after its last row. */
	#paddingEnd = 0;
	#atEnd = true;
	#anchor: Anchor | null = null;
	/** Where the anchor's line starts as drawn now, once found; null until then. */
	#start: RowLineStart | null = null;
	/**
	 * Whether the anchor is the place the list was given to start at, whose row may come only once
	 * the rest of the record is read.
	 */
	#given = false;
	/** The drawn rows, by key. */
	readonly #drawn = new Map<string, HTMLElement>();
	/** Where this viewport last scrolled the list, whose scroll event is not a person's. */
	#scrolledTo: number | null = null;
	#view = EMPTY_VIEW;
	#stale = true;
	/** Whether a draw that a resize asked for waits for the next frame. */
	#deferred = false;
	#frame: number | null = null;
	/** Whether the screen above and the screen below what shows are drawn. */
	#above = true;
	#below = true;
	/** The frame that draws the next screen beside what shows. */
	#widening: number | null = null;
	/** Whether a jump waits to be drawn, which it is once the row it goes to is among the rows. */
	#jumped = false;
	/**
	 * How far above and below the top of what shows a jump drew so far, in CSS pixels, while it
	 * still draws the rows about the row it went to. Kept as distances, it holds as rows about them
	 * change, as a group that folds once out of sight.
	 */
	#reach: { readonly up: number; readonly down: number } | null = null;
	/** Whether the next draw goes on with the rows about the row jumped to. */
	#reaching = false;
	/** How far the person scrolled the list, whichever the way. */
	#travelled = 0;
	/** The row that keeps its place whatever comes before or after it; null for none. */
	#pinned: string | null = null;
	/** How far the person had scrolled as the pinned row took the list off its end; null for not. */
	#pinnedOffEnd: number | null = null;
	/** Whether the last draw is measured and in place, with no other to come of it. */
	#settled = false;

	/** Shows the list at `place` from the start, or at its end where none is given. */
	constructor(place: ConversationListPlace | null = null) {
		if (place === null || place.kind === 'end') return;
		this.#atEnd = false;
		this.#anchor = { key: place.key, line: place.line, offset: place.offset };
		this.#given = true;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** What the list draws of these rows. */
	readonly viewOf = (rows: readonly ConversationRow[]): ConversationRowsView => {
		if (rows !== this.#rows) this.#take(rows);
		if (this.#stale) this.#draw();
		return this.#view;
	};

	/** Whether the list keeps to its end as rows come, which it does not while a row is pinned. */
	get followsEnd(): boolean {
		return this.#atEnd && this.#pinned === null;
	}

	/** The row that keeps its place until `unpin`, by its key; null for none. */
	get pinned(): string | null {
		return this.#pinned;
	}

	/** How far the person scrolled the list since it showed, whichever the way, in CSS pixels. */
	get travelled(): number {
		return this.#travelled;
	}

	/** How tall the part of the list in sight is, in CSS pixels. */
	get screen(): number {
		return this.#height;
	}

	/**
	 * Where the list shows now, down to the line at its top edge, which `restore` brings it back to
	 * and another list of the same rows starts at.
	 */
	place(): ConversationListPlace {
		if (this.#atEnd) return END;
		const anchor = this.#anchor;
		if (anchor !== null) {
			const entry = entryAt(this.#rows, this.#indexes.get(anchor.key) ?? -1);
			return { entry, kind: 'row', ...anchor };
		}
		const index = Math.max(0, this.#heights.indexAt(this.#top - this.#padding));
		const row = this.#rows[index];
		if (row === undefined) return END;
		const offset = this.#padding + this.#heights.positionOf(index) - this.#top;
		return { entry: entryAt(this.#rows, index), key: row.key, kind: 'row', line: null, offset };
	}

	/** Brings the list back to where it showed. */
	restore(place: ConversationListPlace): void {
		if (place.kind === 'end') this.followEnd();
		else this.reveal(place.key, place.offset, place.line);
	}

	/** The index of the row at the line where a row someone jumps to shows; -1 for none. */
	atRevealLine(): number {
		if (this.#heights.count === 0) return -1;
		const line = this.#clamp(this.#intended()) - this.#padding + REVEAL_OFFSET;
		return Math.min(this.#heights.indexAt(line), this.#rows.length - 1);
	}

	/** Whether where each row shows is known: not before a view has drawn what it starts at. */
	get settled(): boolean {
		return this.#settled;
	}

	/** Whether a row is in sight, half of it or half a screen of it, so that a jump to it goes nowhere. */
	shows(key: string): boolean {
		const index = this.#indexes.get(key);
		if (index === undefined) return false;
		const top = this.#padding + this.#heights.positionOf(index) - this.#top;
		const height = this.#heights.heightOf(index);
		const inSight = Math.min(top + height, this.#height) - Math.max(top, 0);
		return inSight * 2 >= Math.min(height, this.#height);
	}

	/** What a row is drawn in; null while it is not drawn. */
	elementOf(key: string): HTMLElement | null {
		return this.#drawn.get(key) ?? null;
	}

	/** The rows in sight, not those drawn beside them. */
	inSight(): readonly ConversationRow[] {
		const heights = this.#heights;
		if (heights.count === 0 || this.#height === 0) return [];
		const top = this.#top - this.#padding;
		const first = Math.max(0, heights.indexAt(top));
		const last = heights.indexAt(top + this.#height - LEEWAY);
		return this.#rows.slice(first, last + 1);
	}

	/** Follows a drawn row and its height until React lets go of the element. */
	readonly rowRef = (element: HTMLElement | null): (() => void) | undefined => {
		if (element === null) return undefined;
		const key = element.dataset['rowKey'];
		if (key !== undefined) this.#drawn.set(key, element);
		this.#observer?.observe(element);
		return () => {
			this.#observer?.unobserve(element);
			if (key !== undefined && this.#drawn.get(key) === element) this.#drawn.delete(key);
		};
	};

	/** Follows the list's scroll offset and size until the returned function is called. */
	attach(list: HTMLElement): () => void {
		this.#list = list;
		const style = getComputedStyle(list);
		this.#padding = Number.parseFloat(style.paddingBlockStart) || 0;
		this.#paddingEnd = Number.parseFloat(style.paddingBlockEnd) || 0;
		const onScroll = (): void => {
			// A list that is not laid out, as one hidden with its tab, has no offset to report: a
			// scroll event it gets then, such as one this viewport queued just before, is no one's.
			if (list.clientHeight === 0) return;
			const top = list.scrollTop;
			const scrolledTo = this.#scrolledTo;
			this.#scrolledTo = null;
			// What follows is the person's scrolling alone: not this viewport's own, not an event that
			// leaves the list where it was, and not the browser holding the list at the end of what it
			// lays out now while this viewport means to go past there, as rows measured anew at another
			// width are drawn at their new heights only a frame later.
			if (scrolledTo !== null && Math.abs(top - scrolledTo) < 1) return;
			if (Math.abs(top - this.#top) < LEEWAY) return;
			if (top >= list.scrollHeight - list.clientHeight - 1 && this.#intended() >= top) {
				this.#top = top;
				return;
			}
			this.#travelled += Math.abs(top - this.#top);
			this.#top = top;
			this.#atEnd = top >= this.#maxTop() - END_LEEWAY;
			this.#given = false;
			this.#endJump();
			this.#reanchor();
			this.#stale = true;
			this.#emit();
		};
		list.addEventListener('scroll', onScroll, { passive: true });
		this.#observer?.observe(list);
		return () => {
			list.removeEventListener('scroll', onScroll);
			this.#observer?.unobserve(list);
			if (this.#frame !== null) cancelAnimationFrame(this.#frame);
			this.#frame = null;
			if (this.#widening !== null) cancelAnimationFrame(this.#widening);
			this.#widening = null;
			this.#above = true;
			this.#below = true;
			this.#jumped = false;
			this.#reach = null;
			this.#reaching = false;
			if (this.#list === list) this.#list = null;
		};
	}

	/**
	 * Reads the room above the first row again, as the list makes some while find's box floats over
	 * it, keeping what shows where it is.
	 */
	repad(): void {
		const list = this.#list;
		if (list === null) return;
		const padding = Number.parseFloat(getComputedStyle(list).paddingBlockStart) || 0;
		if (padding === this.#padding) return;
		this.#padding = padding;
		this.#stale = true;
		this.#emit();
	}

	/** Keeps a row where it shows through the change that follows, as one a person opens or folds. */
	hold(key: string): void {
		const index = this.#indexes.get(key);
		if (index === undefined) return;
		const top = this.#list?.scrollTop ?? this.#top;
		this.#atEnd = false;
		this.#given = false;
		this.#setAnchor({
			key,
			line: null,
			offset: this.#padding + this.#heights.positionOf(index) - top,
		});
	}

	/**
	 * Has a row keep its place until `unpin`, as the one a card about it stands at: rows that come or
	 * change above it no longer move it, nor does a list that was at its end go on to the new end.
	 */
	pin(key: string): void {
		if (this.#pinned === key) return;
		this.#pinned = key;
		if (!this.#atEnd && this.#settled) this.#reanchor();
		this.#emit();
	}

	/**
	 * Lets go of the pinned row. A list that it took off its end goes there again where it `follows`,
	 * unless the person scrolled since.
	 */
	unpin(follows: boolean): void {
		if (this.#pinned === null) return;
		const returns = follows && this.#pinnedOffEnd === this.#travelled;
		this.#pinned = null;
		this.#pinnedOffEnd = null;
		if (returns) this.followEnd();
		else this.#emit();
	}

	/**
	 * Scrolls a row into sight once it is among the rows: near the top, as a link to it asks, or at
	 * `offset` below the top edge, as a fold line folded from the top keeps where it showed, with
	 * `line` of it there where one is given.
	 */
	reveal(key: string, offset = REVEAL_OFFSET, line: RowLine | null = null): void {
		this.#atEnd = false;
		this.#given = false;
		this.#setAnchor({ key, line, offset });
		this.#jumped = true;
		this.#stale = true;
		this.#emit();
	}

	/** Scrolls to the end and keeps to it as the list grows. */
	followEnd(): void {
		this.#endJump();
		this.#atEnd = true;
		this.#given = false;
		this.#setAnchor(null);
		this.#stale = true;
		this.#emit();
	}

	/**
	 * Takes in what was drawn: measures the drawn rows, and scrolls to keep what shows in its place.
	 * Rows still to draw for that change the view, whose next drawing settles the rest.
	 */
	settle(): void {
		const list = this.#list;
		if (list === null) return;
		this.#settled = false;
		for (let pass = 0; pass < PASSES; pass += 1) {
			const height = list.clientHeight;
			// Nothing is laid out yet.
			if (height === 0) return;
			this.#height = height;
			if (list.clientWidth !== this.#width) {
				this.#width = list.clientWidth;
				this.#estimateAgain();
			}
			const changed = this.#measure(list);
			this.#keepLine();
			const target = this.#clamp(this.#intended());
			if (Math.abs(list.scrollTop - target) >= LEEWAY) {
				list.scrollTop = target;
				this.#scrolledTo = list.scrollTop;
			}
			this.#top = list.scrollTop;
			const view = this.#view;
			this.#draw();
			if (view !== this.#view) {
				this.#emit();
				return;
			}
			if (!changed) {
				// A row asked for that is not among the rows yet, as one the thinking just turned on
				// adds, stays asked for until it is.
				const waiting = this.#anchor !== null && !this.#indexes.has(this.#anchor.key);
				if (Math.abs(this.#top - target) < 1 && !waiting) this.#reanchor();
				break;
			}
		}
		this.#settled = true;
	}

	#emit(): void {
		if (!this.#deferred) {
			for (const listener of this.#listeners) listener();
			return;
		}
		// Rows drawn while the browser reports sizes would be reported only a frame later, as a loop.
		if (this.#frame !== null) return;
		this.#frame = requestAnimationFrame(() => {
			this.#frame = null;
			for (const listener of this.#listeners) listener();
		});
	}

	#resized(): void {
		// A list laid out for the first time, as one put up while hidden comes into sight, draws what
		// shows before the browser paints it; later sizes draw on the next frame.
		this.#deferred = this.#height !== 0;
		try {
			this.settle();
		} finally {
			this.#deferred = false;
		}
	}

	/**
	 * Takes new rows. Rows that changed only after a point, as a conversation under way changes at
	 * its end, are taken from that point on, so a long conversation costs no more each time it grows.
	 */
	#take(rows: readonly ConversationRow[]): void {
		const previous = this.#rows;
		if (this.#pinned !== null && this.#atEnd) {
			this.hold(this.#pinned);
			if (!this.#atEnd) this.#pinnedOffEnd = this.#travelled;
		}
		let same = 0;
		const shorter = Math.min(previous.length, rows.length);
		while (same < shorter && previous[same] === rows[same]) same += 1;
		const survivor = this.#survivor(previous, rows, same);
		if (same * 2 < previous.length) {
			this.#indexes = new Map(rows.map((row, index) => [row.key, index]));
			this.#heights = new HeightIndex(rows.map((row) => this.#heightOf(row)));
		} else {
			for (let index = same; index < previous.length; index += 1) {
				const key = previous[index]?.key;
				if (key !== undefined) this.#indexes.delete(key);
			}
			const heights: number[] = [];
			for (let index = same; index < rows.length; index += 1) {
				const row = rows[index];
				if (row === undefined) continue;
				this.#indexes.set(row.key, index);
				heights.push(this.#heightOf(row));
			}
			this.#heights.splice(same, previous.length - same, heights);
		}
		this.#rows = rows;
		if (survivor !== undefined) this.#setAnchor(survivor);
		const given = this.#anchor;
		if (this.#given && given !== null && this.#indexes.has(given.key)) this.#given = false;
		else if (this.#given && rows[0]?.kind !== 'placeholder') {
			// A given place shows once its row comes; rows read whole without it leave the list at
			// its end.
			this.#given = false;
			this.#atEnd = true;
			this.#setAnchor(null);
		}
		this.#stale = true;
	}

	/**
	 * Where the anchor's row leaves with the rows after `same`, the nearest row before it that stays,
	 * placed where it showed, to keep in its stead; undefined where the anchor stays.
	 */
	#survivor(
		previous: readonly ConversationRow[],
		rows: readonly ConversationRow[],
		same: number,
	): Anchor | null | undefined {
		const anchor = this.#anchor;
		const index = anchor === null ? undefined : this.#indexes.get(anchor.key);
		if (anchor === null || index === undefined || index < same) return undefined;
		const staying = new Set<string>();
		for (let at = same; at < rows.length; at += 1) {
			const row = rows[at];
			if (row !== undefined) staying.add(row.key);
		}
		if (staying.has(anchor.key)) return undefined;
		const position = this.#heights.positionOf(index);
		for (let before = index - 1; before >= 0; before -= 1) {
			const row = previous[before];
			if (row === undefined || (before >= same && !staying.has(row.key))) continue;
			const distance = position - this.#heights.positionOf(before);
			return { key: row.key, line: null, offset: anchor.offset - distance };
		}
		return null;
	}

	/** A row's height as last measured, or as estimated until it is drawn. */
	#heightOf(row: ConversationRow): number {
		const measured = this.#measured.get(row.measureKey);
		if (measured !== undefined) return measured;
		let estimate = this.#estimates.get(row);
		if (estimate === undefined) {
			estimate = estimatedRowHeight(row, this.#width);
			this.#estimates.set(row, estimate);
		}
		return estimate;
	}

	/** A new width wraps every row anew: what was measured no longer holds. */
	#estimateAgain(): void {
		this.#measured.clear();
		this.#estimates = new WeakMap();
		this.#heights = new HeightIndex(this.#rows.map((row) => this.#heightOf(row)));
		this.#stale = true;
	}

	/** Where the list is going: its end, or where the anchor stays in place. */
	#intended(): number {
		if (this.#atEnd) return this.#maxTop();
		const anchor = this.#anchor;
		const index = anchor === null ? undefined : this.#indexes.get(anchor.key);
		if (anchor === null || index === undefined) return this.#top;
		return this.#padding + this.#heights.positionOf(index) - anchor.offset;
	}

	#maxTop(): number {
		return Math.max(0, this.#heights.totalHeight + this.#padding + this.#paddingEnd - this.#height);
	}

	#clamp(top: number): number {
		return Math.max(0, Math.min(top, this.#maxTop()));
	}

	/** Puts together what the list draws, and keeps the view while it comes out the same. */
	#draw(): void {
		this.#stale = false;
		const heights = this.#heights;
		if (heights.count === 0) {
			this.#view = EMPTY_VIEW;
			return;
		}
		const scrolled = this.#clamp(this.#intended());
		const top = scrolled - this.#padding;
		const shownFirst = heights.indexAt(top);
		const shownLast = heights.indexAt(top + this.#height);
		const target = this.#anchor === null ? undefined : this.#indexes.get(this.#anchor.key);
		if (this.#jumped && target !== undefined) this.#reachOut(top, target);
		else if (this.#reaching && this.#reach !== null) this.#reachOut(top, null);
		else if (this.#reach === null && this.#mostlyNew(shownFirst, shownLast)) {
			this.#above = false;
			this.#below = false;
			this.#widenSoon();
		}
		this.#reaching = false;
		// A screen above and below what shows is drawn, so that a scroll meets rows already there.
		let first = this.#above ? heights.indexAt(top - this.#height) : shownFirst;
		let last = this.#below ? heights.indexAt(top + 2 * this.#height) : shownLast;
		const reach = this.#reach;
		if (reach !== null) {
			first = Math.max(first, Math.min(shownFirst, heights.indexAt(top - reach.up)));
			last = Math.min(last, Math.max(shownFirst, heights.indexAt(top + reach.down)));
		}
		const view: ConversationRowsView = {
			first,
			followsEnd: this.#atEnd,
			height: heights.totalHeight,
			moreAbove: scrolled > LEEWAY,
			moreBelow: scrolled < this.#maxTop() - LEEWAY,
			offset: heights.positionOf(first),
			rows: this.#rows.slice(first, last + 1),
			sticky: this.#stickyAt(top),
		};
		if (!sameView(view, this.#view)) this.#view = view;
	}

	/**
	 * Draws more of the rows about the row a jump went to: where the jump just came, the rows from
	 * the top of what shows to the `target` row, whatever they cost; then on from what it drew, down
	 * and then up over the screens about what shows, as far as a share of a screen of rows not drawn
	 * yet. Rows drawn already cost nothing to keep.
	 */
	#reachOut(top: number, target: number | null): void {
		const heights = this.#heights;
		const end = {
			first: heights.indexAt(top - this.#height),
			last: heights.indexAt(top + 2 * this.#height),
		};
		const drawn = new Set(this.#view.rows.map((row) => row.key));
		const cost = (index: number): number => {
			const row = this.#rows[index];
			return row === undefined || drawn.has(row.key) ? 0 : heights.heightOf(index);
		};
		const reach = this.#reach ?? { down: 0, up: 0 };
		let first = Math.max(end.first, heights.indexAt(top - reach.up));
		let last = Math.min(end.last, heights.indexAt(top + reach.down));
		const share = this.#height * JUMP_SHARE;
		let left = share;
		if (target !== null) {
			first = Math.max(end.first, Math.min(heights.indexAt(top), target));
			last = Math.min(end.last, Math.max(first, target));
			for (let index = first; index <= last; index += 1) left -= cost(index);
		}
		// A row taller than the share is drawn alone, so that each frame draws more.
		const affords = (index: number): boolean => {
			const spend = cost(index);
			if (spend > 0 && spend > left && left < share) return false;
			left -= spend;
			return true;
		};
		while (last < end.last && affords(last + 1)) last += 1;
		while (first > end.first && affords(first - 1)) first -= 1;
		this.#jumped = false;
		this.#above = true;
		this.#below = true;
		if (first <= end.first && last >= end.last) {
			this.#reach = null;
			return;
		}
		this.#reach = { down: heights.positionOf(last) - top, up: top - heights.positionOf(first) };
		// The frame to come paints what the jump drew first; the rest waits for the frame after.
		if (target !== null) this.#widenSoon();
	}

	/**
	 * Drops a jump that waits or still draws, as a person's scroll does: what shows is drawn at once
	 * from there on, then the screens beside it.
	 */
	#endJump(): void {
		this.#jumped = false;
		this.#reaching = false;
		if (this.#reach === null) return;
		this.#reach = null;
		this.#above = false;
		this.#below = false;
		this.#widenSoon();
	}

	/** Whether most of the rows from `first` to `last` were not among those drawn. */
	#mostlyNew(first: number, last: number): boolean {
		const drawn = new Set(this.#view.rows.map((row) => row.key));
		let fresh = 0;
		for (let index = first; index <= last; index += 1) {
			const row = this.#rows[index];
			if (row !== undefined && !drawn.has(row.key)) fresh += 1;
		}
		return fresh * 2 > last - first + 1;
	}

	/** Draws the screen below what shows a frame after it is painted, and the screen above a frame later. */
	#widenSoon(): void {
		if (this.#widening !== null) return;
		// The first frame to come paints the draw that asked, whether a task before it asked, as a
		// click does, or a scroll event it delivers did: the screen beside waits for the frame after.
		this.#widening = requestAnimationFrame(() => {
			this.#widening = requestAnimationFrame(() => this.#widen());
		});
	}

	/**
	 * Draws more of the rows about the row a jump went to while it draws them, or else the screen
	 * below what shows, or the screen above once that one is there.
	 */
	#widen(): void {
		this.#widening = null;
		if (this.#reach !== null) this.#reaching = true;
		else if (this.#below) this.#above = true;
		else this.#below = true;
		this.#stale = true;
		this.#emit();
		if ((this.#reach !== null || !this.#above) && this.#widening === null) {
			this.#widening = requestAnimationFrame(() => this.#widen());
		}
	}

	/** The opened fold line above the row at `top`, where that row is part of its process. */
	#stickyAt(top: number): ConversationRow | null {
		const row = this.#rows[this.#heights.indexAt(top)];
		const fold = row?.fold ?? null;
		if (fold === null) return null;
		const index = this.#indexes.get(fold);
		return index === undefined ? null : (this.#rows[index] ?? null);
	}

	/** Measures the drawn rows; answers whether any turned out of another height. */
	#measure(list: HTMLElement): boolean {
		let changed = false;
		for (const element of list.querySelectorAll<HTMLElement>('[data-row-key]')) {
			const index = this.#indexes.get(element.dataset['rowKey'] ?? '');
			const row = index === undefined ? undefined : this.#rows[index];
			if (index === undefined || row === undefined) continue;
			const height = element.getBoundingClientRect().height;
			this.#measured.set(row.measureKey, height);
			if (Math.abs(this.#heights.heightOf(index) - height) < 0.01) continue;
			this.#heights.setHeight(index, height);
			changed = true;
		}
		return changed;
	}

	#setAnchor(anchor: Anchor | null, start: RowLineStart | null = null): void {
		this.#anchor = anchor;
		this.#start = start;
	}

	/** The index of the pinned row while any of it is in sight; null else. */
	#pinnedInSight(): number | null {
		const index = this.#pinned === null ? undefined : this.#indexes.get(this.#pinned);
		if (index === undefined) return null;
		const top = this.#padding + this.#heights.positionOf(index) - this.#top;
		return top < this.#height && top + this.#heights.heightOf(index) > 0 ? index : null;
	}

	/**
	 * Takes the pinned row, or else the row at the top, as the one that keeps its place, with its line
	 * at the top edge where the edge cuts it. A row that keeps its place keeps its line, so that
	 * wrapping anew never walks it.
	 */
	#reanchor(): void {
		const index = this.#pinnedInSight() ?? this.#heights.indexAt(this.#top - this.#padding);
		const row = index < 0 ? undefined : this.#rows[index];
		if (row === undefined) {
			this.#setAnchor(null);
			return;
		}
		const offset = this.#padding + this.#heights.positionOf(index) - this.#top;
		const kept = this.#anchor;
		if (kept?.key === row.key && kept.line !== null && Math.abs(kept.offset - offset) < LEEWAY) {
			this.#anchor = { ...kept, offset };
			return;
		}
		const found = offset < 0 ? this.#lineAtTop(row.key) : null;
		this.#setAnchor({ key: row.key, line: found?.line ?? null, offset }, found?.start ?? null);
	}

	/** The line of the drawn row `key` at the list's top edge; null where none is drawn there. */
	#lineAtTop(key: string): FoundRowLine | null {
		const list = this.#list;
		const row = this.#drawn.get(key);
		if (list === null || row === undefined) return null;
		return lineAcross(row, list.getBoundingClientRect().top + list.clientTop);
	}

	/**
	 * Keeps the anchor's line where it shows as its row is drawn: where the line moved inside the
	 * row, as the row wrapped anew or grew above it, the row moves the other way. A row drawn anew,
	 * as by a view that took over, finds the line again by where it was.
	 */
	#keepLine(): void {
		const anchor = this.#anchor;
		const line = anchor?.line ?? null;
		const row = anchor === null ? undefined : this.#drawn.get(anchor.key);
		if (this.#atEnd || anchor === null || line === null || row === undefined) return;
		let top = this.#start === null ? null : startTop(row, this.#start);
		if (top === null) {
			this.#start = lineStart(row, line);
			top = this.#start === null ? null : startTop(row, this.#start);
		}
		if (top === null || Math.abs(top - line.top) < LEEWAY) return;
		this.#anchor = {
			key: anchor.key,
			line: { ...line, top },
			offset: anchor.offset + line.top - top,
		};
	}
}
