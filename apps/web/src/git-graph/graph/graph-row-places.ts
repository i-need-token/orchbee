import { VIRTUAL_TREE_ROW_HEIGHT } from '../../virtual-tree';

/** The height of a row, in pixels: the one every list of the product has. */
export const GRAPH_ROW = VIRTUAL_TREE_ROW_HEIGHT;
/** What each further line of labels adds to a row's height, in pixels. */
export const GRAPH_LINE = 22;

/** How many of these numbers, which go up, are at most `limit`. */
function countUpTo(numbers: readonly number[], limit: number): number {
	let from = 0;
	let to = numbers.length;
	while (from < to) {
		const middle = (from + to) >> 1;
		if ((numbers[middle] ?? 0) <= limit) from = middle + 1;
		else to = middle;
	}
	return from;
}

/**
 * Where the rows of the list stand, in pixels. All are as high as one line but those whose labels take
 * several, which push the ones below them down.
 */
export class GraphRowPlaces {
	readonly count: number;
	/** The rows of several lines, from the top. */
	readonly #tall: readonly number[];
	/** Where each of those starts. */
	readonly #tops: readonly number[];
	/** How far the ones above each push it down, and at the end all of them what is below. */
	readonly #pushed: readonly number[];

	/** `lines` has how many lines a row takes, by row, for those that take several. */
	public constructor(count: number, lines: ReadonlyMap<number, number>) {
		const tall = [...lines].sort(([one], [other]) => one - other);
		const tops: number[] = [];
		const pushed: number[] = [];
		let above = 0;
		for (const [row, taken] of tall) {
			tops.push(row * GRAPH_ROW + above);
			pushed.push(above);
			above += (taken - 1) * GRAPH_LINE;
		}
		this.count = count;
		this.#tall = tall.map(([row]) => row);
		this.#tops = tops;
		this.#pushed = [...pushed, above];
	}

	/** Where a row starts; the one past the last starts where they all end. */
	public top(row: number): number {
		return row * GRAPH_ROW + (this.#pushed[countUpTo(this.#tall, row - 1)] ?? 0);
	}

	public height(row: number): number {
		return this.top(row + 1) - this.top(row);
	}

	/** The row that is at a place. */
	public rowAt(place: number): number {
		const passed = countUpTo(this.#tops, place);
		const row = Math.floor((place - (this.#pushed[passed] ?? 0)) / GRAPH_ROW);
		// On the lines a row adds, the rest of the sum still points to the ones above it.
		return Math.max(row, this.#tall[passed - 1] ?? 0);
	}
}
