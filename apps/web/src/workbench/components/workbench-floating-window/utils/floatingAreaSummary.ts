import {
	collectPanelLeaves,
	getDisplayedTerminal,
	type PanelContent,
	type PanelWorkspaceState,
} from '../../workbench-panel-workspace/model/panel-workspace-state';

/** What the floating window's Area of Tabs shows, as picture-in-picture tells it. */
export interface FloatingAreaSummary {
	/** How many Tabs the Area holds. */
	readonly count: number;
	/** Whether the shown Tab holds one file and nothing beside it. */
	readonly fileAlone: boolean;
	/** The kind of content it shows: the focused Panel's in the shown Tab; null while it has none. */
	readonly kind: PanelContent['kind'] | null;
	/** The shown Tab's name, as its row has it. */
	readonly name: string;
	/** The Panel it shows, the focused one of the shown Tab. */
	readonly panelId: string | null;
	/** The terminal it shows, by its Presentation, when it shows one. */
	readonly presentationId: string | null;
	readonly tabId: string | null;
}

/** What the floating window's Area shows while its row has `activeTabId` in front among `tabs`. */
export function floatingAreaSummary(
	state: PanelWorkspaceState,
	activeTabId: string | null,
	tabs: readonly { readonly id: string; readonly title: string }[],
): FloatingAreaSummary {
	const tab = state.tabs.find((each) => each.tabId === activeTabId) ?? state.tabs[0];
	const panels = tab === undefined ? [] : collectPanelLeaves(tab.root);
	const panel = panels.find((each) => each.id === tab?.focusedPanelId) ?? panels[0];
	const shown = panel?.content;
	return {
		count: state.tabs.length,
		fileAlone: panels.length === 1 && shown?.kind === 'file',
		kind: shown?.kind ?? null,
		name: tabs.find((each) => each.id === tab?.tabId)?.title ?? '',
		panelId: panel?.id ?? null,
		presentationId:
			panel === undefined || shown?.kind !== 'terminal'
				? null
				: (getDisplayedTerminal(panel)?.presentationId ?? null),
		tabId: tab?.tabId ?? null,
	};
}
