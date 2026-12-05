import { HeightIndex } from '../../../../list-scrolling';

import type { WorkbenchQuickPickRow } from './workbench-quick-pick-row';

/** A row the list draws, and where. */
interface WorkbenchQuickPickDrawnRow {
	readonly index: number;
	/** An item's place among the items, from 1; 0 for a separator. */
	readonly position: number;
	readonly row: WorkbenchQuickPickRow;
	/** Its top edge among the rows, in CSS pixels. */
	readonly top: number;
}

/** The part of a pick's rows that its list draws. */
export interface WorkbenchQuickPickView {
	/**
	 * In the rows' order: those in sight and near it, and, wherever it is, the active item with its
	 * section's label before it.
	 */
	readonly drawn: readonly WorkbenchQuickPickDrawnRow[];
	/** How tall all the rows are, in CSS pixels. */
	readonly height: number;
	readonly itemCount: number;
}

/**
 * What a request scrolls the list to, whatever the rows there turn out to measure: an end, or an
 * offset from a row's top edge.
 */
type ScrollGoal = 'end' | 'start' | { readonly index: number; readonly offset: number };

/** How far past what shows the rows are drawn, so that a scroll meets rows already there. */
const OVERSCAN = 400;

/** Half a pixel of leeway, as fractional layout puts an edge a little past where it shows. */
const LEEWAY = 0.5;

/** What a row is taken to measure, in CSS pixels, until a row of its shape has been drawn. */
const FIRST_HEIGHTS = { gap: 8, item: 32, label: 24 } as const;

type RowShape = keyof typeof FIRST_HEIGHTS;

const EMPTY_VIEW: WorkbenchQuickPickView = { drawn: [], height: 0, itemCount: 0 };

/** A line of words stands where an item would, as tall as one. */
function shapeOf(row: WorkbenchQuickPickRow): RowShape {
	if (row.kind === 'separator') return row.label === undefined ? 'gap' : 'label';
	return 'item';
}

function sameView(one: WorkbenchQuickPickView, other: WorkbenchQuickPickView): boolean {
	return (
		one.height === other.height &&
		one.itemCount === other.itemCount &&
		one.drawn.length === other.drawn.length &&
		one.drawn.every((drawn, place) => {
			const otherDrawn = other.drawn[place];
			return (
				drawn.row === otherDrawn?.row &&
				drawn.index === otherDrawn.index &&
				drawn.position === otherDrawn.position &&
				drawn.top === otherDrawn.top
			);
		})
	);
}

/**
 * The window a pick's list shows onto its rows, which draws only the rows in sight and near it. Items,
 * section labels and gaps differ in height, and a label with buttons is taller than one without, so a
 * row's height is what it measured once drawn and what rows like it measured until then. Measuring
 * moves no row that shows: the list scrolls by what the rows before it turned out to differ. The
 * active item is always drawn, for assistive tools.
 *
 * Views read it through `subscribe` and `viewOf`, which returns the same object until what it
 * describes changes, and call `settle` each time they have drawn it.
 */
export class WorkbenchQuickPickViewport {
	readonly #listeners = new Set<() => void>();
	#activeId: string | null = null;
	#activeIndex = -1;
	readonly #expected: Record<RowShape, number> = { ...FIRST_HEIGHTS };
	#goal: ScrollGoal | null = null;
	/** The list's height, at first the most it can be. */
	#height = window.innerHeight;
	#heights = new HeightIndex();
	#itemCount = 0;
	readonly #learned = new Set<RowShape>();
	#list: HTMLElement | null = null;
	#measured = new WeakMap<WorkbenchQuickPickRow, number>();
	/** The room the list leaves before its first row, and after its last one. */
	#padding = 0;
	/** The item the pointer made active, which shows already and so is not scrolled to. */
	#pointed: string | null = null;
	#positions: readonly number[] = [];
	#revealing = false;
	#rows: readonly WorkbenchQuickPickRow[] = [];
	/** Whether what was drawn, or how the list scrolls, has changed since the rows last settled. */
	#settled = false;
	#stale = false;
	/** Where to scroll the list once the rows there are drawn. */
	#target: number | null = null;
	#top = 0;
	#view = EMPTY_VIEW;
	#width = 0;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** The index of the active item's row, or -1. */
	get activeIndex(): number {
		return this.#activeIndex;
	}

