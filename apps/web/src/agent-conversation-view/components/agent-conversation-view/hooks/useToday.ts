import { useEffect, useState } from 'react';

/** How long after midnight the day moves on, so that a timer that fires early still finds it new. */
const PAST_MIDNIGHT_MS = 1000;

/** The start of the day `time` falls on, in local time. */
function startOfDay(time: number): number {
	return new Date(time).setHours(0, 0, 0, 0);
}

/** The start of the day after the one `time` falls on, however long that day is. */
function nextDay(time: number): number {
	const date = new Date(startOfDay(time));
	date.setDate(date.getDate() + 1);
	return date.getTime();
}

/**
 * The start of today by `now`, which moves on at each midnight while the view shows, so that what it
 * dates by the day stays true.
 */
export function useToday(now: () => number): number {
	const [today, setToday] = useState(() => startOfDay(now()));
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const wait = (): void => {
			const time = now();
			timer = setTimeout(
				() => {
					setToday(startOfDay(now()));
					wait();
				},
				nextDay(time) - time + PAST_MIDNIGHT_MS,
			);
		};
		wait();
		return () => clearTimeout(timer);
	}, [now]);
	return today;
}
