import type { ComponentType } from 'react';

import type { WorkbenchProcessesPageProps } from '../components/workbench-processes-page/WorkbenchProcessesPage';

/** Loads the page of ports and processes, which most windows never show, as its first one shows. */
export function loadProcessesPage(): Promise<ComponentType<WorkbenchProcessesPageProps>> {
	return import('../components/workbench-processes-page/WorkbenchProcessesPage').then(
		(loaded) => loaded.WorkbenchProcessesPage,
	);
}
