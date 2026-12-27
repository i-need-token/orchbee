import { agentConversationMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationSubagentState } from '../../../../../agent-conversation-model';
import type { SubagentGroupRow } from '../../../../../agent-conversation-policy';
import { AgentStateGlyph } from '../../../../../agent-state-glyph';
import { useConversationView } from '../../contexts/conversation-view-context';
import { loudestLook } from '../../utils/subagent-look';
import { ProcessLine } from '../process-line/ProcessLine';
import { SubagentState } from '../subagent-state/SubagentState';
import styles from './SubagentGroupLine.module.css';

interface SubagentGroupLineProps {
	readonly row: SubagentGroupRow;
}

const COUNTS: Readonly<Record<ConversationSubagentState, MessageDescriptor>> = {
	failed: agentConversationMessages.subagentCountFailed,
	finished: agentConversationMessages.subagentCountFinished,
	idle: agentConversationMessages.subagentCountFinished,
	running: agentConversationMessages.subagentCountRunning,
	starting: agentConversationMessages.subagentCountStarting,
	stopped: agentConversationMessages.subagentCountStopped,
	unknown: agentConversationMessages.subagentCountUnknown,
	waiting: agentConversationMessages.subagentCountWaiting,
};

/**
 * Subagents started together, in one line under the hexagon of the one that asks most of the person,
 * which counts them by how they stand where they do not all stand alike, and opens to each.
 */
export function SubagentGroupLine({ row }: SubagentGroupLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const [first] = row.states;
	return (
		<ProcessLine
			facts={
				row.states.length === 1 && first !== undefined ? (
					<SubagentState state={first.state} />
				) : (
					<span className={styles['states']}>
						{row.states
							.map(({ count, state }) => intl.formatMessage(COUNTS[state], { count }))
							.join(intl.formatMessage(agentConversationMessages.listSeparator))}
					</span>
				)
			}
			icon={<AgentStateGlyph status={loudestLook(row.states.map(({ state }) => state))} />}
			open={row.open}
			words={intl.formatMessage(agentConversationMessages.subagentGroup, { count: row.count })}
			onOpenChange={(open) => toggle(row, open)}
		/>
	);
}
