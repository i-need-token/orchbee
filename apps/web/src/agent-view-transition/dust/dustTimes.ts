import type { DustScene } from './dust-types';

/** How long one change takes, in milliseconds, and how far its front goes, in CSS pixels. */
interface DustTimes {
	/** About how long one piece is underway. */
	readonly flight: number;
	readonly reach: number;
	/** How long the front takes over the whole drawing. */
	readonly sweep: number;
	/** When the last piece has gone. */
	readonly whole: number;
}

/** The times of a change over a drawing of this size, a little longer where the front goes further. */
export function dustTimes(width: number, height: number, origin: DustScene['origin']): DustTimes {
	const reach = Math.hypot(
		Math.max(origin.left, width - origin.left),
		Math.max(origin.top, height - origin.top),
	);
	const sweep = Math.min(320, 190 + reach * 0.075);
	const flight = 290;
	return { flight, reach, sweep, whole: sweep + flight * 1.45 };
}
