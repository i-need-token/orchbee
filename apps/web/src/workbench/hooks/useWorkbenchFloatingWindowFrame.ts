import * as React from 'react';

import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchFloatingFrame } from '../types/workbench-floating-frame';
import { resolveWorkbenchDockedPanelAt } from '../utils/workbench-focus-dom';

/** Makes the docked Panel at a point of the window the one the keys act on. */
function focusDockedPanelAt(
	runtime: WorkbenchProjectWorkspaceRuntime,
	at: { readonly x: number; readonly y: number },
): void {
	const pressed = resolveWorkbenchDockedPanelAt(document, at);
	if (pressed === null) return;
	const { panelId, terminalContextId } = pressed;
	runtime.focusArea(terminalContextId);
	const panels = runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore;
	const tabId = panels?.getActiveTabId() ?? null;
	if (panelId !== null && tabId !== null) {
		panels?.transition({ panelId, tabId, type: 'panel-focused' });
	}
}

/**
 * A Workspace's floating window as the frame over its layout; null outside a Workspace and where
 * Workspaces have no Areas. Dismissing the window gives the layout behind it the keys: the Panel a
 * press on the scrim was over, or else the one that last had them.
 */
export function useWorkbenchFloatingWindowFrame(
	runtime: WorkbenchProjectWorkspaceRuntime,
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
							if (event.at !== undefined) focusDockedPanelAt(runtime, event.at);
							returnToTerminal();
						},
						getMode: () => windows.of(workspaceId).mode,
					},
		[returnToTerminal, runtime, windows, workspaceId],
	);
}
