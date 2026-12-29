import type { ComponentType } from 'react';

import type { WorkbenchUsagePageProps } from '../components/workbench-usage-page/WorkbenchUsagePage';

/** Loads the usage page, which most windows never show, as its first one shows. */
export function loadUsagePage(): Promise<ComponentType<WorkbenchUsagePageProps>> {
	return import('../components/workbench-usage-page/WorkbenchUsagePage').then(
		(loaded) => loaded.WorkbenchUsagePage,
	);
}
