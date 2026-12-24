import {
	findPanel,
	type PanelContent,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** What the focused Panel of the Area the keys act on shows; null where no Tab is open. */
export function resolveFocusedPanelContent(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
): PanelContent | null {
	const store = projectWorkspaceRuntime.getFocusedTerminalContext()?.panelWorkspaceStore;
	const tabId = store?.getActiveTabId() ?? null;
	const tab = store?.getSnapshot().tabs.find((each) => each.tabId === tabId);
	return (tab === undefined ? null : findPanel(tab.root, tab.focusedPanelId))?.content ?? null;
}

/**
 * Gives the keyboard to the web page the focused Panel shows, which no element of the document
 * stands for; false where that Panel shows none.
 */
export function focusActiveWebPage(
	projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
): boolean {
	const shown = resolveFocusedPanelContent(projectWorkspaceRuntime);
	if (shown?.kind !== 'web') return false;
	projectWorkspaceRuntime.focusPage(shown.contentId);
	return true;
}
