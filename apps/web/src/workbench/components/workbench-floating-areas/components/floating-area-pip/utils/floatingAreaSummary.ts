import {
	collectPanelLeaves,
	getDisplayedTerminal,
	panelContentTitle,
	webPageAddress,
	type PanelContent,
	type PanelWorkspaceState,
} from '../../../../workbench-panel-workspace/model/panel-workspace-state';

/** What picture-in-picture says of a floating window. */
export interface FloatingAreaSummary {
	/** How many contents the window holds, in all its Tabs and Panels. */
	readonly count: number;
	/** The shown file's path, or the shown page's address where its title names it. */
	readonly detail: string | null;
	/** The name of what the window shows: the focused Panel's content in the active Tab. */
	readonly name: string;
	/** The terminal it shows, by its Presentation, when it shows one. */
	readonly presentationId: string | null;
}

/** The shown file's path, or the shown page's address where its title names the page instead. */
function summaryDetail(shown: PanelContent | undefined): string | null {
	if (shown?.kind === 'file') return shown.path;
	if (shown?.kind === 'web' && shown.title.trim() !== '') return webPageAddress(shown.url);
	return null;
}

/** What a floating window shows, as picture-in-picture names it. */
export function floatingAreaSummary(
	state: PanelWorkspaceState,
	activeTabId: string | null,
): FloatingAreaSummary {
	const count = state.tabs.reduce((total, tab) => total + collectPanelLeaves(tab.root).length, 0);
	const tab = state.tabs.find((each) => each.tabId === activeTabId) ?? state.tabs[0];
	const panels = tab === undefined ? [] : collectPanelLeaves(tab.root);
	const panel = panels.find((each) => each.id === tab?.focusedPanelId) ?? panels[0];
	const shown = panel?.content;
	return {
		count,
		detail: summaryDetail(shown),
		name: shown === undefined ? '' : panelContentTitle(shown),
		presentationId:
			panel === undefined || shown?.kind !== 'terminal'
				? null
				: (getDisplayedTerminal(panel)?.presentationId ?? null),
	};
}
