import * as React from 'react';

import type {
	WorkbenchNavigationIconChoices,
	WorkbenchNavigationIcons,
} from '../types/workbench-navigation-icons';
import { subscribeToNothing } from '../utils/subscribeToNothing';

function readNothing(): null {
	return null;
}

/**
 * What people chose for the icons of Projects and Workspaces, as it stands now. Null where the
 * Session keeps no icons: every place then draws a Workspace as it does without one.
 */
export function useWorkbenchNavigationIconChoices(
	source: WorkbenchNavigationIcons | undefined,
): WorkbenchNavigationIconChoices | null {
	return React.useSyncExternalStore<WorkbenchNavigationIconChoices | null>(
		source?.subscribe ?? subscribeToNothing,
		source?.getSnapshot ?? readNothing,
		source?.getSnapshot ?? readNothing,
	);
}
