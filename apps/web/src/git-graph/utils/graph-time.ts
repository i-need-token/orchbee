import type { IntlShape } from '@orchbee/i18n';

import { formatTimelineTime, timelineTime } from '../../file-timeline';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How far another computer's clock may be ahead before a commit from there is told by its date. */
const AHEAD = 5 * MINUTE;

/** Whether two times are on days this many apart, in this computer's time. */
function isDaysBefore(time: number, now: number, days: number): boolean {
	const date = new Date(now);
	date.setDate(date.getDate() - days);
	return new Date(time).toDateString() === date.toDateString();
}

/** How long ago a moment was; under a minute counts as now, since the graph's clock goes by those. */
function formatPassed(intl: IntlShape, time: number, now: number, form: 'ago' | 'short'): string {
	const passed = now - time;
	const isNow = passed >= -AHEAD && passed < MINUTE;
	return formatTimelineTime(intl, timelineTime(isNow ? now : time, now), form);
}

/** How long ago something was, as short as can be. */
export function formatGraphAge(intl: IntlShape, time: number, now: number): string {
	return formatPassed(intl, time, now, 'short');
}

function isToday(time: number, now: number): boolean {
	const passed = now - time;
	return passed >= -AHEAD && passed < DAY && isDaysBefore(time, now, 0);
}

/**
 * When a commit was made, as short as it still tells: how long ago for today, then the day, with the
 * year once that is another one.
 */
export function formatGraphTime(intl: IntlShape, time: number, now: number): string {
	if (isToday(time, now)) return formatPassed(intl, time, now, 'ago');
	if (isDaysBefore(time, now, 1)) return intl.formatRelativeTime(-1, 'day', { numeric: 'auto' });
	const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
	return intl.formatDate(time, {
		day: 'numeric',
		month: 'short',
		...(sameYear ? {} : { year: 'numeric' }),
	});
}

/** The whole date and time of a commit, for a late one after how long ago that was. */
export function formatFullTime(intl: IntlShape, time: number, now: number): string {
	const whole = intl.formatDate(time, {
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		month: 'long',
		weekday: 'short',
		year: 'numeric',
	});
	const isLate = isToday(time, now) || isDaysBefore(time, now, 1);
	return isLate ? `${formatGraphTime(intl, time, now)} · ${whole}` : whole;
}
