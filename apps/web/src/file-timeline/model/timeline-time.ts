/** How long ago, or how far ahead, VS Code says a moment is. */
export interface TimelineTime {
	readonly count: number;
	readonly future: boolean;
	readonly unit: 'day' | 'hour' | 'minute' | 'month' | 'now' | 'second' | 'week' | 'year';
}

const MINUTE = 60;
const HOUR = MINUTE * 60;
const DAY = HOUR * 24;
const WEEK = DAY * 7;
const MONTH = DAY * 30;
const YEAR = DAY * 365;

function past(seconds: number): Pick<TimelineTime, 'count' | 'unit'> {
	if (seconds < 30) return { count: 0, unit: 'now' };
	if (seconds < MINUTE) return { count: seconds, unit: 'second' };
	if (seconds < HOUR) return { count: Math.round(seconds / MINUTE), unit: 'minute' };
	if (seconds < DAY) return { count: Math.round(seconds / HOUR), unit: 'hour' };
	if (seconds < WEEK) return { count: Math.round(seconds / DAY), unit: 'day' };
	if (seconds < MONTH) return { count: Math.round(seconds / WEEK), unit: 'week' };
	if (seconds < YEAR) return { count: Math.round(seconds / MONTH), unit: 'month' };
	return { count: Math.round(seconds / YEAR), unit: 'year' };
}

/** A moment as VS Code's relative time names it, in milliseconds. */
export function timelineTime(timestamp: number, now: number): TimelineTime {
	const seconds = Math.round((now - timestamp) / 1000);
	return seconds < -30 ? { ...past(-seconds), future: true } : { ...past(seconds), future: false };
}

/** Whether two moments read the same. */
export function sameTimelineTime(one: TimelineTime, other: TimelineTime): boolean {
	return one.unit === other.unit && one.count === other.count && one.future === other.future;
}
