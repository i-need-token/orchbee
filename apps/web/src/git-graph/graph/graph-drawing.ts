import { GRAPH_COLORS, UNCOMMITTED_COLOR, type GraphColor } from './graph-colors';
import { GRAPH_CHUNK, type GraphLayout } from './graph-layout';
import { GRAPH_ROW, type GraphRowPlaces } from './graph-row-places';

/** A column's width, in pixels. */
const GRAPH_COLUMN = 14;
/**
 * The space beside the first and the last column, in pixels. With it a single line stands in the
 * middle of 22 pixels, as a list's chevron does, so a message beside it starts where a list's
 * names do.
 */
const GRAPH_MARGIN = 4;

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

/** Draws the lines and commits of one chunk of rows, each commit on the first line of its row. */
export function drawGraphChunk(
	layout: GraphLayout,
	places: GraphRowPlaces,
	chunk: number,
	markOf: (row: number) => GraphMark,
): GraphChunkDrawing {
	const { bends, colors, columns, count, ends, runs } = layout;
	const first = chunk * GRAPH_CHUNK;
	const last = Math.min(first + GRAPH_CHUNK, count);
	const y = (row: number): number => places.top(row) - places.top(first) + GRAPH_ROW / 2;
	/** From a commit to the next row: straight down past the lines its labels add, then over. */
	const bendDown = (row: number, from: number, to: number): string => {
		const turn = y(row + 1) - GRAPH_ROW;
		const straight = turn > y(row) ? `M${from} ${y(row)}V${turn}` : '';
		return straight + bendPath(from, turn, to, y(row + 1));
	};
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
			draw(bends.colors[bend] ?? 0, bendDown(row, from, to));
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
			const beside = up ? y(row) - GRAPH_ROW : y(row + 1);
			const tip = toX === x ? round(y(row) + step * GRAPH_ROW * CUT_LENGTH) : beside;
			const tail = tip - step * ARROW;
			const bend = up ? bendPath(x, y(row), toX, tip) : bendDown(row, x, toX);
			stubs.push({
				arrow: `M${toX - ARROW} ${tail}L${toX} ${tip}L${toX + ARROW} ${tail}`,
				color: GRAPH_COLORS[color] ?? 'current',
				d: toX === x ? `M${x} ${y(row)}V${tip}` : bend,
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
