import { MINUTES_A_DAY, MINUTES_AN_HOUR, STEP_MINUTES, type UsageSpan } from './usage-clock';

/** What one line may stand for, in minutes. Each divides the day, so that no line lies in two. */
const GRAINS = [
	STEP_MINUTES,
	15,
	30,
	...[1, 2, 3, 4, 6, 12].map((hours) => hours * MINUTES_AN_HOUR),
	MINUTES_A_DAY,
	7 * MINUTES_A_DAY,
] as const;
/** How far apart the lines stand at least. */
const LEAST_PITCH = 3;

/** How many minutes one line of a chart of `span` stands for: as few as its width can tell apart. */
export function hairGrain({ from, to }: UsageSpan, width: number, fineFrom: number): number {
	const least = from >= fineFrom ? STEP_MINUTES : MINUTES_AN_HOUR;
	const longest = 7 * MINUTES_A_DAY;
	return (
		GRAINS.find(
			(minutes) => minutes >= least && (width * minutes) / Math.max(1, to - from) >= LEAST_PITCH,
		) ?? longest
	);
}
