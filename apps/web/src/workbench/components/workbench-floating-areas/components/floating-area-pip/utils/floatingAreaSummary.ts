import {
	collectPanelLeaves,
	getDisplayedTerminal,
	panelContentTitle,
	panelShownContent,
	type PanelWorkspaceState,
} from '../../../../workbench-panel-workspace/model/panel-workspace-state';

/** What picture-in-picture says of a floating window. */
export interface FloatingAreaSummary {
	/** How many contents the window holds, in all its Tabs and Panels. */
	readonly count: number;
	/** The shown file's path, when the window shows a file with one. */
	readonly detail: string | null;
	/** The name of what the window shows: the focused Panel's content in the active Tab. */
	readonly name: string;
	/** The terminal it shows, by its Presentation, when it shows one. */
	readonly presentationId: string | null;
}

/** What a floating window shows, as picture-in-picture names it. */
export function floatingAreaSummary(
	state: PanelWorkspaceState,
	activeTabId: string | null,
): FloatingAreaSummary {
	const count = state.tabs.reduce(
		(total, tab) =>
			total + collectPanelLeaves(tab.root).reduce((sum, panel) => sum + panel.contents.length, 0),
		0,
	);
	const tab = state.tabs.find((each) => each.tabId === activeTabId) ?? state.tabs[0];
	const panels = tab === undefined ? [] : collectPanelLeaves(tab.root);
	const panel = panels.find((each) => each.id === tab?.focusedPanelId) ?? panels[0];
	const shown = panel === undefined ? undefined : panelShownContent(panel);
	return {
		count,
		detail: shown?.kind === 'file' ? shown.path : null,
		name: shown === undefined ? '' : panelContentTitle(shown),
		presentationId:
			panel === undefined || shown?.kind === 'file'
				? null
				: (getDisplayedTerminal(panel)?.presentationId ?? null),
	};
}
