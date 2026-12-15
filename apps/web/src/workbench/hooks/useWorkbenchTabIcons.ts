import { FileIcon } from '@orchbee/ui/file-icon';
import * as React from 'react';

import {
	findPanel,
	panelShownContent,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { PanelWorkspaceStore } from '../components/workbench-panel-workspace/model/PanelWorkspaceStore';
import { subscribeToNothing } from '../utils/subscribeToNothing';

const NO_PANEL_TABS: readonly [] = [];

interface TabFileIcon {
	readonly icon: React.ReactNode;
	readonly label: string;
	readonly path: string;
}

/**
 * The icon each Tab of an Area of Tabs draws, by its id: its Agent's where it has one, else, where
 * its focused Panel shows a file, that file's icon, as the Panel's content tab draws it; a Tab with
 * neither draws the strip's terminal. A file's icon keeps its element while the Tab shows that file,
 * so the strip redraws only the Tabs that changed.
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
		for (const tab of tabs) {
			const panel = findPanel(tab.root, tab.focusedPanelId);
			const shown = panel === null ? null : panelShownContent(panel);
			if (shown?.kind !== 'file' || agentIcons?.has(tab.tabId) === true) continue;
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
		if (fileIcons.size === 0) return agentIcons;
		return new Map([
			...[...fileIcons].map(([tabId, { icon }]) => [tabId, icon] as const),
			...(agentIcons ?? []),
		]);
	}, [agentIcons, tabs]);
}
