import { agentConversationMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationSubagentState } from '../../../../../agent-conversation-model';
import type { SubagentGroupRow } from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import styles from './SubagentGroupLine.module.css';

interface SubagentGroupLineProps {
	readonly row: SubagentGroupRow;
}

const COUNTS: Readonly<Record<ConversationSubagentState, MessageDescriptor>> = {
	failed: agentConversationMessages.subagentCountFailed,
	finished: agentConversationMessages.subagentCountFinished,
	idle: agentConversationMessages.subagentCountIdle,
	running: agentConversationMessages.subagentCountRunning,
	starting: agentConversationMessages.subagentCountStarting,
	stopped: agentConversationMessages.subagentCountStopped,
	unknown: agentConversationMessages.subagentCountUnknown,
	waiting: agentConversationMessages.subagentCountWaiting,
};

/** Subagents started together, in one line that counts them by how they stand and opens to each. */
export function SubagentGroupLine({ row }: SubagentGroupLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { toggle } = useConversationView();
	const states = row.states
		.map(({ count, state }) => intl.formatMessage(COUNTS[state], { count }))
		.join(intl.formatMessage(agentConversationMessages.listSeparator));
	return (
		<button
			aria-expanded={row.open}
			className={styles['root']}
			type='button'
			onClick={() => toggle(row, !row.open)}
		>
			<ProductIcon name='agent' size='menu-leading' />
			<span className={styles['title']}>
				{intl.formatMessage(agentConversationMessages.subagentGroup, { count: row.count, states })}
			</span>
			<ProductIcon name={row.open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
		</button>
	);
}
