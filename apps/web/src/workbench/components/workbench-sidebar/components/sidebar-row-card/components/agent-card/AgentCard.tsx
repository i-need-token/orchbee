import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { useId, type ReactNode } from 'react';

import { AgentProviderIcon, hasAgentProductMark } from '../../../../../../../agent-provider-icon';
import { AgentStateGlyph } from '../../../../../../../agent-state-glyph';
import type {
	WorkbenchWorkspaceAgentRowView,
	WorkbenchWorkspaceTerminalRowView,
} from '../../../../../../types/workbench-agent-overview';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import type { WorkbenchProjectNavigationMessages } from '../../../../types/workbench-sidebar-types';
import { SidebarCardFrame } from '../../../../../sidebar-card-frame/SidebarCardFrame';
import { SidebarCardLine } from '../../../../../sidebar-card-line/SidebarCardLine';
import { CardMachine } from '../card-machine/CardMachine';
import { CardPath } from '../card-path/CardPath';
import { AgentCardTime } from './components/agent-card-time/AgentCardTime';
import styles from './AgentCard.module.css';

interface AgentCardProps {
	/** Where its terminal is, as the card writes it; null while unknown. */
	readonly folder: string | null;
	/** The machine it runs on where that is not this computer. */
	readonly machine: WorkbenchMachineMark | null;
	readonly messages: WorkbenchProjectNavigationMessages;
	/** An Agent's row, or a main row whose terminal runs no Agent, which has no state or type. */
	readonly row: WorkbenchWorkspaceAgentRowView | WorkbenchWorkspaceTerminalRowView;
	/** A main Agent row's sub-Agents' states in words; null without sub-Agents. */
	readonly subStatusLabel: string | null;
}

/** A row's title: what names its Agent, else the Agent's product name, else its terminal's name. */
function rowTitle(row: AgentCardProps['row']): string {
	if (row.kind === 'terminal') return row.title;
	return row.titleLabel === '' ? row.agentLabel : row.titleLabel;
}

/**
 * The card of a main Agent row or a sub-Agent row. The title is the only text of the Agent's
 * conversation it shows, and a line whose value is absent or ordinary is left out.
 */
export function AgentCard({
	folder,
	machine,
	messages,
	row,
	subStatusLabel,
}: AgentCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const gradientPrefix = useId();
	const agent = row.kind === 'agent' ? row : null;
	const confirmation = agent?.confirmation;
	return (
		<SidebarCardFrame
			title={rowTitle(row)}
			lines={
				<>
					{agent === null ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardAgent)}>
							<span className={styles['agent']}>
								{hasAgentProductMark(agent.providerId) ? (
									<span className={styles['mark']}>
										<AgentProviderIcon
											agents={[agent.providerId]}
											gradientPrefix={gradientPrefix}
										/>
									</span>
								) : null}
								<span className={styles['product']}>{agent.agentLabel}</span>
							</span>
						</SidebarCardLine>
					)}
					{folder === null ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardFolder)}>
							<CardPath path={folder} />
						</SidebarCardLine>
					)}
					{machine === null ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardMachine)}>
							<CardMachine mark={machine} />
						</SidebarCardLine>
					)}
					{confirmation === undefined || confirmation.choice === 'off' ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardAutoAllow)}>
							{confirmation.choice === 'run'
								? messages.agentMenuConfirmationsRun
								: confirmation.agentTypeLabel}
						</SidebarCardLine>
					)}
					{subStatusLabel === null ? null : (
						<SidebarCardLine label={intl.formatMessage(workbenchMessages.sidebarCardSubAgents)}>
							{subStatusLabel}
						</SidebarCardLine>
					)}
				</>
			}
		>
			{agent === null ? null : (
				<span className={styles['state']}>
					<AgentStateGlyph size='sign' status={agent.status} />
					<span>
						{agent.status.status}
						{agent.since === null ? null : <AgentCardTime since={agent.since} />}
					</span>
				</span>
			)}
		</SidebarCardFrame>
	);
}
