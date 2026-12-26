import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchRunningClock } from '../../../../model/WorkbenchRunningClock';
import { formatRunningTime } from '../../utils/page-figures';

interface RunningTimeProps {
	readonly clock: WorkbenchRunningClock;
	/** In Unix milliseconds. */
	readonly startedAt: number;
}

/** How long something has run, which draws again only once its text changes. */
export function RunningTime({ clock, startedAt }: RunningTimeProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const read = (): string => formatRunningTime(intl, clock.time() - startedAt);
	return React.useSyncExternalStore(clock.subscribe, read, read);
}
