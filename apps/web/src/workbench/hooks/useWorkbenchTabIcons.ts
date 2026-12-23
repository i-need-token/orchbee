import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { WorkbenchFileContentIcon } from '../components/workbench-file-content-icon/WorkbenchFileContentIcon';
import type { PanelFileContent } from '../components/workbench-panel-workspace/model/panel-layout-types';
import { findPanel } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { PanelWorkspaceStore } from '../components/workbench-panel-workspace/model/PanelWorkspaceStore';
import { subscribeToNothing } from '../utils/subscribeToNothing';

const NO_PANEL_TABS: readonly [] = [];
/** Every Tab that shows a web page draws the same globe. */
const WEB_PAGE_ICON = React.createElement(ProductIcon, { name: 'globe' });
const PROCESSES_PAGE_ICON = React.createElement(ProductIcon, { name: 'plug' });

interface TabFileIcon {
	readonly content: PanelFileContent;
	readonly icon: React.ReactNode;
}

/** Whether two contents show the same, so that one's icon is the other's. */
function showsSame(one: PanelFileContent, other: PanelFileContent): boolean {
	return (
		one.editor === other.editor &&
		one.label === other.label &&
		one.machine === other.machine &&
		one.path === other.path
	);
}

/**
 * The icon each Tab of an Area of Tabs draws, by its id: its Agent's where it has one, else, where
 * its focused Panel shows a file, that file's icon or its view's own, where it shows a web page, a
 * globe, and where it shows the page of ports and processes, a plug; a Tab with none of them draws the
 * strip's terminal. A file's icon keeps its element while the Tab shows that file, so the strip redraws
 * only the Tabs that changed.
 */
export function useWorkbenchTabIcons(
	store: PanelWorkspaceStore | undefined,
	agentIcons: ReadonlyMap<string, React.ReactNode> | undefined,
): ReadonlyMap<string, React.ReactNode> | undefined {
	const readTabs = () => store?.getSnapshot().tabs ?? NO_PANEL_TABS;
	const tabs = React.useSyncExternalStore(
		store?.subscribe ?? subscribeToNothing,
		readTabs,
		readTabs,
	);
	const lastFileIcons = React.useRef(new Map<string, TabFileIcon>());
	return React.useMemo(() => {
		const fileIcons = new Map<string, TabFileIcon>();
		const pageIcons: [string, React.ReactNode][] = [];
		for (const tab of tabs) {
			const panel = findPanel(tab.root, tab.focusedPanelId);
			const shown = panel?.content;
			if (agentIcons?.has(tab.tabId) === true) continue;
			if (shown?.kind === 'web') pageIcons.push([tab.tabId, WEB_PAGE_ICON]);
			if (shown?.kind === 'processes') pageIcons.push([tab.tabId, PROCESSES_PAGE_ICON]);
			if (shown?.kind !== 'file') continue;
			const prior = lastFileIcons.current.get(tab.tabId);
			fileIcons.set(
				tab.tabId,
				prior !== undefined && showsSame(prior.content, shown)
					? prior
					: {
							content: shown,
							icon: React.createElement(WorkbenchFileContentIcon, { content: shown }),
						},
			);
		}
		lastFileIcons.current = fileIcons;
		if (fileIcons.size === 0 && pageIcons.length === 0) return agentIcons;
		return new Map([
			...[...fileIcons].map(([tabId, { icon }]) => [tabId, icon] as const),
			...pageIcons,
			...(agentIcons ?? []),
		]);
	}, [agentIcons, tabs]);
}
