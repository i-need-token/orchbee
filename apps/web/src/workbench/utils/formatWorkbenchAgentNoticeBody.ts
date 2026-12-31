import {
	agentObservationMessages,
	workbenchMessages,
	workbenchTabMessages,
	type IntlShape,
} from '@orchbee/i18n';

import type { WorkbenchAgentTerminalPosition } from '../model/project-workbench-agent-overview';
import { workbenchNameKey } from '../model/workbenchNameKey';
import { listWorkbenchAgentProviderNames } from './workbench-agent-names';

/** Where a notification's Agent is, as far as this Client knows. */
export interface WorkbenchAgentNoticePlace {
	/** The branch its terminal works on, else the folder; null while neither is known. */
	readonly checkout: string | null;
	/** The name a person gave its Panel; null without one. */
	readonly panelName: string | null;
	/** Whether a person gave another Panel of the Workspace that name too. */
	readonly panelNameRepeats: boolean;
	/** The Panel's place among its Tab's, from 1; null for a Tab's only Panel. */
	readonly panelPosition: number | null;
	/** The label of its Session while two or more Sessions exist, else null. */
	readonly session: string | null;
	/** The name a person gave its Tab; null without one. */
	readonly tabName: string | null;
	/** Whether a person gave another Tab of the Workspace that name too. */
	readonly tabNameRepeats: boolean;
	/**
	 * The Tab's place among its Workspace's, from 1, counted on from one Area of Tabs to the next; null
	 * for the only Tab there.
	 */
	readonly tabPosition: number | null;
	/**
	 * Which of its Panel's terminals runs it, with the name a person gave that one; null for a
	 * Panel's only terminal.
	 */
	readonly terminal: (WorkbenchAgentTerminalPosition & { readonly name: string | null }) | null;
	readonly workspace: string;
}

/**
 * The second line of a notification about an Agent, as the TUI words it: the Session, the
 * Workspace, then what tells the Agent from another of its kind there. That is the name a person
 * gave its Tab or its Panel, with its place where another has that name too, else the branch or folder
 * it works in and its Tab's place. Places count only among several, and a name that repeats the
 * notification's title or a name before it says nothing, so both stay out. An automatic name is never
 * here: it may be a conversation's title.
 */
export function formatWorkbenchAgentNoticeBody(
	intl: IntlShape,
	agent: string,
	place: WorkbenchAgentNoticePlace,
): string {
	const said = new Set(
		[...listWorkbenchAgentProviderNames(intl, agent), place.workspace].map(workbenchNameKey),
	);
	const telling = (name: string | null): string | null => {
		if (name === null || said.has(workbenchNameKey(name))) return null;
		said.add(workbenchNameKey(name));
		return name;
	};
	const tabName = telling(place.tabName);
	const panelName = telling(place.panelName);
	const panelTells = panelName !== null && !place.panelNameRepeats;
	const tabTells = panelTells || (tabName !== null && !place.tabNameRepeats);
	return [
		place.session,
		place.workspace,
		tabName,
		tabName === null && panelName === null ? telling(place.checkout) : null,
		tabTells || place.tabPosition === null
			? null
			: intl.formatMessage(workbenchTabMessages.positionTitle, {
					position: `${place.tabPosition}`,
				}),
		panelName,
		panelTells || place.panelPosition === null
			? null
			: intl.formatMessage(agentObservationMessages.notificationPanel, {
					position: `${place.panelPosition}`,
				}),
		terminalName(intl, place.terminal),
	]
		.filter((part) => part !== null && part !== '')
		.join(' · ');
}

function terminalName(
	intl: IntlShape,
	terminal: WorkbenchAgentNoticePlace['terminal'],
): string | null {
	if (terminal === null) return null;
	if (terminal.kind === 'primary') {
		return intl.formatMessage(workbenchMessages.workspaceAgentLocationPrimaryTerminal);
	}
	return (
		terminal.name ??
		intl.formatMessage(workbenchMessages.workspaceAgentLocationChildTerminal, {
			position: terminal.position,
		})
	);
}
