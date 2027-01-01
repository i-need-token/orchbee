import { TerminalCellWidthCode } from '@orchbee/terminal-protocol';

/** What the pixels of one row are painted from, apart from its place and whatever lies over it. */
export interface CanvasRowContent {
	readonly backgroundColors: Uint32Array;
	readonly foregroundColors: Uint32Array;
	readonly styleFlags: Uint16Array;
	readonly underlineColors: Uint32Array;
	readonly underlineKinds: Uint8Array;
	readonly widths: Uint8Array;
	grapheme(column: number): string;
}

/** Rows from `start` up to, and without, `end`. */
export interface CanvasRowBand {
	readonly end: number;
	readonly start: number;
}

export interface CanvasPaintPlan {
	/** The rows to paint anew, from top to bottom and apart from each other. */
	readonly bands: readonly CanvasRowBand[];
	/** How many rows the whole picture first moves down; negative where it moves up. */
	readonly shift: number;
}

/** Changed rows below which looking for a moved picture costs more than it saves. */
const FEW_ROWS = 4;

/** A key that two rows share only where they are painted alike. */
export function canvasRowKey(row: CanvasRowContent, columns: number): string {
	let key = '';
	for (let column = 0; column < columns; column++) {
		if (column === 0 || !paintedInOneStyle(row, column - 1, column)) {
			key += `\u0000${row.foregroundColors[column]} ${row.backgroundColors[column]} ${row.styleFlags[column]} ${row.underlineKinds[column]} ${row.underlineColors[column]}\u0000`;
		}
		const width = row.widths[column];
		if (width !== TerminalCellWidthCode.narrow) key += `\u0001${width}`;
		const text = row.grapheme(column);
		key += text.length === 1 ? text : `\u0002${text}\u0002`;
	}
	return key;
}

/**
 * Plans a frame on a canvas that still shows the last one. `painted` and `next` hold a key for each
 * row, null for one that has to be painted whatever it shows; `canShift` tells whether the picture
 * can move by so many rows without blurring.
 *
 * Ink may reach one row beyond its own, so a changed row takes its neighbours along, and whoever
 * paints a band draws one more row on each side, cut off at the band.
 */
export function planCanvasPaint(
	painted: readonly (string | null)[],
	next: readonly (string | null)[],
	canShift: (rows: number) => boolean,
): CanvasPaintPlan {
	const changed = changedRows(painted, next, 0);
	const shift = changed.length > FEW_ROWS ? likeliestShift(painted, next) : 0;
	if (shift !== 0 && canShift(shift)) {
		const changedWhenMoved = changedRows(painted, next, shift);
		if (changedWhenMoved.length < changed.length) {
			return { bands: bandsAround(changedWhenMoved, next.length), shift };
		}
	}
	return { bands: bandsAround(changed, next.length), shift: 0 };
}

function paintedInOneStyle(row: CanvasRowContent, left: number, right: number): boolean {
	return (
		row.foregroundColors[left] === row.foregroundColors[right] &&
		row.backgroundColors[left] === row.backgroundColors[right] &&
		row.styleFlags[left] === row.styleFlags[right] &&
		row.underlineKinds[left] === row.underlineKinds[right] &&
		row.underlineColors[left] === row.underlineColors[right]
	);
}

/** The rows of `next` that `painted`, moved by `shift`, does not show. */
function changedRows(
	painted: readonly (string | null)[],
	next: readonly (string | null)[],
	shift: number,
): readonly number[] {
	const changed: number[] = [];
	for (const [row, key] of next.entries()) {
		// The first and the last row may hold ink of a neighbour that moved out of the picture.
		const atEdge = shift !== 0 && (row === 0 || row === next.length - 1);
		if (atEdge || key === null || key !== painted[row - shift]) changed.push(row);
	}
	return changed;
}

/** The shift most rows agree on. One that shows twice, as an empty one does, tells nothing. */
function likeliestShift(
	painted: readonly (string | null)[],
	next: readonly (string | null)[],
): number {
	const places = new Map<string, number | null>();
	for (const [row, key] of painted.entries()) {
		if (key !== null) places.set(key, places.has(key) ? null : row);
	}
	const votes = new Map<number, number>();
	let likeliest = 0;
	for (const [row, key] of next.entries()) {
		const place = key === null ? undefined : places.get(key);
		if (place === undefined || place === null) continue;
		const shift = row - place;
		votes.set(shift, (votes.get(shift) ?? 0) + 1);
		if ((votes.get(shift) ?? 0) > (votes.get(likeliest) ?? 0)) likeliest = shift;
	}
	return likeliest;
}

function bandsAround(changed: readonly number[], rows: number): readonly CanvasRowBand[] {
	const bands: CanvasRowBand[] = [];
	for (const row of changed) {
		const start = Math.max(0, row - 1);
		const end = Math.min(rows, row + 2);
		const last = bands.at(-1);
		// Two bands one row apart would both draw the row between them.
		if (last !== undefined && start <= last.end + 1) bands[bands.length - 1] = { ...last, end };
		else bands.push({ end, start });
	}
	return bands;
}
