import type { GraphColumnsShown } from '../components/git-graph-table/components/git-graph-row/GitGraphRow';

/** What the width a graph has leaves room for. */
export interface GraphRoom {
	readonly columns: GraphColumnsShown;
	/** How many lines run side by side at most. */
	readonly lanes: number;
	/** The width of the lines and the message beside them, in pixels. */
	readonly message: number;
}

/** The widths, in pixels, from which each column shows, and what each then takes with its gap. */
const DATE = { from: 380, takes: 112 };
const AUTHOR = { from: 620, takes: 152 };
const COMMIT = { from: 760, takes: 88 };
/** What a row's tile stands in from the list's edge, where its lines start. */
const START = 8;
/** What is left free at the end of a row, for its tool and the room around that. */
const END = 28;
/** How much width one line side by side with the others is worth. */
const WIDTH_PER_LANE = 90;
const FEWEST_LANES = 4;
const MOST_LANES = 14;

export function graphRoom(width: number): GraphRoom {
	const taken = [AUTHOR, COMMIT, DATE]
		.filter(({ from }) => width >= from)
		.reduce((sum, { takes }) => sum + takes, START + END);
	return {
		columns: {
			author: width >= AUTHOR.from,
			commit: width >= COMMIT.from,
			date: width >= DATE.from,
		},
		lanes: Math.min(MOST_LANES, Math.max(FEWEST_LANES, Math.round(width / WIDTH_PER_LANE))),
		message: Math.max(0, width - taken),
	};
}
