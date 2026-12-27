import { useState } from 'react';

import { WorkbenchRunningClock } from '../../../model/WorkbenchRunningClock';

/**
 * How often the times of Agents' states move on. A time is said in whole minutes at the least, so it
 * may show this much late and the Sidebar still does nothing between two ticks.
 */
const TIME_TICK_MILLISECONDS = 20_000;

/** The clock that times of Agents' states count to, which runs only while one of them shows. */
export function useAgentStateClock(): WorkbenchRunningClock {
	const [clock] = useState(() => {
		const made = new WorkbenchRunningClock(TIME_TICK_MILLISECONDS);
		made.show(true);
		return made;
	});
	return clock;
}
