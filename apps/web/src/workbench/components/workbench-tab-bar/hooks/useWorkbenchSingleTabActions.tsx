import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { TabStripSingleTabActions } from '@orchbee/tab-strip';
import { useSyncExternalStore } from 'react';

import { findPanel } from '../../workbench-panel-workspace/model/panel-workspace-state';
import { WorkbenchChildTerminalButton } from '../../workbench-child-terminal-button/WorkbenchChildTerminalButton';
import type { WorkbenchTerminalContext } from '../../../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchChildTerminalCreation } from '../../../types/workbench-child-terminal-creation';
import { subscribeToNothing } from '../../../utils/subscribeToNothing';

/**
 * + Child terminal ⌄ after the New Tab button while the Workspace has one Tab, for a child terminal
 * of that Tab's focused Panel. A second Tab hides it; the Panel's bottom bar and menus offer the same.
 */
export function useWorkbenchSingleTabActions({
	childTerminalCreation,
	terminalContext,
}: {
	readonly childTerminalCreation: (panelId: string) => WorkbenchChildTerminalCreation | undefined;
	readonly terminalContext: WorkbenchTerminalContext | null;
}): TabStripSingleTabActions | undefined {
	const intl = useOrchbeeIntl();
	const store = terminalContext?.panelWorkspaceStore;
	const readPanel = () => {
		const tabs = terminalContext?.tabModel.getSnapshot().tabs;
		if (tabs?.length !== 1) return null;
		const tab = store?.getSnapshot().tabs.find((candidate) => candidate.tabId === tabs[0]?.id);
		return tab === undefined ? null : findPanel(tab.root, tab.focusedPanelId);
	};
	const panel = useSyncExternalStore(store?.subscribe ?? subscribeToNothing, readPanel, readPanel);
	const tabId = store?.getActiveTabId();
	if (panel === null || !tabId) return undefined;
	const creation = childTerminalCreation(panel.id);
	if (creation === undefined) return undefined;
	return {
		content: (
			<WorkbenchChildTerminalButton
				count={panel.childPresentations.length}
				creation={creation}
				label={intl.formatMessage(workbenchMessages.tabBarChildTerminal)}
				side='bottom'
			/>
		),
		tabId,
	};
}
