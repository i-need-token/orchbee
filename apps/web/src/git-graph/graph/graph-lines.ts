import { NO_ROW } from './graph-rows';

/** What laying a graph out needs of its rows. */
export interface LaidRows {
	readonly count: number;
	readonly parents: Int32Array;
	readonly parentStarts: Int32Array;
}

/**
 * The rows as lines, each from a commit along first parents until one that belongs to another line: a
 * branch is one line, whatever was merged into it. A branch that is only ahead of another one goes on as
 * its line, of which each is a piece.
 */
export interface GraphLines {
	/** The next row up in each row's line; -1 on top. */
	readonly above: Int32Array;
	/** The next row down in each row's line; -1 at the end. */
	readonly below: Int32Array;
	/** Each row's line. */
	readonly lineOf: Int32Array;
	/** Each row's piece of a line, which has a color of its own. */
	readonly pieceOf: Int32Array;
	/** Each piece's top row. */
	readonly pieces: readonly number[];
	/** Each line's top row. */
	readonly tops: readonly number[];
}

/** The rows that lines start from before any other, so that they stay whole; -1 for a missing one. */
export interface FollowedRows {
	/** Whether a row keeps to itself, as a stash does beside the commit it was made on. */
	readonly apart: (row: number) => boolean;
	/** The commit checked out. */
	readonly current: number;
	/** The tips of other branches, best first. */
	readonly tips: readonly number[];
	/** The top row of the repository's main branch. */
	readonly trunk: number;
}

/** The number at a place of a list; -1 beyond it. */
export function numberAt(values: Int32Array, at: number): number {
	return values[at] ?? NO_ROW;
}

/**
 * Follows the lines of the rows a graph starts from before the others, which branch off them. The main
 * branch comes first and stays whole; only where the commit checked out lies on it does a piece of its
 * own start there, which tells what is here from what is not yet.
 */
export function followLines(
	{ count, parents, parentStarts }: LaidRows,
	{ apart, current, tips, trunk }: FollowedRows,
): GraphLines {
	const above = new Int32Array(count).fill(NO_ROW);
	const below = new Int32Array(count).fill(NO_ROW);
	const lineOf = new Int32Array(count).fill(NO_ROW);
	const pieceOf = new Int32Array(count).fill(NO_ROW);
	const pieces: number[] = [];
	const tops: number[] = [];
	const isTip = new Uint8Array(count);
	for (const tip of tips) if (tip >= 0) isTip[tip] = 1;
	const firstParent = (row: number): number => {
		const start = numberAt(parentStarts, row);
		return start < numberAt(parentStarts, row + 1) ? numberAt(parents, start) : NO_ROW;
	};
	const follow = (top: number, whole: boolean): void => {
		if (top < 0 || top >= count || numberAt(lineOf, top) !== NO_ROW) return;
		let end = firstParent(top);
		if (!apart(top)) {
			while (end !== NO_ROW && numberAt(lineOf, end) === NO_ROW && (whole || isTip[end] !== 1)) {
				end = firstParent(end);
			}
		}
		if (end !== NO_ROW) follow(end, false);
		const joined = end !== NO_ROW && !apart(top) && tops[numberAt(lineOf, end)] === end;
		const line = joined ? numberAt(lineOf, end) : tops.length;
		tops[line] = top;
		let row = top;
		while (row !== end) {
			lineOf[row] = line;
			pieceOf[row] = pieces.length;
			const next = firstParent(row);
			if (next !== NO_ROW && (next !== end || joined)) {
				below[row] = next;
				above[next] = row;
			}
			row = next;
		}
		pieces.push(top);
	};
	let onTrunk = trunk;
	while (onTrunk !== NO_ROW && onTrunk < current) onTrunk = firstParent(onTrunk);
	for (const row of onTrunk === current ? [current, trunk] : [trunk, current]) follow(row, true);
	for (const tip of tips) follow(tip, false);
	for (let row = 0; row < count; row += 1) follow(row, false);
	return { above, below, lineOf, pieceOf, pieces, tops };
}
