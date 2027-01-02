import { agentStartMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { type TabStripNewTabSection, withLaterNewTabChoices } from '@orchbee/tab-strip';
import { useId, useState } from 'react';

import { projectWorkbenchAgentStartRows } from '../../workbench-agent-start-dialog/model/projectWorkbenchAgentStartRows';
import type { WorkbenchActionMenuEntry } from '../../../types/workbench-action-menu';
import type { WorkbenchWorkspaceAgentLaunch } from '../../../types/workbench-agent-start';
import { agentMenuSection } from '../../../utils/agent-menu-section';
import { newTabMenuEntries } from '../../../utils/newTabMenuEntries';

const LOOKUP_STATUS = {
	'couldnt-check': agentStartMessages.statusCouldntCheck,
	looking: agentStartMessages.statusLooking,
} as const;

export interface WorkspaceAgentMenu {
	/** The rows that start an Agent in a new Tab of the Workspace, or the words for why there are none. */
	readonly entries: (workspaceId: string) => readonly WorkbenchActionMenuEntry[];
	readonly label: string;
	/**
	 * Hears a menu that has these rows open: it keeps them where they are, and the installed Agents of
	 * the Workspace's machine are looked for again.
	 */
	readonly opens: (workspaceId: string) => void;
	/** The row menu's Start Agent submenu, which has the same rows. */
	readonly submenu: (workspaceId: string) => WorkbenchActionMenuEntry;
	/**
	 * Why no Agent starts in the Workspace, while its new Tabs open on a machine whose Agents the
	 * Session does not tell.
	 */
	readonly unavailable: (workspaceId: string) => string | undefined;
}

/**
 * Start Agent on a Workspace row: the Agents installed on the machine its new Tabs open on, listed as
 * the New Tab menu lists them, each starting in a new Tab of that Workspace. The row's + and its menu's
 * submenu both have them; while none is found, they say why. Where the Session does not tell the
 * Agents of that machine, both are unavailable and say why.
 */
export function useWorkspaceAgentMenu(
	launch: WorkbenchWorkspaceAgentLaunch | undefined,
): WorkspaceAgentMenu | undefined {
	const intl = useOrchbeeIntl();
	const id = useId();
	const [opened, setOpened] = useState<{
		readonly sections: readonly TabStripNewTabSection[];
		readonly workspaceId: string;
	} | null>(null);
	if (launch === undefined) return undefined;
	const sectionsOf = (workspaceId: string): readonly TabStripNewTabSection[] => {
		const catalog = launch.agentsIn(workspaceId);
		if (catalog === null || catalog === undefined) return [];
		const section = agentMenuSection(catalog, {
			choose: (providerId) => launch.start(workspaceId, providerId),
			intl,
			markPrefix: `${id}-${workspaceId}`,
		});
		return section.choices.length === 0 ? [] : [section];
	};
	const whyNone = (workspaceId: string): string => {
		const catalog = launch.agentsIn(workspaceId);
		const lookup =
			catalog === null || catalog === undefined
				? 'looking'
				: projectWorkbenchAgentStartRows(catalog, '', false).status;
		return intl.formatMessage(
			lookup === null ? agentStartMessages.statusNoInstalled : LOOKUP_STATUS[lookup],
		);
	};
	const entries = (workspaceId: string): readonly WorkbenchActionMenuEntry[] => {
		const now = sectionsOf(workspaceId);
		const kept = opened?.workspaceId === workspaceId ? opened.sections : [];
		// A menu that had no Agent to list as it opened takes the first ones a lookup finds.
		const sections = kept.length === 0 ? now : withLaterNewTabChoices(kept, now);
		return sections.length === 0
			? [{ commands: [], id: 'agents', kind: 'group', label: whyNone(workspaceId) }]
			: newTabMenuEntries(sections);
	};
	const label = intl.formatMessage(agentStartMessages.title);
	const unavailable = (workspaceId: string): string | undefined =>
		launch.agentsIn(workspaceId) === undefined
			? intl.formatMessage(agentStartMessages.unavailableOtherMachine)
			: undefined;
	return {
		entries,
		label,
		opens: (workspaceId) => {
			setOpened({ sections: sectionsOf(workspaceId), workspaceId });
			launch.refresh(workspaceId);
		},
		submenu: (workspaceId) => {
			const row = { icon: 'agent', id: 'start-workspace-agent', label } as const;
			const reason = unavailable(workspaceId);
			return reason === undefined
				? { ...row, entries: () => entries(workspaceId), kind: 'menu', live: true }
				: { ...row, detail: reason, disabled: true, kind: 'command', onSelect: () => undefined };
		},
		unavailable,
	};
}
