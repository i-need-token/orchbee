import { agentObservationMessages, type IntlShape } from '@orchbee/i18n';

import { findWorkbenchWorkspace, listWorkspaceAreaContexts } from '../../project-workspace';
import type { WorkbenchAgentNotificationCandidate } from '../model/WorkbenchAgentNotificationScheduler';
import {
	findWorkbenchAgentDestination,
	type WorkbenchAgentDestination,
	type WorkbenchAgentNavigationInput,
} from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentNotification } from '../types/workbench-agent-notification';
import type { WorkbenchWorkspaceLocationSource } from '../types/workbench-workspace-location';
import {
	formatWorkbenchAgentNoticePlace,
	type WorkbenchAgentNoticeLevel,
} from './formatWorkbenchAgentNoticePlace';
import { formatWorkbenchAgentName } from './workbench-agent-names';
import { workbenchFolderName } from './workbench-workspace-location-line';

interface ProjectWorkbenchAgentNotificationOptions {
	readonly candidate: WorkbenchAgentNotificationCandidate;
	readonly intl: IntlShape;
	/** Where the Workspaces stand, as the sidebar has them read; absent where nothing reads them. */
	readonly locations: WorkbenchWorkspaceLocationSource | undefined;
	/** The machine that runs a terminal, or that holds a Workspace's files, by the ID of either. */
	readonly machineOf: (id: string) => string;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/** The label of the Session the Agent runs in while two or more Sessions exist, else null. */
	readonly session: string | null;
}

/** The Agent's Tab among all of its Workspace's, counted on from one Area to the next. */
function noticeTab(
	runtime: WorkbenchProjectWorkspaceRuntime,
	{ tabId, workspaceId }: WorkbenchAgentDestination,
): WorkbenchAgentNoticeLevel {
	const workspace = findWorkbenchWorkspace(runtime.getSnapshot(), workspaceId);
	const tabs = (workspace === undefined ? [] : listWorkspaceAreaContexts(workspace)).flatMap(
		(terminalContextId) =>
			runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getTabTitlePolicies() ??
			[],
	);
	const index = tabs.findIndex((tab) => tab.tabId === tabId);
	return { name: tabs[index]?.customTitle ?? null, position: index + 1 };
}

/**
 * The branch the Agent works on, or else the folder it works in. A Workspace's branch is that of its
 * first terminal's folder, so it says nothing of an Agent in another one or on another machine, and it
 * counts only while the sidebar has Git asked.
 */
function noticeCheckout(
	{ currentDirectory, presentationId, workspaceId }: WorkbenchAgentDestination,
	inFirstTerminal: boolean,
	{
		locations,
		machineOf,
	}: Pick<ProjectWorkbenchAgentNotificationOptions, 'locations' | 'machineOf'>,
): string | null {
	const location = locations?.getSnapshot().get(workspaceId);
	const folder =
		currentDirectory === null
			? null
			: (locations?.shortenFolder?.(currentDirectory) ?? currentDirectory);
	const onItsMachine = machineOf(presentationId) === machineOf(workspaceId);
	if (onItsMachine && (inFirstTerminal || folder === location?.folder)) {
		return locations?.isObserved() === true ? (location?.git?.branch ?? null) : null;
	}
	return folder === null ? null : workbenchFolderName(folder);
}

/**
 * A notification about a terminal this Workbench still holds; activating it opens that terminal
 * while the same incarnation still hosts the Agent, and otherwise opens nothing else.
 */
export function projectWorkbenchAgentNotification({
	candidate,
	intl,
	locations,
	machineOf,
	navigateAgent,
	runtime,
	session,
}: ProjectWorkbenchAgentNotificationOptions): WorkbenchAgentNotification | null {
	const destination = findWorkbenchAgentDestination(runtime, candidate.presentationId);
	if (destination === null) return null;
	const { agent, binding, sequence } = candidate.observation;
	const { panelName, panelPosition, terminalNames, terminalPosition } = destination;
	const tab = noticeTab(runtime, destination);
	const inFirstTerminal =
		tab.position === 1 && panelPosition === 1 && terminalPosition.kind === 'primary';
	return {
		key: `${destination.presentationId}\0${binding}\0${sequence}`,
		notification: {
			body: formatWorkbenchAgentNoticePlace(intl, {
				agent,
				checkout: noticeCheckout(destination, inFirstTerminal, { locations, machineOf }),
				child:
					terminalPosition.kind === 'child'
						? { name: terminalNames.customTitle ?? null, position: terminalPosition.position }
						: null,
				panel: { name: panelName, position: panelPosition },
				session,
				tab,
				workspace: destination.workspaceName,
			}),
			onActivate: () =>
				navigateAgent({
					binding,
					presentationId: destination.presentationId,
					workspaceId: destination.workspaceId,
				}),
			// A newer notification about the same terminal replaces the older one.
			tag: `orchbee-agent:${destination.presentationId}`,
			title: intl.formatMessage(
				candidate.kind === 'done'
					? agentObservationMessages.notificationDoneTitle
					: agentObservationMessages.notificationRequestTitle,
				{ provider: formatWorkbenchAgentName(intl, agent) },
			),
		},
	};
}
