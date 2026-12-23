import { useEffect, useState } from 'react';

const MINUTE = 60_000;

/**
 * The time that dates in the view are told from: from when its history was read, then each minute, as a
 * graph stays open for days.
 */
export function useGraphClock(history: unknown): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const tell = (): void => setNow(Date.now());
		tell();
		const timer = setInterval(tell, MINUTE);
		return () => clearInterval(timer);
	}, [history]);
	return now;
}
