import { pieceColors } from './graph-colors';
import { graphColumns } from './graphColumns';
import { graphEdges } from './graph-edges';
import { graphLanes, isMergeCut } from './graph-lanes';
import { followLines, numberAt, type LaidRows } from './graph-lines';
import { NO_ROW } from './graph-rows';

/** How many rows are drawn at once. */
export const GRAPH_CHUNK = 64;

/** The rows that decide where the text beside the lines starts, and how many of them it has room for. */
const USUAL_ROWS = 500;
const USUAL_PART = 0.85;

interface GraphLayoutRequest {
	/** Whether a row keeps to itself, as a stash does beside the commit it was made on. */
	readonly apart: (row: number) => boolean;
	/** A number that stays with a line, by its top row, for its color to stay as well. */
	readonly colorKey: (top: number) => number;
	/** A row of the branch checked out; -1 for none. */
	readonly current: number;
	/** How many lines may run side by side before the longest ones are cut. */
	readonly lanes: number;
	readonly rows: LaidRows;
	/** The tips of other branches whose lines stay whole before those of the rest, best first. */
	readonly tips: readonly number[];
	/** The top row of the repository's main branch, whose line keeps the first column; -1 for none. */
	readonly trunk: number;
	/** The row of the uncommitted changes; -1 for none. */
	readonly uncommitted: number;
	/** The tip of the remote branch that the one checked out follows; -1 for none. */
	readonly upstream: number;
}

/** Things by the rows, or chunks of rows, they are in. */
interface Placed {
	readonly items: Int32Array;
	/** Where the ones of each place start in `items`; one longer than there are places. */
	readonly starts: Int32Array;
}

/** Lines straight down a column, from the middle of one row to the middle of another. */
interface GraphRuns {
	readonly byChunk: Placed;
	readonly colors: readonly number[];
	readonly columns: readonly number[];
	readonly firsts: readonly number[];
	readonly lasts: readonly number[];
}

/** Lines from the middle of a row in one column to the middle of the next row in another. */
interface GraphBends {
	readonly byRow: Placed;
	readonly colors: readonly number[];
	readonly from: readonly number[];
	readonly to: readonly number[];
}

/** The end of a line that is not drawn any further, beside the row it belongs to. */
interface GraphEnd {
	readonly color: number;
	/** The column it points up or down in, a row away. */
	readonly column: number;
	/** The rows on the other side of what is not drawn; none for history that is not shown. */
	readonly rows: readonly number[];
	readonly up: boolean;
}

export interface GraphLayout {
	readonly bends: GraphBends;
	/** By row. */
	readonly colors: Uint8Array;
	/** By row. */
	readonly columns: Uint16Array;
	readonly count: number;
	/** The ends of cut lines, by the row they belong to. */
	readonly ends: ReadonlyMap<number, readonly GraphEnd[]>;
	readonly runs: GraphRuns;
	/** How many columns most rows take, by which their text lines up. */
	readonly usualWidth: number;
	/** How many columns the lines take. */
	readonly width: number;
	/** How many columns the lines beside each row take. */
	readonly widths: Uint16Array;
}

/** Sorts things by place, given each one's first and last place. */
function placed(places: number, firsts: readonly number[], lasts: readonly number[]): Placed {
	const starts = new Int32Array(places + 1);
	for (const [item, first] of firsts.entries()) {
		for (let place = first; place <= (lasts[item] ?? first); place += 1) {
			starts[place + 1] = (starts[place + 1] ?? 0) + 1;
		}
	}
	for (let place = 1; place <= places; place += 1) {
		starts[place] = (starts[place] ?? 0) + (starts[place - 1] ?? 0);
	}
	const items = new Int32Array(starts[places] ?? 0);
	const next = starts.slice();
	for (const [item, first] of firsts.entries()) {
		for (let place = first; place <= (lasts[item] ?? first); place += 1) {
			const at = next[place] ?? 0;
			items[at] = item;
			next[place] = at + 1;
		}
	}
	return { items, starts };
}

/** How many columns are enough for most of the first rows, which are the ones looked at most. */
function usualWidth(widths: Uint16Array): number {
	const first = widths.slice(0, USUAL_ROWS).sort();
	return first[Math.floor((first.length - 1) * USUAL_PART)] ?? 1;
}

/**
 * Lays a graph out: each branch as one line that keeps its column and color, bending only where it
 * leaves a commit or meets one, with the ends of the lines that were cut to keep the graph narrow.
 */
