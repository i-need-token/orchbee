import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	followWorkbenchSidebarRowEnd,
	readWorkbenchSidebarRowEnd,
	writeWorkbenchSidebarRowEnd,
	type WorkbenchSidebarRowEnd,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';
import type { WorkbenchSidebarRowEndChoice } from '../types/workbench-sidebar-row-end';

/**
 * What the rows of the Sidebar show at their end, which this device keeps: read once as the window
 * opens, saved with each choice, and followed when another window makes one.
 */
export function useWorkbenchSidebarRowEnd(
	storage: WorkbenchLayoutStorage | undefined,
): WorkbenchSidebarRowEndChoice {
	const [shown, setShown] = React.useState(() => readWorkbenchSidebarRowEnd(storage));
	React.useEffect(() => followWorkbenchSidebarRowEnd(storage, setShown), [storage]);
	const toggle = useMemoizedFn((part: keyof WorkbenchSidebarRowEnd) => {
		const next = { ...shown, [part]: !shown[part] };
		setShown(next);
		writeWorkbenchSidebarRowEnd(storage, next);
	});
	return React.useMemo(() => ({ shown, toggle }), [shown, toggle]);
}
