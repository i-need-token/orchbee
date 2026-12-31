import { type IntlShape, usagePageMessages } from '@orchbee/i18n';

import type { TrendMark } from '../model/trendMarks';
import {
	clockDate,
	dayStart,
	MINUTES_A_DAY,
	MINUTES_AN_HOUR,
	type UsageSpan,
} from '../model/usage-clock';
import { stepEnd } from '../model/usage-range';
import type { UsageBucket, UsageUnit } from '../model/usage-view';

type DateForm = NonNullable<Parameters<IntlShape['formatDateTimeRange']>[2]>;

interface DateStyle {
	/** Says the year in any case, for what leaves the page. */
	readonly dated?: boolean;
	readonly month?: 'long' | 'short';
}

/** The minutes of the person's clock are written as they are, whatever zone the machine is in. */
const ON_CLOCK = { timeZone: 'UTC' } as const;
const DAYS_A_WEEK = 7;
const DAYS_OF_NO_DOUBT = 300;

/** The hour of `minute`, with its minutes where it is not a whole one. */
function hourOf(minute: number) {
	return minute % MINUTES_AN_HOUR === 0
		? ({ hour: 'numeric' } as const)
		: ({ hour: 'numeric', minute: '2-digit' } as const);
}

/** The day of `minute`, with its year where that may be mistaken so far from `now`. */
function dayOf(minute: number, now: number, { dated = false, month = 'short' }: DateStyle = {}) {
	const far = Math.abs(minute - now) > DAYS_OF_NO_DOUBT * MINUTES_A_DAY;
	return {
		...ON_CLOCK,
		...(far || dated ? ({ year: 'numeric' } as const) : {}),
		day: 'numeric',
		month,
	} as const;
}

/**
 * From `from` to `to`, without the years a formatter writes by itself where the two differ, and with
 * its months in words where a single day has them: Chinese writes a range in figures.
 */
function formatRange(intl: IntlShape, from: number, to: number, form: DateForm): string {
	const [first, last] = [clockDate(from), clockDate(to)];
	const { day, month, year, ...hours } = form;
	const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
	const begins = intl.formatDate(first, form);
	if (year !== undefined || sameYear) {
		const written = intl.formatDateTimeRange(first, last, form);
		if (!written.includes('/') || begins.includes('/')) return written;
	}
	const sameMonth = sameYear && first.getUTCMonth() === last.getUTCMonth();
	const sameDay = sameMonth && first.getUTCDate() === last.getUTCDate();
	if (sameDay && hours.hour === undefined) return begins;
	const ends = intl.formatDate(last, {
		...hours,
		...(sameYear || year === undefined ? {} : { year }),
		...(sameMonth || month === undefined ? {} : { month }),
		...(sameDay || day === undefined ? {} : { day }),
	});
	return `${begins} – ${ends}`;
}

export function formatTime(intl: IntlShape, minute: number): string {
	return intl.formatTime(clockDate(minute), { ...ON_CLOCK, ...hourOf(minute) });
}

export function formatDay(intl: IntlShape, minute: number, now: number): string {
	return intl.formatDate(clockDate(minute), dayOf(minute, now));
}

/** From when to when `span` goes, by the day where its days are whole; it ends with `now` at last. */
export function formatSpan(
	intl: IntlShape,
	{ from, to }: UsageSpan,
	now: number,
	style?: DateStyle,
): string {
	const end = stepEnd(now);
	const last = Math.min(to, end);
	const whole = from === dayStart(from) && (last === dayStart(last) || last === end);
	if (!whole) {
		const hours = from % MINUTES_AN_HOUR === 0 && last % MINUTES_AN_HOUR === 0;
		return formatRange(intl, from, last, {
			...dayOf(from, now, style),
			hour: 'numeric',
			...(hours ? {} : ({ minute: '2-digit' } as const)),
		});
	}
	return last - from <= MINUTES_A_DAY
		? intl.formatDate(clockDate(from), { ...dayOf(from, now, style), weekday: 'short' })
		: formatDays(intl, { from, to: last }, now, style);
}

/** The time an allowance runs: its days, or its hours where it takes less than two. */
export function formatCycle(intl: IntlShape, span: UsageSpan, now: number): string {
	return span.to - span.from < 2 * MINUTES_A_DAY
		? formatRange(intl, span.from, span.to, {
				...dayOf(span.from, now),
				hour: 'numeric',
				minute: '2-digit',
			})
		: formatDays(intl, span, now);
}

/** The days that `span` touches, without its hours. */
export function formatDays(
	intl: IntlShape,
	{ from, to }: UsageSpan,
	now: number,
	style?: DateStyle,
): string {
	return formatRange(intl, from, to - 1, dayOf(from, now, style));
}

