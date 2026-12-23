import { GRAPH_COLORS, UNCOMMITTED_COLOR, type GraphColor } from './graph-colors';
import { GRAPH_CHUNK, type GraphLayout } from './graph-layout';

/** A row's height, in pixels, which the rows of the list share. */
export const GRAPH_ROW = 26;
/** A column's width, in pixels. */
const GRAPH_COLUMN = 14;
/** The space beside the first and the last column, in pixels. */
const GRAPH_MARGIN = 6;

/** How far a bend runs on in its column before it leaves it, as a part of a row. */
const BEND = 0.62;
/** How far the end of a cut line reaches towards the next row, as a part of a row. */
const CUT_LENGTH = 0.56;
/** Half the width and the height of the arrow of a cut line. */
const ARROW = 3;

/** What a row's mark says of it. */
export type GraphMark = 'commit' | 'head' | 'merge' | 'stash' | 'uncommitted';

interface GraphPath {
	readonly color: GraphColor;
	readonly d: string;
	/** Drawn as dashes, for what no commit holds. */
	readonly dashed: boolean;
}

export interface GraphDot {
	readonly color: GraphColor;
	readonly mark: GraphMark;
	readonly row: number;
	readonly x: number;
	readonly y: number;
}

/** The end of a cut line, which leads to the rows on its other side. */
interface GraphStub {
	/** The arrow's own path. */
	readonly arrow: string;
	readonly color: GraphColor;
	readonly d: string;
	readonly row: number;
	/** Empty for a line into history that is not shown. */
	readonly rows: readonly number[];
	readonly up: boolean;
	/** The middle of its arrow. */
	readonly x: number;
	readonly y: number;
}

/** What is drawn of the rows of one chunk, from its first row's top. */
export interface GraphChunkDrawing {
	readonly dots: readonly GraphDot[];
	readonly paths: readonly GraphPath[];
	readonly stubs: readonly GraphStub[];
}

/** The middle of a column. */
function graphX(column: number): number {
	return GRAPH_MARGIN + GRAPH_COLUMN * (column + 0.5);
}

/** How wide a graph of these columns is. */
export function graphWidth(columns: number): number {
	return 2 * GRAPH_MARGIN + GRAPH_COLUMN * columns;
}

function round(value: number): number {
	return Math.round(value * 100) / 100;
}

function bendPath(fromX: number, fromY: number, toX: number, toY: number): string {
	const reach = (toY - fromY) * BEND;
	return `M${fromX} ${fromY}C${fromX} ${round(fromY + reach)} ${toX} ${round(toY - reach)} ${toX} ${toY}`;
}

/** Draws the lines and commits of one chunk of rows. */
export function drawGraphChunk(
	layout: GraphLayout,
	chunk: number,
	markOf: (row: number) => GraphMark,
): GraphChunkDrawing {
	const { bends, colors, columns, count, ends, runs } = layout;
	const first = chunk * GRAPH_CHUNK;
	const last = Math.min(first + GRAPH_CHUNK, count);
	const y = (row: number): number => (row - first + 0.5) * GRAPH_ROW;
	const lines = new Map<number, string>();
	const draw = (color: number, d: string): void => {
		lines.set(color, (lines.get(color) ?? '') + d);
	};

	// A chunk draws from the middle of its first row to the middle of the next chunk's.
	const { byChunk } = runs;
	for (let at = byChunk.starts[chunk] ?? 0; at < (byChunk.starts[chunk + 1] ?? 0); at += 1) {
		const run = byChunk.items[at] ?? 0;
		const from = Math.max(runs.firsts[run] ?? 0, first);
		const to = Math.min(runs.lasts[run] ?? 0, last);
		if (from >= to) continue;
		draw(runs.colors[run] ?? 0, `M${graphX(runs.columns[run] ?? 0)} ${y(from)}V${y(to)}`);
	}
	const { byRow } = bends;
	const dots: GraphDot[] = [];
	const stubs: GraphStub[] = [];
	for (let row = first; row < last; row += 1) {
		for (let at = byRow.starts[row] ?? 0; at < (byRow.starts[row + 1] ?? 0); at += 1) {
			const bend = byRow.items[at] ?? 0;
			const from = graphX(bends.from[bend] ?? 0);
			const to = graphX(bends.to[bend] ?? 0);
			draw(bends.colors[bend] ?? 0, bendPath(from, y(row), to, y(row + 1)));
		}
		const x = graphX(columns[row] ?? 0);
		dots.push({
			color: GRAPH_COLORS[colors[row] ?? 0] ?? 'current',
			mark: markOf(row),
			row,
			x,
			y: y(row),
		});
		for (const { color, column, rows, up } of ends.get(row) ?? []) {
			const toX = graphX(column);
			const step = up ? -1 : 1;
			const tip = round(y(row) + step * GRAPH_ROW * (toX === x ? CUT_LENGTH : 1));
			const tail = tip - step * ARROW;
			stubs.push({
				arrow: `M${toX - ARROW} ${tail}L${toX} ${tip}L${toX + ARROW} ${tail}`,
				color: GRAPH_COLORS[color] ?? 'current',
				d: toX === x ? `M${x} ${y(row)}V${tip}` : bendPath(x, y(row), toX, tip),
				row,
				rows,
				up,
				x: toX,
				y: tip,
			});
		}
	}
	return {
		dots,
		paths: [...lines].map(([color, d]) => ({
			color: GRAPH_COLORS[color] ?? 'current',
			d,
			dashed: color === UNCOMMITTED_COLOR,
		})),
		stubs,
	};
}
