import * as React from 'react';

import type { WorkbenchProcessesReading } from '../../../types/workbench-processes';
import { subscribeToNothing } from '../../../utils/subscribeToNothing';

/**
 * The latest report of a reading, which is read only while `inSight`. A page that comes back in sight
 * shows the report it had until the next one arrives; null before the first.
 */
export function useShownReport<Report>(
	reading: WorkbenchProcessesReading<Report>,
	inSight: boolean,
): Report | null {
	const latest = React.useSyncExternalStore(
		inSight ? reading.subscribe : subscribeToNothing,
		reading.getSnapshot,
	);
	const [kept, setKept] = React.useState(latest);
	if (latest !== null && latest !== kept) setKept(latest);
	return latest ?? kept;
}
