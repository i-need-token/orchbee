import * as React from 'react';

const MINUTE_MILLISECONDS = 60_000;

/** The time by the minute, in Unix milliseconds, while the page is in sight. */
export function useNow(inSight: boolean): number {
	const [now, setNow] = React.useState(Date.now);
	React.useEffect(() => {
		if (!inSight) return undefined;
		let timer: number | undefined;
		const tick = (): void => {
			const time = Date.now();
			setNow(time);
			timer = window.setTimeout(tick, MINUTE_MILLISECONDS - (time % MINUTE_MILLISECONDS));
		};
		tick();
		return () => window.clearTimeout(timer);
	}, [inSight]);
	return now;
}
