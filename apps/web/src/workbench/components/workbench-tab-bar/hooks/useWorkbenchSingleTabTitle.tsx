import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { TabStripSingleTabTitle } from '@orchbee/tab-strip';
import { ProductIcon } from '@orchbee/ui/components';
import { useSyncExternalStore } from 'react';

import {
	getDisplayedTerminal,
	getTerminalDisplayTitle,
	findPanel,
} from '../../workbench-panel-workspace/model/panel-workspace-state';
import { WorkbenchAgentStateGlyph } from '../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import { WorkbenchChildTerminalButton } from '../../workbench-child-terminal-button/WorkbenchChildTerminalButton';
import type { WorkbenchTerminalContext } from '../../../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWorkspaceAgentRowView } from '../../../types/workbench-agent-overview';
import type { WorkbenchActionMenuGroup } from '../../../types/workbench-action-menu';
import { subscribeToNothing } from '../../../utils/subscribeToNothing';

/** The title follows the focused Panel even when another Panel shows the same title. */
export function useWorkbenchSingleTabTitle({
	agentRows,
	childTerminalChoices,
	focusTerminal,
	terminalContext,
}: {
	readonly agentRows: ReadonlyMap<string, WorkbenchWorkspaceAgentRowView>;
	readonly childTerminalChoices: (
		panelId: string,
	) => readonly WorkbenchActionMenuGroup[] | undefined;
	readonly focusTerminal: () => void;
	readonly terminalContext: WorkbenchTerminalContext | null;
}): TabStripSingleTabTitle | undefined {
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
	const shown = getDisplayedTerminal(panel);
	const name =
		shown === panel.primaryPresentation
			? getTerminalDisplayTitle(shown)
			: intl.formatMessage(workbenchMessages.panelChildTerminalShownTitle, {
					main: getTerminalDisplayTitle(panel.primaryPresentation),
					child: getTerminalDisplayTitle(shown),
				});
	const agent = agentRows.get(shown.presentationId);
	const choices = childTerminalChoices(panel.id);
	return {
		accessibleName: [name, agent?.agentLabel, agent?.status.status].filter(Boolean).join(' · '),
		detail: agent?.agentLabel,
		focusContent: focusTerminal,
		icon:
			agent === undefined ? (
				<ProductIcon name='terminal' />
			) : (
				<WorkbenchAgentStateGlyph status={agent.status} />
			),
		name,
		newTabLabel: intl.formatMessage(workbenchMessages.titleRowTab),
		relatedAction:
			choices === undefined ? null : (
				<WorkbenchChildTerminalButton
					choices={choices}
					count={panel.childPresentations.length}
					showLabel
				/>
			),
		tabId,
	};
}
