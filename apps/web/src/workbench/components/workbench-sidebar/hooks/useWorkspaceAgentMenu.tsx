import { agentStartMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { WorkbenchAgentStartProvider } from '@orchbee/workbench-client-protocol';
import { useId, type ReactNode } from 'react';

import { AgentProviderMark } from '../../../../agent-provider-mark';
import { projectWorkbenchAgentLaunchChoices } from '../../workbench-agent-start-dialog/model/projectWorkbenchAgentLaunchChoices';
import { projectWorkbenchAgentStartRows } from '../../workbench-agent-start-dialog/model/projectWorkbenchAgentStartRows';
import type {
	WorkbenchAgentStartWorkspace,
	WorkbenchWorkspaceAgentLaunch,
} from '../../../types/workbench-agent-start';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../types/workbench-action-menu';

const LOOKUP_STATUS = {
	'couldnt-check': agentStartMessages.statusCouldntCheck,
	looking: agentStartMessages.statusLooking,
} as const;

export interface WorkspaceAgentChoice {
	readonly label: string;
	readonly providerId: WorkbenchAgentStartProvider;
}

export interface WorkspaceAgentMenu {
	/** The installed Agents of the Workspace's machine a search matches, the Recent first. */
	readonly choices: (workspaceId: string, query: string) => readonly WorkspaceAgentChoice[];
	/** What an empty list says: no match for the search, or why no Agent is listed. */
	readonly emptyLabel: (workspaceId: string, query: string) => string;
	readonly label: string;
	readonly mark: (workspaceId: string, providerId: WorkbenchAgentStartProvider) => ReactNode;
	/** Asks for a new lookup of the installed Agents of the Workspace's machine. */
	readonly refresh: WorkbenchWorkspaceAgentLaunch['refresh'];
	readonly searchLabel: string;
	readonly start: WorkbenchWorkspaceAgentLaunch['start'];
	/** The row menu's Start Agent submenu, which lists the same Agents. */
	readonly submenu: (workspace: WorkbenchAgentStartWorkspace) => WorkbenchActionMenuEntry;
	/** The list's accessible name, which names the Workspace it starts in. */
	readonly title: (workspace: WorkbenchAgentStartWorkspace) => string;
	/**
	 * Why no Agent starts in the Workspace, while its new Tabs open on a machine whose Agents the
	 * Session does not tell.
	 */
	readonly unavailable: (workspaceId: string) => string | undefined;
}

/**
 * Start Agent on a Workspace row: every Agent installed on the machine its new Tabs open on, the
 * Recent first, each starting in a new Tab of that Workspace. The row's + and its menu's submenu both
 * list them under a search field; while none is found, the list says why. Where the Session does not
 * tell the Agents of that machine, both are unavailable and say why.
 */
export function useWorkspaceAgentMenu(
	launch: WorkbenchWorkspaceAgentLaunch | undefined,
): WorkspaceAgentMenu | undefined {
	const intl = useOrchbeeIntl();
	const id = useId();
	if (launch === undefined) return undefined;
	const choices = (workspaceId: string, query: string): readonly WorkspaceAgentChoice[] => {
		const catalog = launch.agentsIn(workspaceId);
		if (catalog === null || catalog === undefined) return [];
		const productNames = new Map(
			catalog.agents.map((agent) => [agent.providerId, agent.productName]),
		);
		return projectWorkbenchAgentLaunchChoices(catalog, query).map((providerId) => ({
			label: productNames.get(providerId) ?? providerId,
			providerId,
		}));
	};
	const emptyLabel = (workspaceId: string, query: string): string => {
		const catalog = launch.agentsIn(workspaceId);
		if (catalog === null || catalog === undefined) {
			return intl.formatMessage(LOOKUP_STATUS.looking);
		}
		if (query.trim() !== '') return intl.formatMessage(agentStartMessages.statusNoMatch);
		const lookup = projectWorkbenchAgentStartRows(catalog, '', false).status;
		return intl.formatMessage(
			lookup === null ? agentStartMessages.statusNoInstalled : LOOKUP_STATUS[lookup],
		);
	};
	const mark = (workspaceId: string, providerId: WorkbenchAgentStartProvider): ReactNode => (
		<AgentProviderMark
			gradientPrefix={`${id}-${workspaceId}-${providerId}`}
			providerId={providerId}
		/>
	);
	const label = intl.formatMessage(agentStartMessages.title);
	const searchLabel = intl.formatMessage(agentStartMessages.search);
	const unavailable = (workspaceId: string): string | undefined =>
		launch.agentsIn(workspaceId) === undefined
			? intl.formatMessage(agentStartMessages.unavailableOtherMachine)
			: undefined;
	const agentSubmenu = (workspace: WorkbenchAgentStartWorkspace): WorkbenchActionMenuEntry => ({
		emptyLabel: (query) => emptyLabel(workspace.id, query),
		groups: (query) => [
			{
				commands: choices(workspace.id, query).map(
					(choice): WorkbenchActionMenuCommand => ({
						icon: 'agent',
						id: choice.providerId,
						kind: 'command',
						label: choice.label,
						leadingMark: mark(workspace.id, choice.providerId),
						onSelect: () => launch.start(workspace.id, choice.providerId),
					}),
				),
				id: 'agents',
			},
		],
		icon: 'agent',
		id: 'start-workspace-agent',
		kind: 'search-submenu',
		label,
		searchLabel,
	});
	return {
		choices,
		emptyLabel,
		label,
		mark,
		refresh: launch.refresh,
		searchLabel,
		start: launch.start,
		submenu: (workspace) => {
			const reason = unavailable(workspace.id);
			return reason === undefined
				? agentSubmenu(workspace)
				: {
						detail: reason,
						disabled: true,
						icon: 'agent',
						id: 'start-workspace-agent',
						kind: 'command',
						label,
						onSelect: () => undefined,
					};
		},
		title: (workspace) =>
			intl.formatMessage(agentStartMessages.titleInWorkspace, { name: workspace.name }),
		unavailable,
	};
}
