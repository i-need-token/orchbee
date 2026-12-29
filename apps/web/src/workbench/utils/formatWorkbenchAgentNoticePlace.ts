import { agentObservationMessages, type IntlShape, workbenchMessages } from '@orchbee/i18n';

import type { WorkbenchAgentDestination } from '../model/project-workbench-agent-overview';

interface WorkbenchAgentNoticePlace extends Pick<
	WorkbenchAgentDestination,
	'panelPosition' | 'tabTitle' | 'terminalPosition'
> {
	/** The Agent as the notification's title names it. */
	readonly provider: string;
	/** The label of its Session while two or more exist, else null. */
	readonly session: string | null;
	readonly workspace: string;
}

/**
 * Where an Agent is, as a notification's second line says it. Most Tabs hold one Panel with one
 * terminal, so it names a Panel and a terminal only where the Agent is not in the first, and no Tab
 * whose name says what the title or the Workspace has said.
 */
export function formatWorkbenchAgentNoticePlace(
	intl: IntlShape,
	{
		panelPosition,
		provider,
		session,
		tabTitle,
		terminalPosition,
		workspace,
	}: WorkbenchAgentNoticePlace,
): string {
	const repeats =
		tabTitle === workspace || provider.toLowerCase().startsWith(tabTitle.toLowerCase());
	return [
		session,
		workspace,
		repeats ? null : tabTitle,
		panelPosition > 1
			? intl.formatMessage(agentObservationMessages.notificationPanel, { position: panelPosition })
			: null,
		terminalPosition.kind === 'child'
			? intl.formatMessage(workbenchMessages.workspaceAgentLocationChildTerminal, {
					position: terminalPosition.position,
				})
			: null,
	]
		.filter((part) => part !== null)
		.join(' · ');
}
