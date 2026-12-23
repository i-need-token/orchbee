import type { GitGraphCommits } from '../../file-session';
import { joinMatches } from './joinMatches';

/** The row of the uncommitted changes, among what rows show. */
export const UNCOMMITTED = -1;
/** The first row beside the history, among what rows show; the next one is one less, and so on. */
const FIRST_EXTRA = -2;

/** No row. */
export const NO_ROW = -1;

interface GraphRowsRequest {
	readonly commits: GitGraphCommits;
	/**
	 * The commits that rows beside the history are on, as stashes are, by their rows in the walk; -1 for
	 * one it does not hold.
	 */
	readonly extraBases: readonly number[];
	/** Whether merges leave out what only they brought in; the ones named do the other thing. */
	readonly folding: { readonly all: boolean; readonly except: ReadonlySet<number> };
	/** The commits that alone show, by row, joined past those between them; null for no such choice. */
	readonly only: readonly number[] | null;
	/** The commit the uncommitted changes are on, by its row in the walk; null for no such row. */
	readonly uncommittedOn: number | null;
	/** Where the walk starts, by row; null for all it holds. */
	readonly tips: readonly number[] | null;
	/** Leaves out these commits and what they were made on, by row. */
	readonly without: readonly number[];
}

/** The rows a graph shows from top to bottom; every row comes above its parents. */
export interface GraphRows {
	readonly count: number;
	/** 1 for a merge that brought in commits which are not shown. */
	readonly folded: Uint8Array;
	/** Each row's parents, first parent first; -1 for one that is not shown. */
	readonly parents: Int32Array;
	/** Where each row's parents start in `parents`; one longer than `count`. */
	readonly parentStarts: Int32Array;
	/** The row that shows each commit of the walk; -1 for none. */
	readonly rowOfCommit: Int32Array;
	/** What each row shows: a commit's row in the walk, `UNCOMMITTED`, or a row beside the history. */
	readonly shows: Int32Array;
	/** The row of the uncommitted changes; -1 for none. */
	readonly uncommitted: number;
}

/** Which row beside the history a row is, by its place in the list of them; null for any other. */
export function extraShown(shows: number): number | null {
	return shows <= FIRST_EXTRA ? FIRST_EXTRA - shows : null;
}

/** What a row beside the history shows. */
function extraShows(index: number): number {
	return FIRST_EXTRA - index;
}

/** A 1 for each of these rows, without those that are none. */
function marked(count: number, rows: readonly number[]): Uint8Array {
	const marks = new Uint8Array(count);
	for (const row of rows) if (row !== NO_ROW) marks[row] = 1;
	return marks;
}

/**
 * The commits these rows and their parents reach, a 1 for each; a merge in `folded` leads to its
 * first parent alone.
 */
export function reachedFrom(
	commits: GitGraphCommits,
	tips: readonly number[],
	folded: ((row: number) => boolean) | null = null,
): Uint8Array {
	const { count, parentStarts, parents } = commits;
	const reached = new Uint8Array(count);
	let first = count;
	for (const tip of tips) {
		if (tip < 0 || tip >= count) continue;
		reached[tip] = 1;
		first = Math.min(first, tip);
	}
	for (let row = first; row < count; row += 1) {
		if (reached[row] === 0) continue;
		const start = parentStarts[row] ?? 0;
		let end = parentStarts[row + 1] ?? start;
		if (end - start > 1 && folded !== null && folded(row)) end = start + 1;
		for (let at = start; at < end; at += 1) {
			const parent = parents[at] ?? NO_ROW;
			if (parent >= 0) reached[parent] = 1;
		}
	}
	return reached;
}

/**
 * Lays out what a graph shows as rows: the commits asked for, and directly above the commit each is on,
 * the uncommitted changes and the rows beside the history.
 */
