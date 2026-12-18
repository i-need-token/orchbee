import { agentObservationMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchAgentNotificationCandidate } from '../model/WorkbenchAgentNotificationScheduler';
import {
	findWorkbenchAgentDestination,
	type WorkbenchAgentNavigationInput,
} from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAgentNotification } from '../types/workbench-agent-notification';
import { formatWorkbenchAgentLocation } from './formatWorkbenchAgentLocation';
import { formatWorkbenchAgentName } from './workbench-agent-names';

interface ProjectWorkbenchAgentNotificationOptions {
	readonly candidate: WorkbenchAgentNotificationCandidate;
	readonly intl: IntlShape;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	/** The label of the Session the Agent runs in while two or more Sessions exist, else null. */
	readonly session: string | null;
}

/**
 * A notification about a terminal this Workbench still holds; activating it opens that terminal
 * while the same incarnation still hosts the Agent, and otherwise opens nothing else. It names the
 * Tab without the title of an Agent's conversation, which stays out of notifications.
 */
export function projectWorkbenchAgentNotification({
	candidate,
	intl,
	navigateAgent,
	runtime,
	session,
}: ProjectWorkbenchAgentNotificationOptions): WorkbenchAgentNotification | null {
	const destination = findWorkbenchAgentDestination(runtime, candidate.presentationId);
	if (destination === null) return null;
	const { agent, binding, sequence } = candidate.observation;
	const provider = formatWorkbenchAgentName(intl, agent);
	const tabTitle =
		runtime
			.getTerminalContext(destination.terminalContextId)
			?.panelWorkspaceStore.getTabNoticeTitle(destination.tabId) ?? destination.tabTitle;
	const place = {
		location: formatWorkbenchAgentLocation(intl, { ...destination, tabTitle }),
		workspace: destination.workspaceName,
	};
	return {
		key: `${destination.presentationId}\0${binding}\0${sequence}`,
		notification: {
			body:
				session === null
					? intl.formatMessage(agentObservationMessages.notificationBody, place)
					: intl.formatMessage(agentObservationMessages.notificationSessionBody, {
							...place,
							session,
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
				{ provider },
			),
		},
	};
}
