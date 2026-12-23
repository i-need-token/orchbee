import { joinsLine, type GraphEdges } from './graph-edges';
import { numberAt, type GraphLines, type LaidRows } from './graph-lines';
import { NO_ROW } from './graph-rows';

/** No lane, or none of its own. */
const NO_LANE = -1;

/** The stretches of rows that lines take a column for, by lane. */
export interface GraphLanes {
	readonly count: number;
	readonly ends: readonly number[];
	/** Whether each holds commits of its line, and is not only a way to one. */
	readonly holds: readonly boolean[];
	/** The line each lane is a piece of, or leads to. */
	readonly lines: readonly number[];
	/** By edge: the lane a merge's line takes to its parent, or its end after it was cut; -1 for none. */
	readonly ofEdge: Int32Array;
	/** By row: the lane its commit is in. */
	readonly ofRow: Int32Array;
	readonly starts: readonly number[];
	/** By parent row: the lane beside its own where the lines cut above it end. */
	readonly upTo: ReadonlyMap<number, number>;
}

interface GraphLanesRequest {
	readonly edges: GraphEdges;
	readonly lines: GraphLines;
	readonly rows: LaidRows;
}

/** Whether only the ends of a merge's edge are drawn: it was cut, or the line it goes along with was. */
export function isMergeCut(
	{ edges, lines, rows }: GraphLanesRequest,
	edge: number,
	parent: number,
): boolean {
	if (edges.cut[edge] === 1) return true;
	if (edges.intoTop[numberAt(lines.lineOf, parent)] === edge) return false;
	if (!joinsLine(lines, edges, edge, parent)) return false;
	const before = numberAt(lines.above, parent);
	return edges.cut[numberAt(rows.parentStarts, before)] === 1;
}

/** Divides the lines of a graph into the pieces that each stay in one column. */
export function graphLanes(request: GraphLanesRequest): GraphLanes {
	const { edges, lines, rows } = request;
	const { count, parents, parentStarts } = rows;
	const { above, below, lineOf, tops } = lines;
	const { children, cut, intoTop } = edges;
	const ends: number[] = [];
	const holds: boolean[] = [];
	const laneLines: number[] = [];
	const starts: number[] = [];
	const ofEdge = new Int32Array(parents.length).fill(NO_LANE);
	const ofRow = new Int32Array(count).fill(NO_LANE);
	const upTo = new Map<number, number>();
	const open = (line: number, start: number, end: number, held = false): number => {
		holds.push(held);
		laneLines.push(line);
		starts.push(Math.max(start, 0));
		ends.push(end);
		return starts.length - 1;
	};

	for (const [line, top] of tops.entries()) {
		const merge = numberAt(intoTop, line);
		let start = top;
		if (merge !== NO_ROW) start = cut[merge] === 1 ? top - 1 : numberAt(children, merge) + 1;
		let lane = open(line, start, top, true);
		for (let row = top; row !== NO_ROW; row = numberAt(below, row)) {
			ofRow[row] = lane;
			const edge = numberAt(parentStarts, row);
			const root = edge === numberAt(parentStarts, row + 1);
			const parent = root ? NO_ROW : numberAt(parents, edge);
			const next = numberAt(below, row);
			if (root) ends[lane] = row;
			else if (parent === NO_ROW || cut[edge] === 1) ends[lane] = row + 1;
			else if (next === NO_ROW) ends[lane] = Math.max(row, parent - 1);
			if (next !== NO_ROW && cut[edge] === 1) lane = open(line, next - 1, next, true);
		}
	}

	for (let row = 0; row < count; row += 1) {
		const first = numberAt(parentStarts, row);
		for (let edge = first; edge < numberAt(parentStarts, row + 1); edge += 1) {
			const parent = numberAt(parents, edge);
			const merges = edge !== first;
			if (parent === NO_ROW) {
				if (merges) ofEdge[edge] = open(numberAt(lineOf, row), row + 1, row + 1);
				continue;
			}
			const line = numberAt(lineOf, parent);
			const isCut = merges ? isMergeCut(request, edge, parent) : cut[edge] === 1;
			if (merges) {
				if (isCut) ofEdge[edge] = open(line, row + 1, row + 1);
				else if (
					parent - row > 1 &&
					intoTop[line] !== edge &&
					!joinsLine(lines, edges, edge, parent)
				) {
					ofEdge[edge] = open(line, row + 1, parent - 1);
				}
			}
			if (!isCut || upTo.has(parent)) continue;
			// The parent's own line may end in the same way above it, and then stands for all of them.
			const before = numberAt(above, parent);
			const into = numberAt(intoTop, line);
			const endsAbove =
				before === NO_ROW
					? into !== NO_ROW && cut[into] === 1
					: cut[numberAt(parentStarts, before)] === 1;
			upTo.set(parent, endsAbove ? numberAt(ofRow, parent) : open(line, parent - 1, parent - 1));
		}
	}
	return { count: starts.length, ends, holds, lines: laneLines, ofEdge, ofRow, starts, upTo };
}
