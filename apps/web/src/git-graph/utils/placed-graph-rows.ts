import { graphWidth } from '../graph/graph-drawing';
import { GraphRowPlaces } from '../graph/graph-row-places';
import { NO_ROW } from '../graph/graph-rows';
import { rowOfKey } from '../model/graph-row-keys';
import type { ShownHistory } from '../model/shown-history';
import { layLabels, type LaidLabels } from './label-lines';

/** Where the rows of a history stand, and how the labels are laid out that decide it. */
export interface PlacedGraphRows {
	/** By row, for those that have labels. */
	readonly labels: ReadonlyMap<number, LaidLabels>;
	readonly places: GraphRowPlaces;
}

interface GraphRowsRequest {
	readonly history: ShownHistory;
	/** What a row that shows very many labels because someone asked offers, to show a few again. */
	readonly less: string;
	/** The width of a row's lines and its message, in pixels; 0 before it is known. */
	readonly room: number;
	/** How wide a text is in a label's font, in pixels; null before it is known. */
	readonly textWidth: ((text: string) => number) | null;
	/** The commits whose labels someone asked for in full. */
	readonly unfolded: ReadonlySet<string>;
}

/** How many columns the graph's lines take beside a row, whose text starts behind them. */
export function columnsBeside({ layout }: ShownHistory, row: number): number {
	return Math.max(layout.widths[row] ?? 0, layout.usualWidth);
}

/** Lays out the labels of every row that shows, by which it is known where each of the rows stands. */
export function placeGraphRows({
	history,
	less,
	room,
	textWidth,
	unfolded,
}: GraphRowsRequest): PlacedGraphRows {
	const labels = new Map<number, LaidLabels>();
	const lines = new Map<number, number>();
	if (room > 0 && textWidth !== null) {
		for (const [commit, on] of history.references.labels) {
			const row = rowOfKey(history, commit);
			if (row === NO_ROW) continue;
			const laid = layLabels({
				labels: on,
				less,
				room: room - graphWidth(columnsBeside(history, row)),
				textWidth,
				whole: unfolded.has(commit),
			});
			labels.set(row, laid);
			if (laid.lines.length > 1) lines.set(row, laid.lines.length);
		}
	}
	return { labels, places: new GraphRowPlaces(history.rows.count, lines) };
}