	get height(): number {
		return this.#height;
	}

	get scrollTop(): number {
		return this.#top;
	}

	/** What the list draws of these rows while this item is active. */
	readonly viewOf = (
		rows: readonly WorkbenchQuickPickRow[],
		activeId: string | null,
	): WorkbenchQuickPickView => {
		if (rows !== this.#rows || activeId !== this.#activeId) {
			if (rows !== this.#rows) this.#take(rows);
			this.#activeId = activeId;
			this.#activeIndex =
				activeId === null
					? -1
					: rows.findIndex((row) => row.kind === 'item' && row.id === activeId);
			this.#stale = true;
		}
		if (this.#stale) this.#draw();
		return this.#view;
	};

	/** The item's id at a row's index; null for a separator's. */
	itemAt(index: number): string | null {
		const row = this.#rows[index];
		return row?.kind === 'item' ? row.id : null;
	}

	/** Follows the list's scroll offset and size until the returned function is called. */
	attach(list: HTMLElement): () => void {
		const ownerWindow = list.ownerDocument.defaultView;
		this.#list = list;
		this.#padding = Number.parseFloat(getComputedStyle(list).paddingBlockStart) || 0;
		this.#settled = false;
		const onScroll = (): void => {
			if (list.scrollTop === this.#top) return;
			this.#top = list.scrollTop;
			this.#refresh();
		};
		// Width as well as height: a window's own event comes before anything has been laid out for it,
		// so that rows that wrap differently are in place in the same frame.
		const onResize = (): void => {
			this.#settled = false;
			this.settle();
		};
		list.addEventListener('scroll', onScroll, { passive: true });
		ownerWindow?.addEventListener('resize', onResize);
		const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
		observer?.observe(list);
		return () => {
			list.removeEventListener('scroll', onScroll);
			ownerWindow?.removeEventListener('resize', onResize);
			observer?.disconnect();
			this.#list = null;
		};
	}

	/**
	 * Scrolls as little as shows the active item, and its section's label while it is the first,
	 * unless the pointer made it active where it shows.
	 */
	reveal(): void {
		const pointed = this.#pointed;
		this.#pointed = null;
		if (pointed !== null && pointed === this.#activeId) return;
		this.#revealing = true;
		this.#settled = false;
	}

	/** Shows the active item now, where the list scrolled away from it. */
	revealActive(): void {
		this.#pointed = null;
		this.reveal();
		this.settle();
	}

	/** Whether any of the active item shows; true without one. */
	activeShows(): boolean {
		return this.#activeIndex < 0 || this.#shows(this.#activeIndex);
	}

	/** Notes that the pointer is making an item active, which the list then leaves where it is. */
	point(itemId: string): void {
		this.#pointed = itemId;
	}

	/** Scrolls the list by a distance, as far as its ends. */
	scrollBy(distance: number): void {
		const index = this.#heights.indexAt(this.#top - this.#padding);
		if (index < 0) return;
		const start = this.#padding + this.#heights.positionOf(index);
		this.#scrollToGoal({ index, offset: this.#top - start + distance });
	}

	/** Scrolls the list to an end, its padding in sight. */
	scrollToEdge(edge: 'end' | 'start'): void {
		this.#scrollToGoal(edge);
	}

	/** Scrolls the label of the section an item starts to the top, unless some of it shows. */
	scrollToSection(itemId: string): void {
		const item = this.#rows.findIndex((row) => row.kind === 'item' && row.id === itemId);
		const label = item < 0 ? -1 : this.#withLabel(item);
		if (label < 0 || label === item || this.#shows(label)) return;
		this.#scrollToGoal({ index: label, offset: 0 });
	}

	/**
	 * The index of the outermost item that shows whole and can be active, at the list's end or its
	 * start; -1 for none.
	 */
	outermostShown(direction: 'next' | 'previous'): number {
		const heights = this.#heights;
		const bottom = this.#top + this.#height - this.#padding;
		const first = heights.indexAt(this.#top - this.#padding);
		const last = heights.indexAt(bottom);
		const step = direction === 'next' ? -1 : 1;
		for (
			let index = direction === 'next' ? last : first;
			index >= first && index <= last;
			index += step
		) {
			const row = this.#rows[index];
			if (row?.kind !== 'item' || row.disabled === true) continue;
			const start = heights.positionOf(index);
			if (start < this.#top - this.#padding - LEEWAY) continue;
			if (start + heights.heightOf(index) <= bottom + LEEWAY) return index;
		}
		return -1;
	}

	/**
	 * Takes in what was drawn: measures the rows it drew first, and scrolls to where the list should
	 * be. Rows still to draw for that change the view, whose next drawing settles the rest.
	 */
	settle(): void {
		// A scroll that draws no other row goes on at once.
		while (this.#settlePass()) {
			// Each pass does its part.
		}
	}

	/** Settles once; answers whether more is left that has nothing to draw first. */
	#settlePass(): boolean {
		const list = this.#list;
		if (list === null || this.#settled) return false;
		const scrolled = this.#target;
		if (scrolled !== null) list.scrollTop = scrolled;
		this.#target = null;
		const height = list.clientHeight;
		// Nothing is laid out yet.
		if (height === 0) return false;
		this.#height = height;
		this.#top = list.scrollTop;
		if (list.clientWidth !== this.#width) {
			this.#width = list.clientWidth;
			this.#measured = new WeakMap();
		}
		const anchor = this.#anchor();
		const before = anchor < 0 ? 0 : this.#heights.positionOf(anchor);
		const changed = this.#measure(list);
		const top = this.#top;
		let target = top;
		if (this.#goal !== null) target = this.#goalTop(this.#goal);
		else if (changed && anchor >= 0) target += this.#heights.positionOf(anchor) - before;
		const reaches = (to: number): boolean =>
			Math.abs(to - top) < LEEWAY || (scrolled !== null && Math.abs(to - scrolled) < LEEWAY);
		if (!changed && reaches(target)) {
			this.#goal = null;
			if (this.#revealing) target = this.#revealedTop(top);
			if (reaches(target)) this.#revealing = false;
		}
		this.#settled = !changed && reaches(target);
		this.#target = reaches(target) ? null : target;
		const view = this.#view;
		this.#draw();
		if (view === this.#view) return !this.#settled;
		this.#emit();
		return false;
	}

	#emit(): void {
		for (const listener of this.#listeners) listener();
	}

	#refresh(): void {
		this.#stale = true;
		this.#emit();
	}

	#scrollToGoal(goal: ScrollGoal): void {
		this.#goal = goal;
		this.#settled = false;
		this.settle();
	}

	#take(rows: readonly WorkbenchQuickPickRow[]): void {
		const positions: number[] = [];
		let items = 0;
		for (const row of rows) {
			if (row.kind === 'item') items += 1;
			positions.push(row.kind === 'item' ? items : 0);
		}
		this.#goal = null;
		this.#itemCount = items;
		this.#positions = positions;
		this.#rows = rows;
		this.#heights = this.#expectedHeights();
		this.#settled = false;
	}

	#expectedHeights(): HeightIndex {
		return new HeightIndex(
			this.#rows.map((row) => this.#measured.get(row) ?? this.#expected[shapeOf(row)]),
		);
	}

	/** Puts together what the list draws, and keeps the view while it comes out the same. */
	#draw(): void {
		this.#stale = false;
		const heights = this.#heights;
		const drawn: WorkbenchQuickPickDrawnRow[] = [];
		const add = (index: number): void => {
			const row = this.#rows[index];
			if (row === undefined) return;
			if (!this.#measured.has(row)) this.#settled = false;
			drawn.push({
				index,
				position: this.#positions[index] ?? 0,
				row,
				top: heights.positionOf(index),
			});
		};
		const top = this.#clamp(this.#target ?? this.#top) - this.#padding;
		const first = heights.indexAt(top - OVERSCAN);
		const last = heights.indexAt(top + this.#height + OVERSCAN);
		const active = this.#activeIndex;
		const label = active < 0 ? -1 : this.#withLabel(active);
		if (active >= 0)
			for (let index = label; index <= active && index < first; index += 1) add(index);
		if (first >= 0) for (let index = first; index <= last; index += 1) add(index);
		if (active > last) {
			for (let index = Math.max(label, last + 1); index <= active; index += 1) add(index);
		}
		const view = { drawn, height: heights.totalHeight, itemCount: this.#itemCount };
		if (!sameView(view, this.#view)) this.#view = view;
	}

	/** Measures the rows drawn for the first time; answers whether any row's height changed. */
	#measure(list: HTMLElement): boolean {
		const found = new Map<number, number>();
		const least = new Map<RowShape, number>();
		for (const element of list.querySelectorAll<HTMLElement>('[data-row-index]')) {
			const index = Number(element.dataset['rowIndex']);
			const row = this.#rows[index];
			if (row === undefined || this.#measured.has(row)) continue;
			const height = element.offsetHeight;
			this.#measured.set(row, height);
			found.set(index, height);
			const shape = shapeOf(row);
			least.set(shape, Math.min(least.get(shape) ?? height, height));
		}
		let expected = false;
		for (const [shape, height] of least) {
			const known = this.#learned.has(shape);
			this.#learned.add(shape);
			if (known ? height >= this.#expected[shape] : height === this.#expected[shape]) continue;
			this.#expected[shape] = height;
			expected = true;
		}
		if (expected) {
			this.#heights = this.#expectedHeights();
			return true;
		}
		let changed = false;
		for (const [index, height] of found) {
			if (this.#heights.heightOf(index) === height) continue;
			this.#heights.setHeight(index, height);
			changed = true;
		}
		return changed;
	}

	/** The row that keeps its place in sight as those before it turn out to be of another height. */
	#anchor(): number {
		const active = this.#activeIndex < 0 ? -1 : this.#withLabel(this.#activeIndex);
		return active >= 0 && this.#shows(active)
			? active
			: this.#heights.indexAt(this.#top - this.#padding);
	}

	#clamp(top: number): number {
		const end = this.#heights.totalHeight + 2 * this.#padding - this.#height;
		return Math.max(0, Math.min(top, end));
	}

	#goalTop(goal: ScrollGoal): number {
		if (goal === 'start') return 0;
		return this.#clamp(
			goal === 'end'
				? Infinity
				: this.#padding + this.#heights.positionOf(goal.index) + goal.offset,
		);
	}

	/** Where the list scrolls from an offset to show the active item, as little as that takes. */
	#revealedTop(from: number): number {
		const active = this.#activeIndex;
		if (active < 0) return from;
		const label = this.#withLabel(active);
		return this.#shownTop(active, label === active ? from : this.#shownTop(label, from));
	}

	/** Where the list scrolls from an offset to show a row at its nearer edge, as little as that takes. */
	#shownTop(index: number, from: number): number {
		const start = this.#padding + this.#heights.positionOf(index) - from;
		const end = start + this.#heights.heightOf(index) - this.#height;
		if ((start >= 0 && end <= 0) || (start <= 0 && end >= 0)) return from;
		return this.#clamp(from + (Math.abs(start) < Math.abs(end) ? start : end));
	}

	/** Whether any of a row shows. */
	#shows(index: number): boolean {
		const start = this.#padding + this.#heights.positionOf(index) - this.#top;
		return start + this.#heights.heightOf(index) > 0 && start < this.#height;
	}

	/** The row that starts an item's section, its label, or the item's own for any other item. */
	#withLabel(item: number): number {
		return this.#rows[item - 1]?.kind === 'separator' ? item - 1 : item;
	}
}