/** What one point of the curve stands for. */
export function formatBucket(
	intl: IntlShape,
	unit: UsageUnit,
	{ cut, from, to }: UsageBucket,
	now: number,
): string {
	if (unit === 'month') {
		return intl.formatDate(clockDate(from), { ...ON_CLOCK, month: 'long', year: 'numeric' });
	}
	if (unit === 'week') return formatDays(intl, { from, to }, now);
	if (unit !== 'day') {
		return formatRange(intl, from, to, {
			...dayOf(from, now),
			hour: 'numeric',
			minute: '2-digit',
		});
	}
	const day = intl.formatDate(clockDate(from), { ...dayOf(from, now), weekday: 'long' });
	if (cut === null) return day;
	if (cut === 'start') {
		return intl.formatMessage(usagePageMessages.timeFrom, { day, time: formatTime(intl, from) });
	}
	return to > now
		? intl.formatMessage(usagePageMessages.timeSoFar, { day })
		: intl.formatMessage(usagePageMessages.timeUntil, { day, time: formatTime(intl, to) });
}

/** What stands below the curve. */
function formatMark(intl: IntlShape, { minute, says }: TrendMark): string {
	const date = clockDate(minute);
	switch (says) {
		case 'time':
			return formatTime(intl, minute);
		case 'day':
			return intl.formatDate(date, { ...ON_CLOCK, day: 'numeric', month: 'short' });
		case 'month':
			return intl.formatDate(date, { ...ON_CLOCK, month: 'short' });
		case 'year':
			return intl.formatDate(date, { ...ON_CLOCK, year: 'numeric' });
	}
}

/** What stands below the chart at each of `marks`: a month is said once, with its first day there. */
export function formatMarks(
	intl: IntlShape,
	marks: readonly TrendMark[],
): readonly { readonly index: number; readonly words: string }[] {
	const monthOf = ({ minute }: TrendMark): number => clockDate(minute).getUTCMonth();
	return marks.map((mark, place) => {
		const before = marks[place - 1];
		const goesOn =
			mark.says === 'day' && before?.says === 'day' && monthOf(before) === monthOf(mark);
		const day = clockDate(mark.minute).getUTCDate();
		return { index: mark.index, words: goesOn ? intl.formatNumber(day) : formatMark(intl, mark) };
	});
}

/** When an allowance starts again: within a day how long that is, else its day. */
export function formatReset(intl: IntlShape, at: number, now: number): string {
	const left = Math.max(1, at - now);
	if (left >= DAYS_A_WEEK * MINUTES_A_DAY) return formatDay(intl, at, now);
	if (left >= MINUTES_A_DAY) {
		return intl.formatDate(clockDate(at), { ...ON_CLOCK, ...hourOf(at), weekday: 'short' });
	}
	const part = (amount: number, unit: 'hour' | 'minute'): string =>
		intl.formatNumber(amount, { style: 'unit', unit, unitDisplay: 'narrow' });
	const [hours, minutes] = [Math.floor(left / MINUTES_AN_HOUR), left % MINUTES_AN_HOUR];
	const time =
		hours > 0 && minutes > 0
			? intl.formatMessage(usagePageMessages.quotaInHours, {
					hours: part(hours, 'hour'),
					minutes: part(minutes, 'minute'),
				})
			: part(hours || minutes, hours > 0 ? 'hour' : 'minute');
	return intl.formatMessage(usagePageMessages.quotaIn, { time });
}

/** When an Agent was told something: within an hour how long ago, else its time or its day. */
export function formatTold(intl: IntlShape, at: number, now: number): string {
	const ago = now - at;
	if (ago < 1) return intl.formatRelativeTime(0, 'second', { numeric: 'auto' });
	if (ago < MINUTES_AN_HOUR) return intl.formatRelativeTime(-ago, 'minute', { style: 'narrow' });
	return at >= dayStart(now)
		? intl.formatTime(clockDate(at), { ...ON_CLOCK, hour: 'numeric', minute: '2-digit' })
		: formatDay(intl, at, now);
}

/** How long an allowance runs before it starts again. */
function formatLength(intl: IntlShape, minutes: number): string {
	return minutes < MINUTES_A_DAY
		? intl.formatMessage(usagePageMessages.quotaHours, { count: minutes / MINUTES_AN_HOUR })
		: intl.formatMessage(usagePageMessages.quotaDays, { count: minutes / MINUTES_A_DAY });
}

/** The name of an allowance, which is how long it runs where its provider says so. */
export function formatAllowance(intl: IntlShape, minutes: number | null): string {
	if (minutes === null) return intl.formatMessage(usagePageMessages.quota);
	return minutes === DAYS_A_WEEK * MINUTES_A_DAY
		? intl.formatMessage(usagePageMessages.quotaWeek)
		: formatLength(intl, minutes);
}
