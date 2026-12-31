import type { UsageColor } from './usage-colors';

/** Where the chart is drawn: from `top` down to `height`, over the whole `width`. */
export interface ChartRoom {
	readonly height: number;
	/** The room above the highest point. */
	readonly top: number;
	readonly width: number;
	/** How many points of the screen one of its pixels has. */
	readonly ratio: number;
}

/** A chart in the coordinates of its room, as paths that a page and a canvas both draw. */
export interface ChartShapes {
	/** Where each unit, such as a day, is named. */
	readonly centers: readonly number[];
	/** The line of the whole, and between where it is certain; null where each unit stands apart. */
	readonly curve: {
		readonly line: string;
		readonly whole: { readonly from: number; readonly to: number };
		/** How high each unit is; null for one that says nothing. */
		readonly ys: readonly (number | null)[];
	} | null;
	/** Where each unit begins and, at last, where the last one ends. */
	readonly edges: readonly number[];
	readonly layers: readonly {
		readonly color: UsageColor;
		readonly path: string;
		/** The part from the ground on, for when it alone is looked at. */
		readonly alone?: string;
	}[];
	/** Where the amount of the unit with the most is written; null where that says nothing. */
	readonly peak: ChartPeak | null;
}

interface ChartPeak {
	readonly unit: number;
	readonly x: number;
	readonly y: number;
	/** From where to where the lines go that come to the amount together; null for a single one. */
	readonly reach: { readonly from: number; readonly to: number } | null;
}
