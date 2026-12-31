import { agentObservationMessages, type IntlShape } from '@orchbee/i18n';

import type { WorkbenchAgentTerminalPosition } from '../model/project-workbench-agent-overview';
import type { WorkbenchSessionAgentCandidate } from '../model/WorkbenchSessionAgentNotifications';
import type { WorkbenchAgentNotification } from '../types/workbench-agent-notification';
import type { WorkbenchSessionAgent } from '../types/workbench-sessions';
import {
	formatWorkbenchAgentNoticeBody,
	type WorkbenchAgentNoticePlace,
} from './formatWorkbenchAgentNoticeBody';
import { formatWorkbenchAgentName } from './workbench-agent-names';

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
			body: formatWorkbenchAgentNoticeBody(intl, agent.agent, {
				...sessionNoticePlace(agent, row.agents ?? []),
				session,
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

/** What a Server that lists its Agents calls a Tab nobody named: its place among its Workspace's. */
const TAB_PLACE = /^[1-9][0-9]*$/u;

/**
 * Where `agent` is among the Agents its Session lists. The list has no branch or folder and counts
 * no Tabs, Panels or terminals, so a place stands where it is not the first, or where another
 * listed Agent has a different one. Two main terminals at one place are in two Panels all the same, as
 * an older Server counts each Area's Tabs from 1 and none gives a named Tab's place.
 */
function sessionNoticePlace(
	agent: WorkbenchSessionAgent,
	listed: readonly WorkbenchSessionAgent[],
): Omit<WorkbenchAgentNoticePlace, 'session'> {
	const inWorkspace = listed.filter(({ workspace }) => workspace === agent.workspace);
	const inTab = inWorkspace.filter(({ tab }) => tab === agent.tab);
	const inPanel = inTab.filter(({ panel }) => panel === agent.panel);
	const tabPlace = TAB_PLACE.test(agent.tab) ? Number(agent.tab) : null;
	const severalTabs = inWorkspace.length > inTab.length || (tabPlace ?? 0) > 1;
	const severalPanels = inTab.length > inPanel.length || agent.panel > 1;
	const severalTerminals = inPanel.some(({ child }) => child !== null);
	const terminalPosition: WorkbenchAgentTerminalPosition =
		agent.child === null ? { kind: 'primary' } : { kind: 'child', position: agent.child };
	return {
		checkout: null,
		panelName: null,
		panelNameRepeats: false,
		panelPosition: severalPanels ? agent.panel : null,
		tabName: tabPlace === null ? agent.tab : null,
		tabNameRepeats: false,
		tabPosition: severalTabs ? tabPlace : null,
		terminal: severalTerminals ? { ...terminalPosition, name: null } : null,
		workspace: agent.workspace,
	};
}
