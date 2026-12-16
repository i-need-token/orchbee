import * as React from 'react';

import {
	collectPanelLeaves,
	panelContentId,
	panelShownContent,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { PanelWorkspaceStore } from '../components/workbench-panel-workspace/model/PanelWorkspaceStore';
import { subscribeToNothing } from '../utils/subscribeToNothing';

const NO_PANEL_TABS: readonly [] = [];

/**
 * The Tabs of an Area of Tabs where any Panel shows a file with unsaved text, this window's or
 * another's, by their ids: each draws the unsaved dot in its Tab row, as VS Code's editor tab does.
 */
export function useWorkbenchUnsavedTabs(
	store: PanelWorkspaceStore | undefined,
	unsavedContents: ReadonlySet<string> | undefined,
): ReadonlySet<string> | undefined {
	const readTabs = () => store?.getSnapshot().tabs ?? NO_PANEL_TABS;
	const tabs = React.useSyncExternalStore(
		store?.subscribe ?? subscribeToNothing,
		readTabs,
		readTabs,
	);
	return React.useMemo(() => {
		if (unsavedContents === undefined || unsavedContents.size === 0) return undefined;
		const unsaved = tabs
			.filter((tab) =>
				collectPanelLeaves(tab.root).some((panel) => {
					const content = panelShownContent(panel);
					return content.kind === 'file' && unsavedContents.has(panelContentId(content));
				}),
			)
			.map((tab) => tab.tabId);
		return unsaved.length === 0 ? undefined : new Set(unsaved);
	}, [tabs, unsavedContents]);
}
