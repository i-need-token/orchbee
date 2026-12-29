export const MINUTES_AN_HOUR = 60;
export const MINUTES_A_DAY = 24 * MINUTES_AN_HOUR;
/** The finest time the rows of a report tell apart. */
export const STEP_MINUTES = 5;
const DAYS_A_WEEK = 7;
/** 1970-01-01 was a Thursday, the fourth day of a week that starts on Monday. */
const FIRST_WEEKDAY = 3;
const DAY_MILLISECONDS = 86_400_000;
const MINUTE_MILLISECONDS = 60_000;
const SECOND_MILLISECONDS = 1_000;
/** How far back changes of the clock are looked for; no Agent kept records before. */
const YEARS_BACK = 4;

/** Whole minutes since 1970 on the person's clock, from one up to but without another. */
export interface UsageSpan {
	readonly from: number;
	readonly to: number;
}

export interface UsageClockOffset {
	/** The instant it holds from, in Unix seconds. */
	readonly from: number;
	/** Minutes east of UTC. */
	readonly minutes: number;
}

/** The minute that the clock of the person's time zone showed at `instant`, in Unix milliseconds. */
export function minuteOnClock(instant: number): number {
	const minute = Math.floor(instant / MINUTE_MILLISECONDS);
	return minute - new Date(instant).getTimezoneOffset();
}

/** An instant that a formatter for UTC writes as `minute` of the person's clock. */
export function clockDate(minute: number): Date {
	return new Date(minute * MINUTE_MILLISECONDS);
}

/** The first minute of the day that `minute` is in. */
export function dayStart(minute: number): number {
	return minute - (minute % MINUTES_A_DAY);
}

/** The first minute of the week that `minute` is in, which starts on Monday. */
export function weekStart(minute: number): number {
	const day = Math.floor(minute / MINUTES_A_DAY);
	return (day - ((day + FIRST_WEEKDAY) % DAYS_A_WEEK)) * MINUTES_A_DAY;
}

/** The first minute of the month that lies `months` after the one that `minute` is in. */
export function monthStart(minute: number, months = 0): number {
	const date = clockDate(minute);
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1) / MINUTE_MILLISECONDS;
}

/** The first minute of the same day `months` earlier, or of the last day of a shorter month. */
export function monthsBefore(minute: number, months: number): number {
	const first = monthStart(minute, -months);
	const days = (monthStart(first, 1) - first) / MINUTES_A_DAY;
	return first + (Math.min(clockDate(minute).getUTCDate(), days) - 1) * MINUTES_A_DAY;
}

/**
 * How far the person's clock was from UTC until `now`, oldest first. The machines put every answer in
 * the time the person's clock showed then, also in the other half of the year.
 */
export function clockOffsets(now: Date): readonly UsageClockOffset[] {
	const minutesAt = (time: number): number => -new Date(time).getTimezoneOffset();
	const first = new Date(now);
	first.setFullYear(now.getFullYear() - YEARS_BACK);
	let time = first.getTime();
	const offsets = [{ from: Math.floor(time / SECOND_MILLISECONDS), minutes: minutesAt(time) }];
	for (; time < now.getTime(); time += DAY_MILLISECONDS) {
		const minutes = minutesAt(time + DAY_MILLISECONDS);
		if (minutes === offsets.at(-1)?.minutes) continue;
		// The clock changed within this day, at a whole minute.
		let [before, after] = [time, time + DAY_MILLISECONDS];
		while (after - before > MINUTE_MILLISECONDS) {
			const middle = Math.floor((before + after) / 2 / MINUTE_MILLISECONDS) * MINUTE_MILLISECONDS;
			if (middle <= before) break;
			if (minutesAt(middle) === minutes) after = middle;
			else before = middle;
		}
		offsets.push({ from: Math.floor(after / SECOND_MILLISECONDS), minutes });
	}
	return offsets;
}
