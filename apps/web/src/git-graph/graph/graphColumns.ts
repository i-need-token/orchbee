import type { GraphLanes } from './graph-lanes';
import { NO_ROW } from './graph-rows';

/** Where the lanes run. */
interface GraphColumns {
	/** By lane. */
	readonly columns: Int32Array;
	/** How many columns the lanes take. */
	readonly width: number;
}

interface GraphColumnsRequest {
	/** The line of the branch checked out; -1 for none. */
	readonly current: number;
	readonly lanes: GraphLanes;
	readonly rows: number;
	/** The line that keeps the first column; -1 for none. */
	readonly trunk: number;
}

/** A column a line keeps to itself from its first row to its last. */
interface KeptColumn {
	first: number;
	last: number;
	readonly line: number;
}

/** The lanes from the first row they are in to the last. */
function inOrder({ count, starts }: GraphLanes, rows: number): Int32Array {
	const places = new Int32Array(rows + 2);
	for (const start of starts) places[start + 1] = (places[start + 1] ?? 0) + 1;
	for (let row = 1; row < places.length; row += 1) {
		places[row] = (places[row] ?? 0) + (places[row - 1] ?? 0);
	}
	const order = new Int32Array(count);
	for (let lane = 0; lane < count; lane += 1) {
		const start = starts[lane] ?? 0;
		const place = places[start] ?? 0;
		order[place] = lane;
		places[start] = place + 1;
	}
	return order;
}

/**
 * Gives each lane a column for all of its rows, so that a line runs straight down: the trunk the first
 * one, the branch checked out the next, and any other the leftmost one that is free. A row stays empty
 * between two lines of a column, which would otherwise look like one.
 */
export function graphColumns({ current, lanes, rows, trunk }: GraphColumnsRequest): GraphColumns {
	const { ends, holds, starts } = lanes;
	const columns = new Int32Array(lanes.count);
	const kept: KeptColumn[] = [...new Set([trunk, current])]
		.filter((line) => line !== NO_ROW)
		.map((line) => ({ first: Number.POSITIVE_INFINITY, last: NO_ROW, line }));
	for (let lane = 0; lane < lanes.count; lane += 1) {
		const keeper = kept.find(({ line }) => line === lanes.lines[lane]);
		if (keeper === undefined || holds[lane] !== true) continue;
		keeper.first = Math.min(keeper.first, starts[lane] ?? 0);
		keeper.last = Math.max(keeper.last, ends[lane] ?? 0);
	}
	/** The row each column is taken to. */
	const taken: number[] = [];
	const isFree = (column: number, start: number, end: number): boolean => {
		if ((taken[column] ?? Number.NEGATIVE_INFINITY) + 1 >= start) return false;
		const keeper = kept[column];
		return keeper === undefined || start > keeper.last + 1 || end < keeper.first - 1;
	};
	for (const lane of inOrder(lanes, rows)) {
		const line = lanes.lines[lane] ?? 0;
		const start = starts[lane] ?? 0;
		const end = ends[lane] ?? 0;
		let column = holds[lane] === true ? kept.findIndex((keeper) => keeper.line === line) : -1;
		if (column === -1) {
			column = 0;
			while (!isFree(column, start, end)) column += 1;
		}
		columns[lane] = column;
		taken[column] = end;
	}
	return { columns, width: taken.length };
}
