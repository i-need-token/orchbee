import type { GraphColumns } from '../model/graph-columns';

/** What the width a graph has leaves room for. */
export interface GraphRoom {
	/** The columns beside the message that show: those left on that have room. */
	readonly columns: GraphColumns;
	/** How many lines run side by side at most. */
	readonly lanes: number;
	/** The width of the lines and the message beside them, in pixels. */
	readonly message: number;
}

/** The columns beside the message, the one that gives way last first, and what each takes with its gap. */
const COLUMNS = [
	{ column: 'date', takes: 112 },
	{ column: 'author', takes: 152 },
	{ column: 'commit', takes: 88 },
] as const;
/**
 * What the lines and the message keep, in pixels, beside the first, the second and the third column
 * that shows. With every column left on, the date so shows from 380, the author from 620 and the
 * commit from 760; with fewer left on, those take the first places, so that a narrow list can still
 * show the one a person wants.
 */
const MESSAGE_KEEPS = [232, 320, 372];
/** What a row's tile stands in from the list's edge, where its lines start. */
const START = 8;
/** What is left free at the end of a row, for its tool and the room around that. */
const END = 28;
/** How much width one line side by side with the others is worth. */
const WIDTH_PER_LANE = 90;
const FEWEST_LANES = 4;
const MOST_LANES = 14;

export function graphRoom(width: number, chosen: GraphColumns): GraphRoom {
	const shown = new Set<keyof GraphColumns>();
	let taken = START + END;
	for (const { column, takes } of COLUMNS) {
		if (!chosen[column]) continue;
		// One without room keeps those after it out as well, so that a wider list only ever adds columns.
		if (width < taken + takes + (MESSAGE_KEEPS[shown.size] ?? 0)) break;
		shown.add(column);
		taken += takes;
	}
	return {
		columns: {
			author: shown.has('author'),
			commit: shown.has('commit'),
			date: shown.has('date'),
		},
		lanes: Math.min(MOST_LANES, Math.max(FEWEST_LANES, Math.round(width / WIDTH_PER_LANE))),
		message: Math.max(0, width - taken),
	};
}
