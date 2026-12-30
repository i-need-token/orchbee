import * as React from 'react';

import type { UserSettingsControl } from '../../user-settings';
import { allowsPlanLimits } from '../utils/allowsPlanLimits';
import { subscribeToNothing } from '../utils/subscribeToNothing';

/** Whether the person has Orchbee read, ask for and show the limits of their Agents' plans. */
export function usePlanLimitsAllowed(settings: UserSettingsControl | undefined): boolean {
	return React.useSyncExternalStore(settings?.subscribe ?? subscribeToNothing, () =>
		allowsPlanLimits(settings, 'agents.plan_limits'),
	);
}
