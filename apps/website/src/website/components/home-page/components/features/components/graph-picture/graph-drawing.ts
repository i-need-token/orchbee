import { COMMITS, type GraphBranch } from './graph-history';

// The product's own measures (apps/web/src/git-graph/graph/graph-drawing.ts), in pixels.
const ROW = 24;
const COLUMN = 14;
const MARGIN = 4;
const BEND = 0.62;

// The column the product lays each branch out in.
const COLUMNS: Readonly<Record<GraphBranch, number>> = {
	main: 0,
	passkeys: 1,
	totals: 2,
	search: 3,
	docs: 1,
	wishes: 1,
};

export const LINES_WIDTH = 2 * MARGIN + COLUMN * 4;
export const LINES_HEIGHT = ROW * COMMITS.length;

const ROWS = new Map(COMMITS.map(({ id }, row) => [id, row]));

function x(branch: GraphBranch): number {
	return MARGIN + COLUMN * (COLUMNS[branch] + 0.5);
}

function y(row: number): number {
	return (row + 0.5) * ROW;
}

/** A line from one row to the next that changes its column. */
function bend(from: GraphBranch, row: number, to: GraphBranch): string {
	const reach = ROW * BEND;
	return `M${String(x(from))} ${String(y(row))}C${String(x(from))} ${String(y(row) + reach)} ${String(x(to))} ${String(y(row + 1) - reach)} ${String(x(to))} ${String(y(row + 1))}`;
}

interface GraphLine {
	readonly path: string;
	readonly branch: GraphBranch;
	/** The first and the last row it passes in its own column. */
	readonly from: number;
	readonly until: number;
}

/** The lines from each commit to those before it: down its own column, with a bend where it leaves for
 * another branch's commit; from a merge first with a bend into the column of the branch it brings in. */
export const LINES: readonly GraphLine[] = COMMITS.flatMap(({ branch, parents }, row) =>
	parents.flatMap((parent, place) => {
		const end = ROWS.get(parent);
		const older = end === undefined ? undefined : COMMITS[end];
		if (end === undefined || older === undefined) return [];
		const joined = place > 0;
		const own = joined ? older.branch : branch;
		const from = joined ? row + 1 : row;
		const until = own === older.branch ? end : end - 1;
		const path = [
			...(joined ? [bend(branch, row, own)] : []),
			...(until > from ? [`M${String(x(own))} ${String(y(from))}V${String(y(until))}`] : []),
			...(own === older.branch ? [] : [bend(own, until, older.branch)]),
		].join('');
		return [{ path, branch: own, from, until }];
	}),
);

/** The room around a commit's mark where the lines stop: the newest one's is the widest, a merge's next. */
function clearAround(row: number, merge: boolean): number {
	if (row === 0) return 8;
	return merge ? 7 : 6;
}

/** Each commit's place on its line. */
export const DOTS = COMMITS.map(({ id, branch, merge = false }, row) => ({
	id,
	x: x(branch),
	y: y(row),
	branch,
	merge,
	clear: clearAround(row, merge),
}));

/** How many columns of lines the text of a row stands beside, two at least. */
export function lanesAt(row: number): number {
	const columns = LINES.filter(({ from, until }) => from <= row && row <= until).map(
		({ branch }) => COLUMNS[branch] + 1,
	);
	return Math.max(2, ...columns);
}
