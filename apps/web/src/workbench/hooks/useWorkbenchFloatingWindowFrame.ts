import * as React from 'react';

import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchFloatingFrame } from '../types/workbench-floating-frame';

/**
 * A Workspace's floating window as the frame over its layout; null outside a Workspace and where
 * Workspaces have no Areas. Dismissing the window, by its picture-in-picture button or an Esc
 * nothing else took, gives the keys to the layout it lay over: to the Panel that last had them.
 */
export function useWorkbenchFloatingWindowFrame(
	windows: WorkbenchFloatingWindows,
	workspaceId: string | null,
	returnToTerminal: () => void,
): WorkbenchFloatingFrame | null {
	return React.useMemo(
		() =>
			workspaceId === null
				? null
				: {
						dispatch: (event) => {
							const before = windows.of(workspaceId).mode;
							windows.dispatch(workspaceId, event);
							if (event.type !== 'dismissed' || windows.of(workspaceId).mode === before) return;
							returnToTerminal();
						},
						getMode: () => windows.of(workspaceId).mode,
						subscribe: windows.subscribe,
					},
		[returnToTerminal, windows, workspaceId],
	);
}
