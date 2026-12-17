import { ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import * as React from 'react';

import { findPanel } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { PanelWorkspaceStore } from '../components/workbench-panel-workspace/model/PanelWorkspaceStore';
import { subscribeToNothing } from '../utils/subscribeToNothing';

const NO_PANEL_TABS: readonly [] = [];
/** Every Tab that shows a web page draws the same globe. */
const WEB_PAGE_ICON = React.createElement(ProductIcon, { name: 'globe' });

interface TabFileIcon {
	readonly icon: React.ReactNode;
	readonly label: string;
	readonly path: string;
}

/**
 * The icon each Tab of an Area of Tabs draws, by its id: its Agent's where it has one, else, where
 * its focused Panel shows a file, that file's icon, and where it shows a web page, a globe; a Tab
 * with none of them draws the strip's terminal. A file's icon keeps its element while the Tab shows
 * that file, so the strip redraws only the Tabs that changed.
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
			if (shown?.kind !== 'file') continue;
			const path = shown.path ?? shown.label;
			const prior = lastFileIcons.current.get(tab.tabId);
			fileIcons.set(
				tab.tabId,
				prior?.label === shown.label && prior.path === path
					? prior
					: {
							icon: React.createElement(FileIcon, { name: shown.label, path }),
							label: shown.label,
							path,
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
