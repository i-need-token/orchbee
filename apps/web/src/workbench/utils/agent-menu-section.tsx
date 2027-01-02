import { agentStartMessages, type useOrchbeeIntl } from '@orchbee/i18n';
import type { TabStripNewTabChoice, TabStripNewTabSection } from '@orchbee/tab-strip';
import type { WorkbenchAgentStartProvider } from '@orchbee/workbench-client-protocol';

import { AgentProviderMark } from '../../agent-provider-mark';
import { projectWorkbenchAgentLaunchChoices } from '../components/workbench-agent-start-dialog/model/projectWorkbenchAgentLaunchChoices';
import type { WorkbenchAgentCatalogSnapshot } from '../types/workbench-agent-start';

/** How many rows More Agents has without a search field, as in the TUI. */
const ROWS_WITHOUT_SEARCH = 12;

interface AgentMenuSectionOptions {
	/** Starts the Agent picked, where the menu starts one. */
	readonly choose: (providerId: WorkbenchAgentStartProvider) => void;
	readonly intl: ReturnType<typeof useOrchbeeIntl>;
	/** Tells the marks' gradients from those of the window's other menus. */
	readonly markPrefix: string;
}

/**
 * A machine's installed Agents as every menu that starts one lists them, each by its product name and
 * mark: the most used ones, then More Agents with the others, under a search field where they are more
 * than its list shows at once.
 */
export function agentMenuSection(
	agents: WorkbenchAgentCatalogSnapshot,
	{ choose, intl, markPrefix }: AgentMenuSectionOptions,
): TabStripNewTabSection {
	const { listed, more } = projectWorkbenchAgentLaunchChoices(agents);
	const choice = ({
		command,
		productName,
		providerId,
	}: (typeof listed)[number]): TabStripNewTabChoice => ({
		icon: 'agent',
		id: `agent:${providerId}`,
		label: productName,
		leadingMark: (
			<AgentProviderMark gradientPrefix={`${markPrefix}-${providerId}`} providerId={providerId} />
		),
		otherNames: [command, providerId],
		select: () => choose(providerId),
	});
	return {
		choices: listed.map(choice),
		id: 'agents',
		label: intl.formatMessage(agentStartMessages.list),
		more:
			more.length === 0
				? undefined
				: {
						choices: more.map(choice),
						icon: 'agent',
						label: intl.formatMessage(agentStartMessages.more),
						search:
							more.length > ROWS_WITHOUT_SEARCH
								? {
										emptyLabel: intl.formatMessage(agentStartMessages.statusNoMatch),
										label: intl.formatMessage(agentStartMessages.search),
									}
								: undefined,
					},
	};
}