export function graphRows({
	commits,
	extraBases,
	folding,
	only,
	tips,
	uncommittedOn,
	without,
}: GraphRowsRequest): GraphRows {
	const walked = commits.count;
	const isFolded = (row: number): boolean => folding.all !== folding.except.has(row);
	const folds = folding.all || folding.except.size > 0;
	const within =
		tips === null && !folds
			? new Uint8Array(walked).fill(1)
			: reachedFrom(commits, tips ?? tipsOf(commits), folds ? isFolded : null);
	if (without.length > 0) {
		const left = reachedFrom(commits, without);
		for (let row = 0; row < walked; row += 1) if (left[row] === 1) within[row] = 0;
	}
	const joined =
		only === null ? null : joinMatches({ commits, matches: marked(walked, only), within });
	const shown = joined?.kept ?? within;
	const { parentStarts: from, parents: to } = joined ?? commits;

	const extrasOn = new Map<number, number[]>();
	for (const [index, base] of extraBases.entries()) {
		const on = joined === null ? base : (joined.leads[base] ?? NO_ROW);
		if (on < 0 || shown[on] !== 1) continue;
		const others = extrasOn.get(on);
		if (others === undefined) extrasOn.set(on, [index]);
		else others.push(index);
	}

	const rowOfCommit = new Int32Array(walked).fill(NO_ROW);
	const order: number[] = [];
	let uncommitted = NO_ROW;
	let edges = 0;
	for (let row = 0; row < walked; row += 1) {
		if (shown[row] !== 1) continue;
		if (row === uncommittedOn) {
			uncommitted = order.length;
			order.push(UNCOMMITTED);
		}
		for (const extra of extrasOn.get(row) ?? []) order.push(extraShows(extra));
		rowOfCommit[row] = order.length;
		order.push(row);
		edges += (from[row + 1] ?? 0) - (from[row] ?? 0);
	}

	const count = order.length;
	const shows = Int32Array.from(order);
	const folded = new Uint8Array(count);
	const parentStarts = new Int32Array(count + 1);
	const parents = new Int32Array(edges + count);
	let filled = 0;
	for (let row = 0; row < count; row += 1) {
		parentStarts[row] = filled;
		const what = shows[row] ?? UNCOMMITTED;
		if (what < 0) {
			// Such a row stands directly above the commit it is on, or above others on the same one.
			let on = row + 1;
			while ((shows[on] ?? 0) < 0) on += 1;
			parents[filled] = on;
			filled += 1;
			continue;
		}
		const start = from[what] ?? 0;
		const end = from[what + 1] ?? start;
		for (let at = start; at < end; at += 1) {
			const parent = to[at] ?? NO_ROW;
			const parentRow = parent < 0 ? NO_ROW : (rowOfCommit[parent] ?? NO_ROW);
			// What a folded merge brought in is left out without a trace but the mark on the merge.
			if (parentRow === NO_ROW && at > start && folds && isFolded(what)) {
				folded[row] = 1;
				continue;
			}
			parents[filled] = parentRow;
			filled += 1;
		}
	}
	parentStarts[count] = filled;
	return {
		count,
		folded,
		parents: parents.subarray(0, filled),
		parentStarts,
		rowOfCommit,
		shows,
		uncommitted,
	};
}

/** The nearest row above that was made on this one; -1 for none. */
export function childRow({ parents, parentStarts }: GraphRows, row: number): number {
	for (let child = row - 1; child >= 0; child -= 1) {
		const end = parentStarts[child + 1] ?? 0;
		for (let at = parentStarts[child] ?? 0; at < end; at += 1) {
			if (parents[at] === row) return child;
		}
	}
	return NO_ROW;
}

/** The commits of a walk that no other one was made on. */
function tipsOf({ count, parentStarts, parents }: GitGraphCommits): readonly number[] {
	const followed = new Uint8Array(count);
	const end = parentStarts[count] ?? 0;
	for (let at = 0; at < end; at += 1) {
		const parent = parents[at] ?? NO_ROW;
		if (parent >= 0) followed[parent] = 1;
	}
	const tips: number[] = [];
	for (let row = 0; row < count; row += 1) if (followed[row] === 0) tips.push(row);
	return tips;
}
