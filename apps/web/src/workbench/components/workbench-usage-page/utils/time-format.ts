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

type DateForm = Parameters<IntlShape['formatDateTimeRange']>[2];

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

/** The day of `minute`, with its year where that may be mistaken so far from `now`, or `dated`. */
function dayOf(minute: number, now: number, dated = false) {
	const far = Math.abs(minute - now) > DAYS_OF_NO_DOUBT * MINUTES_A_DAY;
	return {
		...ON_CLOCK,
		...(far || dated ? ({ year: 'numeric' } as const) : {}),
		day: 'numeric',
		month: 'short',
	} as const;
}

/** From `from` to `to`, without the years a formatter writes by itself where the two differ. */
function formatRange(intl: IntlShape, from: number, to: number, form: DateForm): string {
	const [first, last] = [clockDate(from), clockDate(to)];
	return form?.year !== undefined || first.getUTCFullYear() === last.getUTCFullYear()
		? intl.formatDateTimeRange(first, last, form)
		: `${intl.formatDate(first, form)} – ${intl.formatDate(last, form)}`;
}

export function formatTime(intl: IntlShape, minute: number): string {
	return intl.formatTime(clockDate(minute), { ...ON_CLOCK, ...hourOf(minute) });
}

export function formatDay(intl: IntlShape, minute: number, now: number): string {
	return intl.formatDate(clockDate(minute), dayOf(minute, now));
}

/**
 * From when to when `span` goes, by the day where its days are whole; it ends with `now` at last. Its
 * year is said where that may be mistaken, or where it is to be `dated`.
 */
export function formatSpan(
	intl: IntlShape,
	{ from, to }: UsageSpan,
	now: number,
	dated = false,
): string {
	const end = stepEnd(now);
	const last = Math.min(to, end);
	const whole = from === dayStart(from) && (last === dayStart(last) || last === end);
	if (!whole) {
		const hours = from % MINUTES_AN_HOUR === 0 && last % MINUTES_AN_HOUR === 0;
		return formatRange(intl, from, last, {
			...dayOf(from, now, dated),
			hour: 'numeric',
			...(hours ? {} : ({ minute: '2-digit' } as const)),
		});
	}
	return last - from <= MINUTES_A_DAY
		? intl.formatDate(clockDate(from), { ...dayOf(from, now, dated), weekday: 'short' })
		: formatDays(intl, { from, to: last }, now, dated);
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
	dated = false,
): string {
	return formatRange(intl, from, to - 1, dayOf(from, now, dated));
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
export function formatMark(intl: IntlShape, { minute, says }: TrendMark): string {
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
	const time = [
		...(hours > 0 ? [part(hours, 'hour')] : []),
		...(minutes > 0 ? [part(minutes, 'minute')] : []),
	].join(' ');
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
export function formatLength(intl: IntlShape, minutes: number): string {
	return minutes < MINUTES_A_DAY
		? intl.formatMessage(usagePageMessages.quotaHours, { count: minutes / MINUTES_AN_HOUR })
		: intl.formatMessage(usagePageMessages.quotaDays, { count: minutes / MINUTES_A_DAY });
}
