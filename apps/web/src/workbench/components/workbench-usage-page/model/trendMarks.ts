import { clockDate, dayStart, MINUTES_A_DAY, MINUTES_AN_HOUR, weekStart } from './usage-clock';
import type { UsageBucket, UsageUnit } from './usage-view';

/** What is written below the curve at one bucket. */
export interface TrendMark {
	/** The bucket it stands at. */
	readonly index: number;
	readonly minute: number;
	readonly says: 'day' | 'month' | 'time' | 'year';
}

const STEPS_BETWEEN = [15, 30, 60] as const;
const HOURS_BETWEEN = [1, 2, 3, 6, 12] as const;
/** From this many hours on, only the days are named. */
const MOST_HOURS = 30;

/**
 * The marks of the axis of this `width` below buckets that stand at `xs`, at least `least` apart:
 * round times of the day, days, Mondays, or the first days of months.
 */
export function trendMarks(
	unit: UsageUnit,
	buckets: readonly UsageBucket[],
	xs: readonly number[],
	{ least, width }: { readonly least: number; readonly width: number },
): readonly TrendMark[] {
	// The first bucket can be cut short, and stands closer to the second then.
	const slot = ((xs.at(-1) ?? 0) - (xs[0] ?? 0)) / Math.max(1, xs.length - 1);
	const said = saidBy(unit, buckets.length, slot, least);
	const marks: TrendMark[] = [];
	let last = -Infinity;
	for (const [index, { from }] of buckets.entries()) {
		const says = said(from, buckets[index - 1]?.from ?? null);
		if (says === null) continue;
		const x = xs[index] ?? 0;
		if (x - last < least) {
			// The first week mostly shows no more than the end of its month, which gives way to the next.
			if (unit !== 'week' || marks.length !== 1 || marks[0]?.index !== 0) continue;
			marks.pop();
		}
		marks.push({ index, minute: from, says });
		last = x;
	}
	// A time that would reach over an end is written inwards from there, closer to the one beside it.
	const touches = (mark: TrendMark | undefined, beside: TrendMark | undefined): boolean => {
		if (mark?.says !== 'time' || beside === undefined) return false;
		const [x, other] = [xs[mark.index] ?? 0, xs[beside.index] ?? 0];
		return (x < least / 2 || x > width - least / 2) && Math.abs(other - x) < least * 1.5;
	};
	if (touches(marks[0], marks[1])) marks.shift();
	if (touches(marks.at(-1), marks.at(-2))) marks.pop();
	return marks;
}

/** What is said at a bucket from `minute` on that follows one from `before` on; null for nothing. */
function saidBy(
	unit: UsageUnit,
	count: number,
	slot: number,
	least: number,
): (minute: number, before: number | null) => TrendMark['says'] | null {
	const every = (lengths: readonly number[], perSlot: number): number =>
		lengths.find((length) => (length / perSlot) * slot >= least) ?? lengths.at(-1) ?? 1;
	switch (unit) {
		case 'step': {
			const minutes = every(STEPS_BETWEEN, 5);
			return (minute) => (minute % minutes === 0 ? 'time' : null);
		}
		case 'hour': {
			if (count > MOST_HOURS) return (minute) => (minute === dayStart(minute) ? 'day' : null);
			const minutes = every(HOURS_BETWEEN, 1) * MINUTES_AN_HOUR;
			return (minute, before) => {
				if (minute % minutes !== 0) return null;
				return minute % MINUTES_A_DAY === 0 && before !== null ? 'day' : 'time';
			};
		}
		case 'day':
			if (slot >= least) return () => 'day';
			return (minute) => (minute === weekStart(minute) ? 'day' : null);
		case 'week':
		case 'month':
			return (minute, before) => {
				const month = clockDate(minute).getUTCMonth();
				if (before !== null && clockDate(before).getUTCMonth() === month) return null;
				return month === 0 && before !== null ? 'year' : 'month';
			};
	}
}
