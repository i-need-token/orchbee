import { agentConversationMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { ConversationSubagentState } from '../../../../../agent-conversation-model';
import styles from './SubagentState.module.css';

interface SubagentStateProps {
	readonly state: ConversationSubagentState;
}

const STATES: Readonly<Record<ConversationSubagentState, MessageDescriptor>> = {
	failed: agentConversationMessages.subagentFailedState,
	finished: agentConversationMessages.subagentDone,
	idle: agentConversationMessages.subagentIdle,
	running: agentConversationMessages.subagentRunning,
	starting: agentConversationMessages.subagentStarting,
	stopped: agentConversationMessages.subagentStoppedState,
	unknown: agentConversationMessages.subagentUnknown,
	waiting: agentConversationMessages.subagentWaiting,
};

/** How a subagent stands, in its color: waiting for the person yellow, failed red, the quiet ones gray. */
export function SubagentState({ state }: SubagentStateProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span className={styles['root']} data-state={state}>
			{intl.formatMessage(STATES[state])}
		</span>
	);
}
