import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	followWorkbenchAgentRowEnd,
	readWorkbenchAgentRowEnd,
	writeWorkbenchAgentRowEnd,
	type WorkbenchAgentRowEnd,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';
import type { WorkbenchAgentRowEndChoice } from '../types/workbench-agent-row-end';

/**
 * What every Agent row of the Sidebar shows at its end, which this device keeps: read once as the
 * window opens, saved with each choice, and followed when another window makes one.
 */
export function useWorkbenchAgentRowEnd(
	storage: WorkbenchLayoutStorage | undefined,
): WorkbenchAgentRowEndChoice {
	const [shown, setShown] = React.useState(() => readWorkbenchAgentRowEnd(storage));
	React.useEffect(() => followWorkbenchAgentRowEnd(storage, setShown), [storage]);
	const toggle = useMemoizedFn((part: keyof WorkbenchAgentRowEnd) => {
		const next = { ...shown, [part]: !shown[part] };
		setShown(next);
		writeWorkbenchAgentRowEnd(storage, next);
	});
	return React.useMemo(() => ({ shown, toggle }), [shown, toggle]);
}
