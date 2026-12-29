import type { UsageAccount } from './usageAccounts';
import {
	clockDate,
	dayStart,
	MINUTES_A_DAY,
	MINUTES_AN_HOUR,
	monthsBefore,
	monthStart,
	STEP_MINUTES,
	type UsageSpan,
	weekStart,
} from './usage-clock';
import type { UsageFilters } from './usage-view';

/** The times up to now that people ask for. */
export const LAST_PRESETS = [
	'one-hour',
	'one-day',
	'seven-days',
	'thirty-days',
	'three-months',
	'one-year',
] as const;
/** The times that the calendar draws. */
export const CALENDAR_PRESETS = ['today', 'week', 'month', 'quarter', 'year'] as const;
export type UsagePreset =
	| (typeof LAST_PRESETS)[number]
	| (typeof CALENDAR_PRESETS)[number]
	/** Everything since the first record. */
	| 'all';

/** Which time the page shows. `back` is how many times its own length earlier it is than now. */
export type UsageTime =
	| { readonly kind: 'preset'; readonly preset: UsagePreset; readonly back: number }
	/** The time in which an account may use so much. */
	| {
			readonly kind: 'cycle';
			/** The key of the account. */
			readonly account: string;
			readonly window: 'long' | 'short';
			readonly back: number;
	  }
	/** What the person picked, of the one account that was shown alone then, or of all. */
	| ({ readonly kind: 'picked'; readonly account: string | null } & UsageSpan);

/** Where a page goes back to. */
export interface UsagePlace {
	readonly time: UsageTime;
	readonly filters: UsageFilters;
	/** Null where there is nothing further back. */
	readonly before: UsagePlace | null;
}

/** What the rows can tell of a time. */
export interface UsageRowTimes {
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** The first minute of all there is. */
	readonly first: number;
	/** The first minute whose rows are of five minutes; those before it are of whole hours. */
	readonly fineFrom: number;
}

/** What a time is worked out from. */
export interface UsageMoment extends UsageRowTimes {
	readonly accounts: readonly UsageAccount[];
}

const HOURS = { 'one-day': 24, 'one-hour': 1 } as const;
const DAYS = { 'seven-days': 7, 'thirty-days': 30, today: 1 } as const;
const MONTHS_UP_TO_NOW = { 'one-year': 12, 'three-months': 3 } as const;
const MONTHS = { month: 1, quarter: 3, year: 12 } as const;

/** The key of the account that `time` shows alone; null where it shows all. */
export function accountOf(time: UsageTime): string | null {
	return time.kind === 'preset' ? null : time.account;
}

/** The nearest of the usual times that led to `place`, which may be one itself. */
export function usualPlace(place: UsagePlace): UsagePlace {
	return place.time.kind === 'preset' || place.before === null ? place : usualPlace(place.before);
}

/** The end of the step that `now` is in: nothing that is shown goes further. */
export function stepEnd(now: number): number {
	return now - (now % STEP_MINUTES) + STEP_MINUTES;
}

function presetSpan(preset: UsagePreset, back: number, { first, now }: UsageMoment): UsageSpan {
	const tomorrow = dayStart(now) + MINUTES_A_DAY;
	switch (preset) {
		case 'one-hour':
		case 'one-day': {
			const length = HOURS[preset] * MINUTES_AN_HOUR;
			const to = stepEnd(now) - back * length;
			return { from: to - length, to };
		}
		case 'today':
		case 'seven-days':
		case 'thirty-days': {
			const length = DAYS[preset] * MINUTES_A_DAY;
			const to = tomorrow - back * length;
			return { from: to - length, to };
		}
		case 'three-months':
		case 'one-year': {
			const months = MONTHS_UP_TO_NOW[preset];
			return {
				from: monthsBefore(tomorrow, months * (back + 1)),
				to: monthsBefore(tomorrow, months * back),
			};
		}
		case 'week': {
			const from = weekStart(now) - back * 7 * MINUTES_A_DAY;
			return { from, to: from + 7 * MINUTES_A_DAY };
		}
		case 'month':
		case 'quarter':
		case 'year': {
			const months = MONTHS[preset];
			// The months of the year are counted from 0, and those of a quarter or a year stay together.
			const into = clockDate(now).getUTCMonth() % months;
			const from = monthStart(now, -into - back * months);
			return { from, to: monthStart(from, months) };
		}
		case 'all':
			return { from: dayStart(Math.min(first, now)), to: tomorrow };
	}
}

/** The time that `time` stands for at `moment`; null for the cycle of an account no longer known. */
export function timeSpan(time: UsageTime, moment: UsageMoment): UsageSpan | null {
	if (time.kind === 'picked') return { from: time.from, to: time.to };
	if (time.kind === 'preset') return presetSpan(time.preset, time.back, moment);
	const account = moment.accounts.find(({ key }) => key === time.account);
	const cycle = account?.[time.window]?.span;
	if (cycle === undefined || cycle === null) return null;
	const length = time.back * (cycle.to - cycle.from);
	return { from: cycle.from - length, to: cycle.to - length };
}

/**
 * `span` as far as the rows can tell it: its ends lie where rows begin, so that no row counts in two
 * times that follow each other, and nothing lies before the first record or after now.
 */
export function rowSpan(span: UsageSpan, { fineFrom, first, now }: UsageRowTimes): UsageSpan {
	const aligned = (minute: number): number =>
		minute - (minute % (minute < fineFrom ? MINUTES_AN_HOUR : STEP_MINUTES));
	const from = Math.max(aligned(span.from), dayStart(first));
	return { from, to: Math.max(from, Math.min(aligned(span.to), stepEnd(now))) };
}

/** Whether there may be more of `time` on this side of it. */
export function hasTime(span: UsageSpan, by: -1 | 1, { first, now }: UsageMoment): boolean {
	return by === -1 ? span.from > first : span.to <= now;
}

/** `time` moved by its own length: one earlier for -1, one later for 1. */
export function movedTime(time: UsageTime, by: -1 | 1): UsageTime {
	if (time.kind !== 'picked') return { ...time, back: time.back - by };
	const length = by * (time.to - time.from);
	return { ...time, from: time.from + length, to: time.to + length };
}

/**
 * The time before `time`, as long as what has gone of it, so that a day that is not over is not
 * compared with a whole one. Null where there is none to compare with.
 */
export function spanBefore(time: UsageTime, moment: UsageMoment): UsageSpan | null {
	if (time.kind === 'preset' && time.preset === 'all') return null;
	const [span, before] = [timeSpan(time, moment), timeSpan(movedTime(time, -1), moment)];
	if (span === null || before === null) return null;
	const gone = Math.min(span.to, stepEnd(moment.now)) - span.from;
	const to = span.to > moment.now ? Math.min(before.to, before.from + gone) : before.to;
	return { from: before.from, to };
}
