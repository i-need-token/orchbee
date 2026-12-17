import * as React from 'react';

import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchFloatingFrame } from '../types/workbench-floating-frame';

/**
 * A Workspace's floating window as the frame over its layout; null outside a Workspace and where
 * Workspaces have no Areas. Dismissing the window gives the terminal behind it the keys.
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
							const dismissed =
								event.type === 'dismissed' && windows.of(workspaceId).mode !== before;
							if (dismissed) returnToTerminal();
						},
						getMode: () => windows.of(workspaceId).mode,
					},
		[returnToTerminal, windows, workspaceId],
	);
}
