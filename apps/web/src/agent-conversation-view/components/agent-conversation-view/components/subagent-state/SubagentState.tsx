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

/** The states whose hexagon, or what the line says beside it, tells them to anyone who sees it. */
const PLAIN: ReadonlySet<ConversationSubagentState> = new Set([
	'finished',
	'running',
	'starting',
	'waiting',
]);

/**
 * How a subagent stands, in words: shown where its hexagon alone would leave a question, and
 * otherwise only read out.
 */
export function SubagentState({ state }: SubagentStateProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span className={styles['root']} data-plain={PLAIN.has(state) ? '' : undefined}>
			{intl.formatMessage(STATES[state])}
		</span>
	);
}
