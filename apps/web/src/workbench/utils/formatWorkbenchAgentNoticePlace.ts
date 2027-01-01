import {
	agentObservationMessages,
	type IntlShape,
	workbenchMessages,
	workbenchTabMessages,
} from '@orchbee/i18n';

import { listWorkbenchAgentProviderNames } from './workbench-agent-names';
import { workbenchNameKey } from './workbenchNameKey';

/** A Tab, a Panel or a child terminal among its like. */
export interface WorkbenchAgentNoticeLevel {
	/** The name a person gave it, or null; a name a program set is none, as it can be a conversation's. */
	readonly name: string | null;
	/** Its place, from 1. */
	readonly position: number;
}

interface WorkbenchAgentNoticePlace {
	/** The Agent's label as the Server reports it. */
	readonly agent: string;
	/** The branch or the folder the Agent works in; null where this window cannot tell. */
	readonly checkout: string | null;
	/** The child terminal that runs it; null for its Panel's main terminal. */
	readonly child: WorkbenchAgentNoticeLevel | null;
	readonly panel: WorkbenchAgentNoticeLevel;
	/** The label of its Session while two or more exist, else null. */
	readonly session: string | null;
	readonly tab: WorkbenchAgentNoticeLevel;
	readonly workspace: string;
}

/**
 * Where an Agent is, as a notification's second line says it: its Workspace, then the names a person
 * gave its Tab, Panel or terminal, or else the branch or folder it works in. Most Tabs hold one Panel
 * with one terminal, so a place counts only where the Agent is not in the first, and only below the
 * last name. A name that says what the title or the Workspace has said is left out.
 */
export function formatWorkbenchAgentNoticePlace(
	intl: IntlShape,
	{ agent, checkout, child, panel, session, tab, workspace }: WorkbenchAgentNoticePlace,
): string {
	const said = new Set(
		[workspace, ...listWorkbenchAgentProviderNames(intl, agent)].map(workbenchNameKey),
	);
	const telling = (name: string | null): string | null => {
		if (name === null) return null;
		const key = workbenchNameKey(name);
		// A name of symbols alone, such as an emoji, has no key to compare.
		return key !== '' && said.has(key) ? null : name;
	};
	const tabName = telling(tab.name);
	const panelName = telling(panel.name);
	const childName = child === null ? null : telling(child.name);
	const unnamed = tabName === null && panelName === null && childName === null;
	const tabPlace =
		unnamed && tab.position > 1
			? intl.formatMessage(workbenchTabMessages.positionTitle, { position: tab.position })
			: null;
	const panelPlace =
		childName === null && panel.position > 1
			? intl.formatMessage(agentObservationMessages.notificationPanel, { position: panel.position })
			: null;
	const childPlace =
		child === null
			? null
			: intl.formatMessage(workbenchMessages.workspaceAgentLocationChildTerminal, {
					position: child.position,
				});
	return [
		session,
		workspace,
		unnamed ? telling(checkout) : null,
		tabName ?? tabPlace,
		panelName ?? panelPlace,
		childName ?? childPlace,
	]
		.filter((part) => part !== null)
		.join(' · ');
}
