import {
	collectPanelLeaves,
	getDisplayedTerminal,
	panelTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchTerminalContext } from '../model/WorkbenchProjectWorkspaceRuntime';

type PanelTabs = ReturnType<WorkbenchTerminalContext['panelWorkspaceStore']['getSnapshot']>['tabs'];

/** The terminal the active Tab's focused Panel shows, a child terminal while one shows; null without one. */
export function focusedPresentationId(
	panelTabs: PanelTabs,
	activeTabId: string | null,
): string | null {
	const active = panelTabs.find((tab) => tab.tabId === activeTabId);
	const panel =
		active === undefined
			? undefined
			: collectPanelLeaves(active.root).find((leaf) => leaf.id === active.focusedPanelId);
	return panel === undefined ? null : (getDisplayedTerminal(panel)?.presentationId ?? null);
}

/**
 * The first main terminal of the first Tab, its leading Panel's unless that holds none, the terminal
 * whose directory its Workspace follows while it runs on the Workspace's machine; null without one.
 */
export function firstPresentationId(
	panelTabs: PanelTabs,
	firstTabId: string | null,
): string | null {
	const first = panelTabs.find((tab) => tab.tabId === firstTabId);
	if (first === undefined) return null;
	const terminal = collectPanelLeaves(first.root)
		.map(panelTerminal)
		.find((each) => each !== null);
	return terminal?.primaryPresentation.presentationId ?? null;
}
