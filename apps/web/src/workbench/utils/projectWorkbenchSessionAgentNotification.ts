import { agentObservationMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchSessionAgentCandidate } from '../model/WorkbenchSessionAgentNotifications';
import type { WorkbenchAgentNotification } from '../types/workbench-agent-notification';
import { formatWorkbenchAgentNoticePlace } from './formatWorkbenchAgentNoticePlace';
import { formatWorkbenchAgentName } from './workbench-agent-names';

/** A Tab nobody named, which its Session's Server lists by its place. */
const UNNAMED_TAB = /^\d+$/u;

interface ProjectWorkbenchSessionAgentNotificationOptions {
	readonly candidate: WorkbenchSessionAgentCandidate;
	readonly intl: IntlShape;
	/** The label the switcher shows for the candidate's Session. */
	readonly session: string;
	/** Shows a Session in the window at one of its terminals, as the Session switcher does. */
	readonly switchTo: (name: string, presentationId: string) => void;
}

/**
 * A notification about an Agent of a Session in the background, worded as one about the window's
 * own Agents while two or more Sessions exist, with that Session's label first; activating it shows
 * that Session in the window at the Agent's terminal.
 */
export function projectWorkbenchSessionAgentNotification({
	candidate: { agent, kind, session: row },
	intl,
	session,
	switchTo,
}: ProjectWorkbenchSessionAgentNotificationOptions): WorkbenchAgentNotification {
	const { name } = row;
	const binding = `${agent.generation}:${agent.hostEpoch}:${agent.hostTerminalId}`;
	return {
		key: `${agent.presentationId}\0${binding}\0${agent.sequence}`,
		notification: {
			body: formatWorkbenchAgentNoticePlace(intl, {
				agent: agent.agent,
				checkout: null,
				child: agent.child === null ? null : { name: null, position: agent.child },
				panel: { name: null, position: agent.panel },
				session,
				tab: UNNAMED_TAB.test(agent.tab)
					? { name: null, position: Number(agent.tab) }
					: { name: agent.tab, position: 1 },
				workspace: agent.workspace,
			}),
			onActivate: () => switchTo(name, agent.presentationId),
			// A newer notification about the same terminal replaces the older one.
			tag: `orchbee-agent:session:${name}:${agent.presentationId}`,
			title: intl.formatMessage(
				kind === 'done'
					? agentObservationMessages.notificationDoneTitle
					: agentObservationMessages.notificationRequestTitle,
				{ provider: formatWorkbenchAgentName(intl, agent.agent) },
			),
		},
	};
}
