import { numberAt, type GraphLines, type LaidRows } from './graph-lines';
import { NO_ROW } from './graph-rows';
import { RangeMaximum } from './RangeMaximum';

/** Lines over fewer rows than this are never cut. */
const SHORTEST_CUT = 8;

/** The way from each commit to each of its parents, by the parent's place in `parents`. */
export interface GraphEdges {
	/** The row each one starts in. */
	readonly children: Int32Array;
	/** 1 for each that is cut: only its two ends are drawn. */
	readonly cut: Uint8Array;
	/** By line: the edge from the nearest merge of its top, which the line goes up to; -1 for none. */
	readonly intoTop: Int32Array;
}

interface GraphEdgesRequest {
	/** How many lines may run side by side before the longest ones are cut. */
	readonly lanes: number;
	readonly lines: GraphLines;
	readonly rows: LaidRows;
	/** The line that is never cut; -1 for none. */
	readonly trunk: number;
}

/**
 * Whether a merge's edge meets the line of its parent before any other commit of it, so that it goes
 * along with that line instead of beside it.
 */
export function joinsLine(
	{ above }: GraphLines,
	{ children }: Pick<GraphEdges, 'children'>,
	edge: number,
	parent: number,
): boolean {
	const before = numberAt(above, parent);
	return before !== NO_ROW && before < numberAt(children, edge);
}

/**
 * Finds how the commits of a graph lead to their parents, and cuts the longest lines where more than
 * `lanes` would run side by side: a branch left behind long ago would otherwise take a column of its
 * own down to the commit it was made from.
 */
export function graphEdges({ lanes, lines, rows, trunk }: GraphEdgesRequest): GraphEdges {
	const { count, parents, parentStarts } = rows;
	const { above, below, lineOf, tops } = lines;
	const children = new Int32Array(parents.length);
	const intoTop = new Int32Array(tops.length).fill(NO_ROW);
	for (let row = 0; row < count; row += 1) {
		const start = numberAt(parentStarts, row);
		const end = numberAt(parentStarts, row + 1);
		for (let edge = start; edge < end; edge += 1) {
			children[edge] = row;
			const parent = numberAt(parents, edge);
			if (edge === start || parent === NO_ROW || numberAt(above, parent) !== NO_ROW) continue;
			intoTop[numberAt(lineOf, parent)] = edge;
		}
	}

	const cut = new Uint8Array(parents.length);
	const edges: GraphEdges = { children, cut, intoTop };
	// How many lines cross each row, as steps from the row before it at first.
	const crowd = new Int32Array(count + 1);
	const cross = (first: number, last: number): void => {
		if (first > last) return;
		crowd[first] = (crowd[first] ?? 0) + 1;
		crowd[last + 1] = (crowd[last + 1] ?? 0) - 1;
	};
	const long: number[] = [];
	for (let row = 0; row < count; row += 1) {
		cross(row, row);
		const start = numberAt(parentStarts, row);
		for (let edge = start; edge < numberAt(parentStarts, row + 1); edge += 1) {
			const parent = numberAt(parents, edge);
			if (parent === NO_ROW) continue;
			const line = numberAt(lineOf, parent);
			const own = edge === start ? numberAt(below, row) === parent : intoTop[line] === edge;
			if (edge !== start && !own && joinsLine(lines, edges, edge, parent)) continue;
			cross(row + 1, parent - 1);
			if (parent - row > SHORTEST_CUT && !(own && line === trunk)) long.push(edge);
		}
	}
	let most = 0;
	for (let row = 1; row < count; row += 1) {
		crowd[row] = (crowd[row] ?? 0) + (crowd[row - 1] ?? 0);
		most = Math.max(most, crowd[row] ?? 0);
	}
	if (most <= lanes) return edges;

	const lengthOf = (edge: number): number => numberAt(parents, edge) - numberAt(children, edge);
	long.sort((one, other) => lengthOf(other) - lengthOf(one) || one - other);
	const crowded = new RangeMaximum(crowd);
	const ended = new Set<number>();
	for (const edge of long) {
		const first = numberAt(children, edge) + 1;
		const parent = numberAt(parents, edge);
		const last = parent - 1;
		if (crowded.largest(first, last) <= lanes) continue;
		cut[edge] = 1;
		// Its two ends still take a row each, the lower one for every line cut above the same commit.
		crowded.add(first + 1, ended.has(parent) ? last : last - 1, -1);
		ended.add(parent);
	}
	return edges;
}
