import { COMMITS, type GraphBranch } from './graph-history';

// The product's own measures (apps/web/src/git-graph/graph/graph-drawing.ts), in pixels.
const ROW = 26;
const COLUMN = 14;
const MARGIN = 6;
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
	/** The row of the commit it starts from, which it comes with. */
	readonly row: number;
}

/** The lines from each commit to those before it: down its own column, with a bend where it leaves for
 * another branch's commit; from a merge first with a bend into the column of the branch it brings in. */
export function lines(): readonly GraphLine[] {
	return COMMITS.flatMap(({ branch, parents }, row) =>
		parents.flatMap((parent, place) => {
			const end = ROWS.get(parent);
			const from = end === undefined ? undefined : COMMITS[end];
			if (end === undefined || from === undefined) return [];
			const joined = place > 0;
			const own = joined ? from.branch : branch;
			const start = joined ? row + 1 : row;
			const straight = own === from.branch ? end : end - 1;
			const path = [
				...(joined ? [bend(branch, row, own)] : []),
				...(straight > start
					? [`M${String(x(own))} ${String(y(start))}V${String(y(straight))}`]
					: []),
				...(own === from.branch ? [] : [bend(own, straight, from.branch)]),
			].join('');
			return [{ path, branch: own, row }];
		}),
	);
}

/** Each commit's place on its line. */
export function dots(): readonly {
	readonly id: string;
	readonly x: number;
	readonly y: number;
	readonly branch: GraphBranch;
	readonly merge: boolean;
}[] {
	return COMMITS.map(({ id, branch, merge = false }, row) => ({
		id,
		x: x(branch),
		y: y(row),
		branch,
		merge,
	}));
}
