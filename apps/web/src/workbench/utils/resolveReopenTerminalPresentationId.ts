import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	collectPanelLeaves,
	getDisplayedTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { resolveActiveTerminalPresentationId } from './resolveActiveTerminalPresentationId';

/**
 * The terminal a window reopens at in the Workspace it shows: the one the focused Panel shows,
 * else, while that Panel shows a file, the first terminal the active Tab of its Area of Tabs shows,
 * else the first the docked Area's active Tab shows; null where none shows a terminal.
 */
export function resolveReopenTerminalPresentationId(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
): TerminalPresentationId | null {
	const focused = resolveActiveTerminalPresentationId(projectWorkspaceRuntime);
	if (focused !== null) return focused;
	const areas = [
		projectWorkspaceRuntime.getFocusedTerminalContext(),
		projectWorkspaceRuntime.getActiveTerminalContext(),
	];
	for (const context of areas) {
		if (context === null) continue;
		const { activeTabId } = context.tabModel.getSnapshot();
		const tab = context.panelWorkspaceStore
			.getSnapshot()
			.tabs.find((each) => each.tabId === activeTabId);
		if (tab === undefined) continue;
		for (const panel of collectPanelLeaves(tab.root)) {
			const shown = getDisplayedTerminal(panel);
			if (shown !== null) return shown.presentationId;
		}
	}
	return null;
}