export function layGraph({
	apart,
	colorKey,
	current,
	lanes: most,
	rows,
	tips,
	trunk,
	uncommitted,
	upstream,
}: GraphLayoutRequest): GraphLayout {
	const { count, parents, parentStarts } = rows;
	const lines = followLines(rows, { apart, current, tips: [upstream, ...tips], trunk });
	const { below, lineOf, pieceOf } = lines;
	const trunkLine = trunk < 0 ? NO_ROW : numberAt(lineOf, trunk);
	const currentLine = current < 0 ? NO_ROW : numberAt(lineOf, current);
	const edges = graphEdges({ lanes: most, lines, rows, trunk: trunkLine });
	const lanes = graphLanes({ edges, lines, rows });
	const { columns: laneColumns, width } = graphColumns({
		current: currentLine,
		lanes,
		rows: count,
		trunk: trunkLine === NO_ROW ? currentLine : trunkLine,
	});
	const laneColumn = (lane: number): number => laneColumns[lane] ?? 0;
	const columns = new Uint16Array(count);
	for (let row = 0; row < count; row += 1) columns[row] = laneColumn(numberAt(lanes.ofRow, row));
	const colorOf = pieceColors({
		colorKey,
		colored: { current, trunk, uncommitted, upstream },
		columns,
		edges,
		lines,
		rows,
	});
	const colors = Uint8Array.from(pieceOf, (piece) => colorOf[piece] ?? 0);
	const colorAt = (row: number): number => colors[row] ?? 0;

	const widths = new Uint16Array(count).fill(1);
	const reach = (row: number, column: number): void => {
		if (row >= 0 && row < count) widths[row] = Math.max(widths[row] ?? 1, column + 1);
	};

	const bends: { colors: number[]; from: number[]; rows: number[]; to: number[] } = {
		colors: [],
		from: [],
		rows: [],
		to: [],
	};
	const bend = (row: number, from: number, to: number, color: number): void => {
		bends.colors.push(color);
		bends.from.push(from);
		bends.rows.push(row);
		bends.to.push(to);
		reach(row, Math.max(from, Math.ceil((from + to) / 2)));
		reach(row + 1, Math.max(to, Math.ceil((from + to) / 2)));
	};
	const runs: { colors: number[]; columns: number[]; firsts: number[]; lasts: number[] } = {
		colors: [],
		columns: [],
		firsts: [],
		lasts: [],
	};
	const run = (column: number, first: number, last: number, color: number): void => {
		if (last <= first) return;
		runs.colors.push(color);
		runs.columns.push(column);
		runs.firsts.push(first);
		runs.lasts.push(last);
		for (let row = first; row <= last; row += 1) reach(row, column);
	};
	const ends = new Map<number, GraphEnd[]>();
	const end = (row: number, piece: GraphEnd): void => {
		const others = ends.get(row);
		if (others === undefined) ends.set(row, [piece]);
		else others.push(piece);
		reach(piece.up ? row - 1 : row + 1, piece.column);
	};
	/** The rows whose lines were cut on their way to a row. */
	const cutAbove = new Map<number, number[]>();
	const cutTo = (row: number, column: number, color: number, parent: number): void => {
		end(row, { color, column, rows: [parent], up: false });
		const others = cutAbove.get(parent);
		if (others === undefined) cutAbove.set(parent, [row]);
		else others.push(row);
	};

	/**
	 * The rows each lane's line is drawn from and to in one color, which is one line however many commits
	 * it has; the rows come from top to bottom, so another color goes on where the last one ended.
	 */
	const laneColor = new Uint8Array(lanes.count);
	const laneFirst = new Int32Array(lanes.count).fill(count);
	const laneLast = new Int32Array(lanes.count).fill(NO_ROW);
	const finish = (lane: number): void => {
		run(
			laneColumn(lane),
			numberAt(laneFirst, lane),
			numberAt(laneLast, lane),
			laneColor[lane] ?? 0,
		);
	};
	const extend = (lane: number, first: number, last: number, color: number): void => {
		if (laneColor[lane] !== color) {
			finish(lane);
			laneColor[lane] = color;
			laneFirst[lane] = count;
			laneLast[lane] = NO_ROW;
		}
		laneFirst[lane] = Math.min(numberAt(laneFirst, lane), first);
		laneLast[lane] = Math.max(numberAt(laneLast, lane), last);
	};
	for (let row = 0; row < count; row += 1) {
		const column = columns[row] ?? 0;
		const color = colorAt(row);
		reach(row, column);
		const first = numberAt(parentStarts, row);
		for (let edge = first; edge < numberAt(parentStarts, row + 1); edge += 1) {
			const parent = numberAt(parents, edge);
			const parentColumn = parent === NO_ROW ? 0 : (columns[parent] ?? 0);
			if (edge === first) {
				if (parent === NO_ROW) end(row, { color, column, rows: [], up: false });
				else if (edges.cut[edge] === 1) cutTo(row, column, color, parent);
				else {
					const goesOn = numberAt(below, row) === parent;
					const last = goesOn ? parent : parent - 1;
					extend(numberAt(lanes.ofRow, row), row, last, color);
					if (!goesOn) bend(last, column, parentColumn, color);
				}
				continue;
			}
			const lane = numberAt(lanes.ofEdge, edge);
			if (parent === NO_ROW) {
				end(row, { color, column: laneColumn(lane), rows: [], up: false });
				continue;
			}
			const merged = colorAt(parent);
			if (isMergeCut({ edges, lines, rows }, edge, parent)) {
				cutTo(row, laneColumn(lane), merged, parent);
			} else if (lane === -1) {
				bend(row, column, parentColumn, merged);
				if (numberAt(edges.intoTop, numberAt(lineOf, parent)) === edge) {
					extend(numberAt(lanes.ofRow, parent), row + 1, parent, merged);
				}
			} else {
				bend(row, column, laneColumn(lane), merged);
				extend(lane, row + 1, parent - 1, merged);
				bend(parent - 1, laneColumn(lane), parentColumn, merged);
			}
		}
	}
	for (let lane = 0; lane < lanes.count; lane += 1) finish(lane);
	for (const [row, above] of cutAbove) {
		const [only] = above;
		const color = colorAt(above.length === 1 && only !== undefined ? only : row);
		end(row, { color, column: laneColumn(lanes.upTo.get(row) ?? 0), rows: above, up: true });
	}
	const chunkOf = (row: number): number => Math.floor(row / GRAPH_CHUNK);
	return {
		bends: { ...bends, byRow: placed(count, bends.rows, bends.rows) },
		colors,
		columns,
		count,
		ends,
		runs: {
			...runs,
			byChunk: placed(chunkOf(count) + 1, runs.firsts.map(chunkOf), runs.lasts.map(chunkOf)),
		},
		usualWidth: usualWidth(widths),
		width: Math.max(width, 1),
		widths,
	};
}
