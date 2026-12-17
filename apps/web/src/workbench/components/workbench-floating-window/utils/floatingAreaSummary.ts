import {
	collectPanelLeaves,
	getDisplayedTerminal,
	panelContentTitle,
	type PanelContent,
	type PanelWorkspaceState,
} from '../../workbench-panel-workspace/model/panel-workspace-state';

/** What the floating window's Area of Tabs shows, as picture-in-picture tells it. */
export interface FloatingAreaSummary {
	/** Whether the shown Tab holds one content and nothing beside it. */
	readonly alone: boolean;
	/** How many contents the Area holds, in all its Tabs and Panels. */
	readonly count: number;
	/** Whether the shown Tab holds one file and nothing beside it. */
	readonly fileAlone: boolean;
	/** The kind of content it shows: the focused Panel's in the shown Tab; null while it has none. */
	readonly kind: PanelContent['kind'] | null;
	/** That content's name. */
	readonly name: string;
	/** The terminal it shows, by its Presentation, when it shows one. */
	readonly presentationId: string | null;
	readonly tabId: string | null;
}

/** What the floating window's Area shows while `activeTabId` is its shown Tab. */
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
		alone: panels.length === 1,
		count,
		fileAlone: panels.length === 1 && shown?.kind === 'file',
		kind: shown?.kind ?? null,
		name: shown === undefined ? '' : panelContentTitle(shown),
		presentationId:
			panel === undefined || shown?.kind !== 'terminal'
				? null
				: (getDisplayedTerminal(panel)?.presentationId ?? null),
		tabId: tab?.tabId ?? null,
	};
}
