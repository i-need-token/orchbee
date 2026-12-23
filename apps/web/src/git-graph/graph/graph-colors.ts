import type { GraphEdges } from './graph-edges';
import { numberAt, type GraphLines, type LaidRows } from './graph-lines';
import { NO_ROW } from './graph-rows';

/** The colors of a graph's lines, by the number a layout gives them. */
export const GRAPH_COLORS = [
	'current',
	'base',
	'lane-1',
	'lane-2',
	'lane-3',
	'lane-4',
	'lane-5',
	'remote',
	'uncommitted',
] as const;

export type GraphColor = (typeof GRAPH_COLORS)[number];

/** The line of the branch checked out, wherever else it runs. */
const CURRENT_COLOR = 0;
/** The line of the repository's main branch, while another one is checked out. */
const TRUNK_COLOR = 1;
/** The first color any other line may have. */
const FIRST_LINE_COLOR = 2;
/** How many colors any other line may have. */
const LINE_COLORS = 5;
/** What the remote branch has that the branch checked out follows. */
const UPSTREAM_COLOR = 7;
/** The way from the uncommitted changes to the commit they are on. */
export const UNCOMMITTED_COLOR = 8;

/** The rows whose pieces of lines have a color of their own; -1 for a missing one. */
interface GraphColoredRows {
	readonly current: number;
	readonly trunk: number;
	readonly uncommitted: number;
	/** The tip of the remote branch that the one checked out follows. */
	readonly upstream: number;
}

interface PieceColorsRequest {
	/** A number that stays with a piece, by its top row, for its color to stay as well. */
	readonly colorKey: (top: number) => number;
	readonly colored: GraphColoredRows;
	/** Each row's column. */
	readonly columns: Uint16Array;
	readonly edges: GraphEdges;
	readonly lines: GraphLines;
	readonly rows: LaidRows;
}

/** The color a key gives, or the next one after it that is not taken; null where all are. */
function freeColor(key: number, isTaken: (color: number) => boolean): number | null {
	for (let step = 0; step < LINE_COLORS; step += 1) {
		const color = FIRST_LINE_COLOR + ((key + step) % LINE_COLORS);
		if (!isTaken(color)) return color;
	}
	return null;
}

/**
 * Colors the pieces of a graph's lines from the top down: each branch has its own color, which it keeps
 * while others come and go, unless one beside it, above it or merged from it has the same, or, while
 * there are colors left, the one after next.
 */
export function pieceColors({
	colorKey,
	colored,
	columns,
	edges,
	lines: { below, lineOf, pieceOf, pieces },
	rows: { parents, parentStarts },
}: PieceColorsRequest): Uint8Array {
	const colors = new Uint8Array(pieces.length).fill(UNCOMMITTED_COLOR);
	const fixed = new Map<number, number>();
	const fix = (row: number, color: number): void => {
		const piece = row < 0 ? NO_ROW : numberAt(pieceOf, row);
		if (piece !== NO_ROW && !fixed.has(piece)) fixed.set(piece, color);
	};
	fix(colored.uncommitted, UNCOMMITTED_COLOR);
	fix(colored.current, CURRENT_COLOR);
	fix(colored.trunk, TRUNK_COLOR);
	// A remote branch behind the one checked out is a part of its line, and has no piece.
	if (pieces.includes(colored.upstream)) fix(colored.upstream, UPSTREAM_COLOR);

	/** The piece that started last in each column, and the row it leads to. */
	const latest: { readonly end: number; readonly piece: number }[] = [];
	const order = pieces
		.map((top, piece) => ({ piece, top }))
		.sort((one, other) => one.top - other.top);
	for (const { piece, top } of order) {
		const column = columns[top] ?? 0;
		let last = top;
		while (numberAt(below, last) !== NO_ROW && numberAt(pieceOf, numberAt(below, last)) === piece) {
			last = numberAt(below, last);
		}
		const start = numberAt(parentStarts, last);
		const parent = start < numberAt(parentStarts, last + 1) ? numberAt(parents, start) : last;
		const known = fixed.get(piece);
		if (known === undefined) {
			const taken = new Set<number>();
			const near = new Set<number>();
			for (let distance = -2; distance <= 2; distance += 1) {
				const other = latest[column + distance];
				if (other === undefined || other.end + 2 < top) continue;
				(Math.abs(distance) === 2 ? near : taken).add(colors[other.piece] ?? 0);
			}
			const merge = numberAt(edges.intoTop, numberAt(lineOf, top));
			if (merge !== NO_ROW)
				taken.add(colors[numberAt(pieceOf, numberAt(edges.children, merge))] ?? 0);
			const key = colorKey(top);
			colors[piece] =
				freeColor(key, (color) => taken.has(color) || near.has(color)) ??
				freeColor(key, (color) => taken.has(color)) ??
				FIRST_LINE_COLOR + (key % LINE_COLORS);
		} else colors[piece] = known;
		latest[column] = { end: parent === NO_ROW ? last : parent, piece };
	}
	return colors;
}
